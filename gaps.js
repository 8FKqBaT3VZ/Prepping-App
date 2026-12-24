/**
 * Kit gap logic: matching items to "should contain" lines, battery types,
 * and which kits are portable (kept out of the home days-of-supply totals).
 * Pure functions, no app state, so they can be tested on their own.
 */

const norm = (s) => ' ' + String(s || '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';

/** Split match words into include and exclude phrases. */
export function parseMatch(match, fallbackName) {
  const parts = String(match || '').split(',').map((p) => p.trim()).filter(Boolean);
  if (!parts.some((p) => !p.startsWith('-'))) parts.push(String(fallbackName || ''));
  return {
    inc: parts.filter((p) => !p.startsWith('-')),
    exc: parts.filter((p) => p.startsWith('-')).map((p) => p.slice(1).trim()).filter(Boolean)
  };
}

/** Every word of the phrase starts a word in the text. */
function phraseIn(phrase, text) {
  const words = norm(phrase).trim().split(' ').filter(Boolean);
  return words.length > 0 && words.every((w) => text.includes(' ' + w));
}

/** Does item `it` count towards target line `t`? */
export function matchesTarget(t, it) {
  const { inc, exc } = parseMatch(t.match, t.name);
  const text = norm(it.name);
  if (exc.some((p) => phraseIn(p, text))) return false;
  return inc.some((p) => (p === '=spare' ? it.spare === 'yes' : p === '=food' ? it.type === 'food' : phraseIn(p, text)));
}

/**
 * Status of each target line against the items in its kit. Each item counts
 * towards one line only (the first that matches), so one torch can't fill
 * both "Torch" and "Lanterns".
 */
export function targetStatus(targets, items) {
  const used = new Set();
  return targets.map((t) => {
    const hits = items.filter((it) => !used.has(it.id) && matchesTarget(t, it));
    const want = Number(t.qty) > 0 ? Number(t.qty) : 1;
    let have = 0; const take = [];
    for (const it of hits) { if (have >= want) break; have += Number(it.qty) > 0 ? Number(it.qty) : 1; take.push(it); }
    if (t.status !== 'skip') take.forEach((it) => used.add(it.id));
    const state = t.status === 'skip' ? 'skip' : have >= want ? 'ok' : have > 0 ? 'short' : 'missing';
    return { t, have, want, short: Math.max(0, want - have), items: take, state };
  });
}

export const BATTERIES = ['AA', 'AAA', 'C', 'D', '9V', 'CR2032', 'CR123A', '18650', 'Rechargeable'];

/** Guess a battery type and count from free text such as "2 x AA Batteries" or "USB-C Rechargable". */
export function guessBattery(text) {
  const s = String(text || '');
  let m = s.match(/(\d+)\s*[x×]\s*(AAA|AA|CR2032|CR123A?|18650|9V|C|D)\b/i);
  if (m) return { battery: canon(m[2]), count: Number(m[1]) };
  m = s.match(/\b(AAA|AA|CR2032|CR123A?|18650|9V)\b/i);
  if (m) return { battery: canon(m[1]), count: 1 };
  if (/recharg|li-?ion|lithium|lipo/i.test(s)) return { battery: 'Rechargeable', count: 1 };
  return null;
}
const canon = (b) => { const u = b.toUpperCase(); return u === 'CR123' ? 'CR123A' : u; };

/** Kits you take with you. Their food and water don't count towards days at home. */
export const looksPortable = (kitName) => /grab|bag|car\b|vehicle|van\b|go[\s-]?bag|bug[\s-]?out|edc|pouch|rucksack/i.test(String(kitName || ''));

/** Default hours a kit's own food and water should last. */
export const defaultKitHours = (kitName) => (/car|vehicle|van/i.test(String(kitName || '')) ? 24 : /grab|go[\s-]?bag|bug/i.test(String(kitName || '')) ? 72 : 24);

/** Same name apart from case, spaces and punctuation. */
export const nameKey = (s) => norm(s).trim();
