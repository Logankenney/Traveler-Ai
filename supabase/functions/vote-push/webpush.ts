// Web push with the platform's own WebCrypto: message encryption by RFC 8291 (aes128gcm, RFC 8188) and VAPID sign-in by
// RFC 8292. No outside library: the same file runs in the Supabase function (Deno) and in the tests (Node).
const enc = new TextEncoder();
const C = globalThis.crypto.subtle;

export function b64u(b: ArrayBuffer | Uint8Array): string {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = ''; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function unb64u(s: string): Uint8Array {
  const t = atob(String(s).replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).replace(/\s+/g, '').length + 3) % 4));
  const u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u;
}
function cat(...a: Uint8Array[]): Uint8Array { const n = a.reduce((x, y) => x + y.length, 0), o = new Uint8Array(n); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; }
async function hmac(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await C.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return new Uint8Array(await C.sign('HMAC', k, data));
}
function jwkOf(raw: Uint8Array, d?: string): JsonWebKey {
  const j: JsonWebKey = { kty: 'EC', crv: 'P-256', x: b64u(raw.slice(1, 33)), y: b64u(raw.slice(33, 65)), ext: true }; if (d) j.d = d; return j;
}

// a new key pair for this server's VAPID sign-in: the public key as the browser wants it, the private key as a JWK
export async function vapidKeys(): Promise<{ publicKey: string; privateJwk: JsonWebKey }> {
  const k = await C.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  return { publicKey: b64u(await C.exportKey('raw', k.publicKey)), privateJwk: await C.exportKey('jwk', k.privateKey) };
}

// the VAPID Authorization header for one push service, good for 12 hours
export async function vapidAuth(endpoint: string, publicKey: string, privateJwk: JsonWebKey, subject: string, now = Date.now()): Promise<string> {
  const aud = new URL(endpoint).origin;
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const key = await C.importKey('jwk', { ...privateJwk, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await C.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(head + '.' + body));       // r||s, as JWS wants
  return `vapid t=${head}.${body}.${b64u(sig)}, k=${publicKey}`;
}

// the aes128gcm body of one push message for one browser (salt and server key pair only fixed by the tests)
export async function encrypt(text: string, p256dh: string, authSecret: string, fixed?: { salt: string; asPublic: string; asPrivate: string }): Promise<Uint8Array> {
  const ua = unb64u(p256dh), auth = unb64u(authSecret);
  if (ua.length !== 65 || auth.length !== 16) throw new Error('bad subscription keys');
  let asPub: Uint8Array, asPriv: CryptoKey;
  if (fixed) { asPub = unb64u(fixed.asPublic); asPriv = await C.importKey('jwk', jwkOf(asPub, fixed.asPrivate), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']); }
  else { const k = await C.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair; asPub = new Uint8Array(await C.exportKey('raw', k.publicKey)); asPriv = k.privateKey; }
  const uaKey = await C.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await C.deriveBits({ name: 'ECDH', public: uaKey }, asPriv, 256));
  const prkKey = await hmac(auth, ecdh);
  const ikm = (await hmac(prkKey, cat(enc.encode('WebPush: info\0'), ua, asPub, new Uint8Array([1])))).slice(0, 32);
  const salt = fixed ? unb64u(fixed.salt) : globalThis.crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);
  const key = await C.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await C.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0]), new Uint8Array([65]), asPub, ct);
}

// send one message; the push service's answer: 201 sent, 404 or 410 the browser has gone, anything else try again later
export async function send(sub: { endpoint: string; p256dh: string; auth: string }, text: string, v: { publicKey: string; privateJwk: JsonWebKey; subject: string }, ttl = 86400): Promise<number> {
  if (!/^https:\/\//.test(sub.endpoint)) return 400;
  const body = await encrypt(text, sub.p256dh, sub.auth);
  const r = await fetch(sub.endpoint, { method: 'POST', body, headers: {
    Authorization: await vapidAuth(sub.endpoint, v.publicKey, v.privateJwk, v.subject), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream',
    TTL: String(Math.max(60, Math.min(Math.round(ttl), 7 * 86400))), Urgency: 'normal' } });
  try { await r.arrayBuffer(); } catch { /* the body is not needed */ }
  return r.status;
}
