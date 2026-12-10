// Traveler Ai: is a new password on the leaked-password list? Used by account.js at sign-up and when choosing a new password.
(function () {
  'use strict';
  // a new password is checked against the leaked-password list (k-anonymity: only the first 5 characters of its SHA-1 go out);
  // if the list cannot be reached the password is let through, Supabase still checks its own rules
  window.TA_LEAKED = function (pw) { if (!window.crypto || !crypto.subtle || !window.fetch) return Promise.resolve(false);
    return crypto.subtle.digest('SHA-1', new TextEncoder().encode(pw)).then(function (b) { var h = Array.prototype.map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join('').toUpperCase();
      return fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), { headers: { 'Add-Padding': 'true' }, credentials: 'omit', referrerPolicy: 'no-referrer' }).then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (t) { return t.split('\n').some(function (l) { var p = l.trim().split(':'); return p[0] === h.slice(5) && +p[1] > 0; }); }); }).catch(function () { return false; }); };
})();
