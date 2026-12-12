// How one AwardWallet account becomes one Traveler Ai rewards row. No imports, so the tests can run it.

// The site's program list (traveler.js RTABS and CARD), so a synced program lands in the right tab under the name
// the traveller already sees. First words are enough to match AwardWallet's own display names.
const CATALOG: Record<string, string[]> = {
  Airlines: ['Delta SkyMiles', 'United MileagePlus', 'American AAdvantage', 'Southwest Rapid Rewards', 'Alaska Mileage Plan', 'JetBlue TrueBlue', 'Hawaiian Miles', 'Air Canada Aeroplan',
    'British Airways Club', 'Virgin Atlantic Flying Club', 'Flying Blue (Air France-KLM)', 'Miles & More (Lufthansa)', 'Emirates Skywards', 'Qatar Privilege Club', 'Etihad Guest',
    'Turkish Miles&Smiles', 'Singapore KrisFlyer', 'Cathay Asia Miles', 'ANA Mileage Club', 'JAL Mileage Bank', 'Qantas Frequent Flyer', 'Avianca LifeMiles'],
  Trains: ['Amtrak Guest Rewards', 'VIA Préférence', 'Eurostar Club', 'SNCF Avantage', 'Deutsche Bahn BahnBonus', 'Trenitalia CartaFRECCIA', 'Italo Più', 'Renfe Más', 'SBB', 'JR East JRE POINT', 'Brightline'],
  Hotels: ['Marriott Bonvoy', 'Hilton Honors', 'World of Hyatt', 'IHG One Rewards', 'Accor ALL', 'Wyndham Rewards', 'Choice Privileges', 'Best Western Rewards', 'Radisson Rewards', 'GHA Discovery',
    'Leaders Club', 'Omni Select Guest', 'Sonesta Travel Pass', 'Shangri-La Circle', 'Preferred I Prefer', 'Loews', 'Four Seasons', 'Mandarin Oriental Fans of M.O.', 'Rosewood',
    'Small Luxury Hotels (SLH Club)', 'Drury Rewards', 'Red Roof RediRewards', 'Meliá Rewards', 'NH Discovery', 'MGM Rewards', 'Caesars Rewards'],
  'Vacation rentals': ['Airbnb', 'Vrbo (One Key)', 'Expedia One Key', 'Hotels.com One Key', 'Booking.com Genius', 'Marriott Homes & Villas', 'Plum Guide', 'Evolve', 'Sonder'],
  'Car rental': ['Hertz Gold Plus Rewards', 'National Emerald Club', 'Enterprise Plus', 'Avis Preferred', 'Budget Fastbreak', 'Sixt Advantage', 'Alamo Insiders', 'Turo'],
  Cruises: ['Royal Caribbean Crown & Anchor', 'Carnival VIFP', 'Norwegian Latitudes', 'Celebrity Captain’s Club', 'Princess Captain’s Circle', 'MSC Voyagers Club', 'Disney Castaway Club', 'Viking'],
  'Card points': ['Chase Ultimate Rewards', 'Amex Membership Rewards', 'Capital One Miles', 'Citi ThankYou', 'Bilt Rewards', 'Wells Fargo Rewards', 'Discover Cashback Bonus',
    'Bank of America Travel Rewards', 'U.S. Bank Altitude', 'Barclays Arrival', 'Brex Rewards', 'Amazon Prime Rewards'],
};
const KIND_TAB: Record<string, string> = { airline: 'Airlines', airlines: 'Airlines', hotel: 'Hotels', hotels: 'Hotels', 'car rental': 'Car rental', train: 'Trains', trains: 'Trains',
  cruise: 'Cruises', cruises: 'Cruises', 'credit card': 'Card points', 'credit cards': 'Card points', 'credit cards and banks': 'Card points' };
const STOP = new Set(['the', 'of', 'club', 'rewards', 'reward', 'program', 'loyalty', 'miles', 'points', 'guest', 'one', 'plus', 'by', 'and']);
const words = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').split(' ').filter((w) => w && !STOP.has(w));

export function matchProgram(name: string, kind: string): { name: string; cat: string } {
  const w = words(name);
  let best = { name: '', cat: '', score: 0 };
  for (const [cat, list] of Object.entries(CATALOG)) for (const n of list) {
    const v = words(n), hit = v.filter((x) => w.includes(x)).length, score = hit && v[0] && w.includes(v[0]) ? hit + 1 : hit;
    if (score > best.score) best = { name: n, cat, score };
  }
  if (best.score >= 2) return { name: best.name, cat: best.cat };
  return { name: String(name).slice(0, 60) || 'Rewards program', cat: KIND_TAB[String(kind ?? '').toLowerCase()] ?? 'Other' };
}

type Prop = { name?: string; value?: unknown; kind?: number };
export type Account = { accountId?: number | string; displayName?: string; kind?: string; balanceRaw?: number | null; expirationDate?: string | null; properties?: Prop[]; login?: string; errorCode?: number };
const unitOf = (a: Account, cat: string) => /miles/i.test(a.displayName ?? '') || cat === 'Airlines' ? 'miles' : /night/i.test(a.displayName ?? '') ? 'nights' : 'points';
const luhn = (d: string) => { let s = 0; for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } s += n; } return s % 10 === 0; };

// One AwardWallet account to the fields of a ta_rewards row. Status is the elite-level property (kind 3); the Rewards
// Number is the account-number property (kind 1) when it is shared. A value that looks like a payment card is dropped.
export function rowOf(a: Account) {
  const m = matchProgram(a.displayName ?? '', a.kind ?? ''), props = Array.isArray(a.properties) ? a.properties : [];
  const tier = String(props.find((p) => p.kind === 3)?.value ?? '').slice(0, 30);
  let member = String(props.find((p) => p.kind === 1)?.value ?? '').trim().slice(0, 60);
  const d = member.replace(/[\s-]/g, ''); if (/^\d{13,19}$/.test(d) && luhn(d)) member = '';
  const bal = typeof a.balanceRaw === 'number' && isFinite(a.balanceRaw) && a.balanceRaw >= 0 ? Math.min(Math.round(a.balanceRaw), 1e9) : null;
  const exp = /^\d{4}-\d{2}-\d{2}/.test(String(a.expirationDate ?? '')) ? String(a.expirationDate).slice(0, 10) : null;
  return { name: m.name, cat: m.cat, tier, member, bal, unit: unitOf(a, m.cat), exp, ext_id: 'aw:' + String(a.accountId ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) };
}
