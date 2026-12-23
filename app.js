/* Prepping Supply Tracker — offline web app.
 * All data stays on this device (localStorage). No account, no server.
 */
import { lookupBarcode, isValidBarcode } from './openfoodfacts.js';
import { scanOnce, stopScanning, scannerAvailable, cameraErrorMessage } from './scanner.js';
import { itemsToCsv, csvToItems } from './csv.js';
import { isFirstAidKit, firstAidLabel } from './firstaid.js';
import { TEMPLATES, suggestTemplate } from './templates.js';
import { targetStatus, BATTERIES, guessBattery, looksPortable, defaultKitHours, nameKey } from './gaps.js';
import { INGREDIENTS, STAPLES, matchIngredient, recipeBatches, RECIPES, recipeById, ROTATION, ROTATION_LABEL, PLAN_HOUSEHOLD, planDays, needsFor, amountFromSize, fmtAmount } from './meals.js';

const VERSION = '1.4.1';
const STORE_KEY = 'pst-data-v1';
const DEFAULT_KITS = ['Grab bag', 'Vehicle kit', 'Home power & light', 'Comms', 'First aid'];
const CASH_COUNT_MONTHS = 3; // cash is always counted every 3 months
const FOOD_CATEGORIES = ['Tinned', 'Dry goods', 'Freeze-dried', 'Snacks', 'Drinks', 'Other'];
const DEFAULT_SETTINGS = { household: 4, targetDays: 30, kcalPerPerson: 2000, litresPerDay: 3, cashTarget: 0 };
const BACKUP_DAYS = 30; // remind to export after this many days
/** Rows that hold settings rather than supplies: kit target lines and per-kit settings. */
const META_TYPES = new Set(['target', 'kitinfo']);

/* ================= storage ================= */

function load() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY));
    if (d && Array.isArray(d.items)) return { items: d.items, settings: { ...DEFAULT_SETTINGS, ...d.settings }, lastExport: d.lastExport || null, shopDone: d.shopDone || {} };
  } catch { /* fall through */ }
  return { items: [], settings: { ...DEFAULT_SETTINGS }, lastExport: null, shopDone: {} };
}
let db = load();
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(db)); }
  catch { toast('Could not save — device storage is full'); }
}
// Ask the browser not to clear our data under storage pressure.
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'id-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8));

/* ================= helpers ================= */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => isoOf(new Date());
const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
function addDays(iso, n) { const d = parseISO(iso); d.setDate(d.getDate() + n); return isoOf(d); }
function addMonths(iso, n) {
  const d = parseISO(iso); const day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return isoOf(d);
}
const daysUntil = (iso) => Math.round((parseISO(iso) - parseISO(todayISO())) / 86400000);
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function fmtDate(iso, withYear) {
  const d = parseISO(iso);
  const y = withYear || d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : '';
  return `${DOW[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}${y}`;
}
function relDays(n) {
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}
function tone(iso) {
  if (!iso) return 'none';
  const n = daysUntil(iso);
  return n < 0 ? 'urgent' : n <= 14 ? 'soon' : 'ok';
}
const fmtNum = (n) => Math.round(n).toLocaleString('en-GB');
const fmtGBP = (n) => '£' + (Number(n) || 0).toLocaleString('en-GB', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
const num = (v) => { if (v === '' || v === null || v === undefined) return null; const n = Number(v); return Number.isFinite(n) ? n : null; };

const DATE_WORD = { food: 'Exp', water: 'Rotate', kit: 'Check', cash: 'Count', aid: 'Exp' };
function dateChip(it) {
  if (!it.date) return '<span class="chip none">No date</span>';
  const n = daysUntil(it.date);
  const word = n < 0 ? (it.type === 'food' || it.type === 'aid' ? 'Expired' : 'Overdue') : DATE_WORD[it.type];
  const d = parseISO(it.date);
  const label = n < 0 ? `${word} ${d.getDate()} ${MON[d.getMonth()]}` : `${word} ${d.getDate()} ${MON[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + String(d.getFullYear()).slice(2) : ''}`;
  return `<span class="chip ${tone(it.date)}">${esc(label)}</span>`;
}

const ICON = {
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  gear: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  chev: '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:18px;height:18px;flex-shrink:0"><path d="M9 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" aria-hidden="true" style="width:20px;height:20px"><path d="M15 6l-6 6 6 6"/></svg>',
  warn: '<svg viewBox="0 0 24 24" aria-hidden="true" style="stroke:#E8A33D;stroke-width:2"><path d="M12 3l10 18H2z"/><path d="M12 10v4M12 17.5v.5"/></svg>',
  ok: '<svg viewBox="0 0 24 24" aria-hidden="true" style="stroke:#8FB573;stroke-width:2.2"><path d="M5 12l5 5 9-10"/></svg>',
  info: '<svg viewBox="0 0 24 24" aria-hidden="true" style="stroke:#E8A33D;stroke-width:2"><circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16.5v.5"/></svg>',
  scan: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7V4h3M18 4h3v3M21 17v3h-3M6 20H3v-3"/><path d="M7 8v8M10 8v8M13 8v8M16 8v8"/></svg>',
  tick: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  cash: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4M18 10v4"/></svg>',
  edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M6.5 17.5l11-11"/></svg>',
  undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v7h14v-7"/></svg>'
};

/* ================= derived data ================= */

const byType = (t) => db.items.filter((i) => i.type === t);
const isExpired = (i) => (i.type === 'food' || i.type === 'aid') && !!i.date && i.date < todayISO();
/** Food and water that count towards days at home: in date, and not packed in a grab bag or car kit. */
const atHome = (i) => !isExpired(i) && !(i.kit && kitPortable(i.kit));
const homeFood = () => byType('food').filter(atHome);
const homeWater = () => byType('water').filter(atHome);
const kcalOf = (items) => items.reduce((a, i) => a + (num(i.qty) || 0) * (num(i.kcalPerUnit) || 0), 0);
const litresOf = (items) => items.reduce((a, i) => a + (num(i.qty) || 0) * (num(i.litresEach) || 0), 0);
function supply() {
  const s = db.settings;
  const kcal = kcalOf(homeFood());
  const litres = litresOf(homeWater());
  const stock = mealStock();
  const plan = planDays(stock, mealScale());
  const foodDays = plan.days;
  const waterDays = litres / (s.household * s.litresPerDay);
  return { kcal, litres, stock, foodDays, foodLimiter: plan.limiter, waterDays, overall: Math.min(foodDays, waterDays), limiter: waterDays < foodDays ? 'water' : 'food' };
}
/** Meal plan is written for 4; scale portions to the household size. */
const mealScale = () => db.settings.household / PLAN_HOUSEHOLD;
/** Amount of one item in its ingredient's unit: typed amount, else read from the pack size. */
/** Ingredient for an item: picked by hand, 'none' to leave it out, else matched from its name. */
const ingOf = (i) => (i.type !== 'food' || i.ingredient === 'none' ? '' : INGREDIENTS[i.ingredient] ? i.ingredient : matchIngredient(i.name));
const ingAmount = (i) => { const k = ingOf(i); return !k ? null : num(i.ingredientAmount) ?? amountFromSize(i.size, INGREDIENTS[k].unit); };
function mealStock() {
  const stock = {};
  homeFood().forEach((i) => { const k = ingOf(i); if (k) stock[k] = (stock[k] || 0) + (num(i.qty) ?? 1) * (ingAmount(i) || 0); });
  return stock;
}
const ingName = (k) => (INGREDIENTS[k] ? INGREDIENTS[k].name : k);
const cashValue = (i) => (num(i.qty) ?? 1) * (num(i.valueEach) || 0);
const cashTotal = (items = byType('cash')) => items.reduce((a, i) => a + cashValue(i), 0);
/** First date in the 3-monthly series from `from` that is after `after`. */
function nextCashCount(from, after) {
  let n = 0, d = from;
  while (d <= after) d = addMonths(from, CASH_COUNT_MONTHS * ++n);
  return d;
}
/**
 * Record a cash count today and move to the next date in the series. A date
 * more than a month off is left alone, so extra counts during monthly kit
 * checks don't keep pushing it back.
 */
function markCounted(i) {
  const t = todayISO();
  i.lastChecked = t;
  i.date = nextCashCount(i.date || t, addMonths(t, 1));
}
/** Cash saved or imported without a count date gets one 3 months on. */
function ensureCashDates() {
  let changed = false;
  byType('cash').forEach((i) => { if (!i.date) { i.date = nextCashCount(i.lastChecked || todayISO(), todayISO()); changed = true; } });
  if (changed) save();
}

const firstAidKits = () => db.items.filter((i) => isFirstAidKit(i) || (i.type === 'kit' && aidIn(i.id).length))
  .sort((a, b) => firstAidLabel(a).localeCompare(firstAidLabel(b)));
const aidIn = (id) => db.items.filter((i) => i.type === 'aid' && i.inside === id);
/** Contents whose first aid kit no longer exists, e.g. after an import. */
const looseAid = () => { const ids = new Set(db.items.filter((i) => i.type === 'kit').map((i) => i.id)); return byType('aid').filter((i) => !ids.has(i.inside)); };
const aidParentLabel = (i) => { const k = db.items.find((x) => x.id === i.inside); return k ? firstAidLabel(k) : 'Not in a first aid kit'; };
const byExpiry = (a, b) => (a.date || '9').localeCompare(b.date || '9') || a.name.localeCompare(b.name);
const expiredIn = (id) => aidIn(id).filter((i) => i.date && i.date < todayISO()).length;
function aidSummary(items) {
  if (!items.length) return 'No contents listed yet';
  const expired = items.filter((i) => i.date && i.date < todayISO()).length;
  const next = items.filter((i) => i.date && i.date >= todayISO()).sort(byExpiry)[0];
  return [`${items.length} item${items.length === 1 ? '' : 's'}`, expired ? `${expired} expired` : '', next ? `next expiry ${fmtDate(next.date)}` : ''].filter(Boolean).join(' · ');
}

/* ---------- kit settings, target lists and batteries ---------- */

/** Every field an item can have, so rows of any type have the same shape. */
const blankItem = () => ({ qty: 1, size: '', kcalPerUnit: null, category: '', litresEach: null, valueEach: null, ingredient: '', ingredientAmount: null, kit: '', intervalMonths: null, date: '', location: '', barcode: '', lastChecked: '', notes: '', inside: '', firstAid: '', battery: '', batteryCount: null, spare: '', chargeMonths: null, chargeDate: '', match: '', status: '', portable: '', targetHours: null, people: null });
const kitInfo = (name) => db.items.find((i) => i.type === 'kitinfo' && i.kit === name);
function kitInfoFor(name) {
  let k = kitInfo(name);
  if (!k) { k = { ...blankItem(), id: newId(), type: 'kitinfo', name, kit: name }; db.items.push(k); }
  return k;
}
/** Grab bags and car kits travel with you, so their food and water aren't counted as days at home. */
function kitPortable(name) { const k = kitInfo(name); return k && k.portable ? k.portable === 'yes' : looksPortable(name); }
const kitHours = (name) => num(kitInfo(name)?.targetHours) || defaultKitHours(name);
/** People a kit's food and water are for: set per kit, else 1 for a grab bag and the household for anything else. */
const kitPeople = (name) => num(kitInfo(name)?.people) || (/grab|go[\s-]?bag|bug/i.test(name) ? 1 : db.settings.household);
const targetsFor = (scope) => db.items.filter((t) => t.type === 'target' && (scope.inside ? t.inside === scope.inside : !t.inside && t.kit === scope.kit));
/** What a target list is checked against: the kit's in-date contents. */
const scopeItems = (scope) => (scope.inside ? aidIn(scope.inside) : db.items.filter((i) => !META_TYPES.has(i.type) && i.type !== 'aid' && kitOf(i) === scope.kit)).filter((i) => !isExpired(i));
const gapsFor = (scope) => targetStatus(targetsFor(scope), scopeItems(scope));
/** Every target list in the app, by kit or first aid kit. */
function allScopes() {
  const out = [], seen = new Set();
  byType('target').forEach((t) => {
    const key = t.inside ? 'i:' + t.inside : 'k:' + t.kit;
    if (seen.has(key)) return; seen.add(key);
    const fak = t.inside && db.items.find((x) => x.id === t.inside);
    if (t.inside && !fak) return;
    out.push(t.inside ? { inside: t.inside, label: firstAidLabel(fak), href: `#/firstaid/${encodeURIComponent(t.inside)}` } : { kit: t.kit, label: t.kit, href: `#/kit/${encodeURIComponent(t.kit)}` });
  });
  return out.sort((a, b) => a.label.localeCompare(b.label));
}
/** Battery a device takes: set on the item, or guessed from its details and notes. */
function batteryOf(i) {
  if (i.type !== 'kit' || i.spare === 'yes') return null;
  if (i.battery) return { battery: i.battery, count: num(i.batteryCount) || 1, guessed: false };
  const g = guessBattery(`${i.size} ${i.notes}`);
  return g ? { ...g, guessed: true } : null;
}
/** Spare battery stock: marked as spare; type set, or read from the name (e.g. "AA batteries"). */
const spareBattery = (i) => (i.spare === 'yes' ? i.battery || guessBattery(i.name)?.battery || guessBattery(i.size)?.battery || '' : '');
const chargeable = (i) => i.type === 'kit' && i.spare !== 'yes' && (i.battery === 'Rechargeable' || (!i.battery && batteryOf(i)?.battery === 'Rechargeable'));
/** Kit and location names as already used, so "Glove box" and "Glove Box" become one. */
const usedKits = () => { const m = new Map(); db.items.forEach((i) => { if (i.kit && i.type !== 'aid') { const k = nameKey(i.kit); m.set(k, [...(m.get(k) || []), i.kit]); } }); return m; };
const usedLocations = () => { const m = new Map(); db.items.forEach((i) => { if (i.location) { const k = nameKey(i.location); m.set(k, [...(m.get(k) || []), i.location]); } }); return m; };
/** The most used spelling of each name. */
const mostUsed = (list) => { const c = {}; list.forEach((x) => (c[x] = (c[x] || 0) + 1)); return Object.entries(c).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]; };
function canonName(v, used) { const s = String(v || '').trim(); if (!s) return ''; const hit = used.get(nameKey(s)); return hit ? mostUsed(hit) : s; }
const daysSinceExport = () => (db.lastExport ? -daysUntil(db.lastExport) : null);

const EVENT_TYPE = { food: 'expiry', water: 'service', kit: 'check', cash: 'check', aid: 'expiry', kitinfo: 'size' };
const EVENT_LABEL = { food: 'Food expiry', water: 'Water rotation', kit: 'Kit check / test', cash: 'Cash count', aid: 'First aid expiry', kitinfo: "Children's size check" };
function events() {
  const ev = [];
  db.items.forEach((i) => {
    if (i.type === 'target') return;
    if (i.date && (i.type !== 'kitinfo' || num(i.intervalMonths))) ev.push({ item: i, date: i.date, type: EVENT_TYPE[i.type] });
    if (i.chargeDate && num(i.chargeMonths)) ev.push({ item: i, date: i.chargeDate, type: 'charge' });
  });
  return ev.sort((a, b) => a.date.localeCompare(b.date));
}
const eventHref = (e) => (e.type === 'charge' ? '#/batteries' : e.item.type === 'kitinfo' ? `#/kit/${encodeURIComponent(e.item.kit)}` : `#/edit/${e.item.id}`);
const kitOf = (i) => (META_TYPES.has(i.type) ? '' : i.type === 'kit' ? (i.kit || 'Other') : (i.kit || ''));
const packedItems = () => db.items.filter((i) => kitOf(i));
/** Kit names in use (one spelling each); the starter names only until you have your own. */
function kitNames() {
  const used = [...usedKits().values()].map(mostUsed);
  return used.length ? used.sort() : [...DEFAULT_KITS];
}
const bar = (days, colour) => `<div class="bar"><div style="width:${Math.max(2, Math.min(100, Math.round(days / db.settings.targetDays * 100)))}%;background:${colour}"></div></div>`;
const shortBy = (d) => d >= db.settings.targetDays ? 'Target met' : `${Math.ceil(db.settings.targetDays - d)} days short`;
const itemSub = (i) => [i.type === 'cash' ? `${fmtGBP(cashValue(i))}${(num(i.qty) ?? 1) !== 1 ? ` (${i.qty} × ${fmtGBP(i.valueEach)})` : ''}` : i.type === 'water' && i.litresEach ? `${i.qty ?? 1} × ${i.litresEach} L` : `${i.qty ?? 1}${i.size ? ' × ' + i.size : ''}`, i.type === 'aid' ? aidParentLabel(i) : i.kit || i.location].filter(Boolean).join(' · ');

/* ================= UI state ================= */

const ui = {
  foodTab: 'food',
  calMonth: null, calSel: null, calFilter: 'all',
  draft: null, lookup: { status: 'idle' }, filled: new Set(),
  checks: new Set(), pendingImport: null
};

/* ================= screens ================= */

function header(title, sub, right = '') {
  return `<div class="row" style="align-items:flex-start;justify-content:space-between">
    <div class="stack" style="gap:4px">${sub ? `<div class="small muted">${sub}</div>` : ''}<h1>${title}</h1></div>
    <div class="row" style="gap:8px">${right}</div></div>`;
}
const addBtn = (type) => `<a class="icon-btn" href="#/add${type ? '/' + type : ''}" aria-label="Add item">${ICON.plus}</a>`;

function emptyStart() {
  return `<div class="card"><h2>No supplies yet</h2>
    <p class="small muted" style="margin:0">Add your first item, import a CSV in Settings, or load sample data to explore the app.</p>
    <a class="btn btn-primary" href="#/add">Add first item</a>
    <button class="btn btn-secondary" data-action="load-sample">Load sample data</button></div>`;
}

function viewHome() {
  const s = db.settings, sup = supply(), t = todayISO();
  const ev = events();
  const overdue = ev.filter((e) => e.date < t);
  const nextExp = ev.find((e) => e.date >= t && (e.type === 'expiry' || e.type === 'service'));
  const nextChk = ev.find((e) => e.date >= t && (e.type === 'check' || e.type === 'charge' || e.type === 'size'));
  const since = daysSinceExport();
  const shop = shoppingList();
  const kitItems = byType('kit');
  const inDate = kitItems.filter((i) => !i.date || i.date >= t).length;
  const soon = ev.filter((e) => e.date >= t && daysUntil(e.date) <= 14).slice(0, 6);
  const nextCard = (e, label, markCls, colour, href) => e ? `<a class="card" href="${href}" style="gap:6px;padding:14px">
      <span class="eyebrow row" style="gap:6px"><span class="mark ${markCls}"></span>${label}</span>
      <span class="big" style="font-size:24px;color:${colour}">${esc(relDays(daysUntil(e.date)))}</span>
      <span style="font-size:14px;font-weight:500">${esc(e.item.name)}</span>
      <span class="tiny muted">${esc(fmtDate(e.date))}</span></a>`
    : `<div class="card" style="gap:6px;padding:14px"><span class="eyebrow row" style="gap:6px"><span class="mark ${markCls}"></span>${label}</span><span class="small muted">Nothing scheduled</span></div>`;

  return `${header('Readiness', `${fmtDate(t)} · household of ${s.household}`, `<a class="icon-btn" href="#/settings" aria-label="Settings">${ICON.gear}</a>${addBtn()}`)}
  ${db.items.length === 0 ? emptyStart() : `
  <div class="card">
    <div class="between"><span class="eyebrow">Total days of supply</span><span class="tiny muted">Target ${s.targetDays}</span></div>
    <div class="row" style="align-items:baseline;gap:10px">
      <span class="big" style="font-size:64px;color:var(--sand)">${Math.floor(sup.overall)}</span>
      <span style="font-size:15px;line-height:1.3">days<br><span class="small muted">limited by ${sup.limiter}</span></span>
    </div>
    <a href="#/food" class="stack" style="gap:6px;text-decoration:none;color:var(--text)"><div class="between small"><span>Food</span><strong>${Math.floor(sup.foodDays)} days</strong></div>${bar(sup.foodDays, 'var(--sand)')}</a>
    <a href="#/food/water" class="stack" style="gap:6px;text-decoration:none;color:var(--text)"><div class="between small"><span>Water</span><strong>${Math.floor(sup.waterDays)} days</strong></div>${bar(sup.waterDays, 'var(--blue)')}</a>
  </div>
  ${since === null || since > BACKUP_DAYS ? `<div class="alert warn">${ICON.warn}<span class="stack" style="gap:6px;flex:1"><span class="head">Back up your data</span><span class="small">${since === null ? 'You have never exported a backup.' : `Last backup ${since} days ago.`} This phone holds the only copy, and iOS can clear web app data you haven't opened for a while.</span><button class="btn btn-primary" data-action="export">Export CSV now</button></span></div>` : ''}
  ${overdue.length ? `<a class="alert warn" href="#/calendar">${ICON.warn}<span class="stack" style="gap:2px;flex:1"><span class="head">${overdue.length} overdue or expired</span><span class="small">${esc(overdue[0].item.name)} · ${esc(fmtDate(overdue[0].date))}${overdue.length > 1 ? ` and ${overdue.length - 1} more` : ''}</span></span>${ICON.chev}</a>` : ''}
  <div class="grid2">
    ${nextCard(nextExp, 'Next expiry', nextExp && nextExp.type === 'service' ? 'service' : 'expiry', 'var(--amber)', nextExp ? `#/edit/${nextExp.item.id}` : '#/calendar')}
    ${nextCard(nextChk, 'Next check', nextChk ? nextChk.type : 'check', 'var(--sand)', nextChk ? (nextChk.item.type === 'cash' ? '#/cash' : nextChk.type === 'check' ? `#/kit/${encodeURIComponent(nextChk.item.kit || 'Other')}` : eventHref(nextChk)) : '#/kit')}
  </div>
  <div class="grid2">
    <a class="card" href="#/food" style="gap:2px;padding:12px"><span class="stat" style="font-size:17px;line-height:1.3">${sup.foodLimiter ? esc(ingName(sup.foodLimiter).replace(/ \(.*\)$/, '')) : 'None'}</span><span class="tiny muted">food runs out first</span></a>
    <a class="card" href="#/food/water" style="gap:2px;padding:12px"><span class="stat">${fmtNum(sup.litres)} L</span><span class="tiny muted">water</span></a>
    <a class="card" href="#/kit" style="gap:2px;padding:12px"><span class="stat">${inDate}/${kitItems.length}</span><span class="tiny muted">kit in date</span></a>
    <a class="card" href="#/cash" style="gap:2px;padding:12px"><span class="stat">${fmtGBP(Math.round(cashTotal()))}</span><span class="tiny muted">cash${s.cashTarget ? ` · target ${fmtGBP(s.cashTarget)}` : ' stored'}</span></a>
  </div>
  <a class="list-row" href="#/shopping"><span class="main"><span class="title">Shopping list</span><span class="sub">${shop.count ? `${shop.count} thing${shop.count === 1 ? '' : 's'} to buy or replace` : 'Nothing to buy'}</span></span>${shop.count ? `<span class="chip soon">${shop.count}</span>` : ''}${ICON.chev}</a>
  <div class="stack">
    <div class="between"><h2>Next 14 days</h2><a class="link-btn" href="#/calendar">Calendar</a></div>
    ${soon.length ? soon.map(eventRow).join('') : '<div class="empty">Nothing due in the next two weeks.</div>'}
  </div>`}`;
}

function eventRow(e) {
  const d = parseISO(e.date);
  return `<a class="list-row" href="${eventHref(e)}">
    <span class="datebox"><span>${DOW[d.getDay()]}</span><span>${d.getDate()}</span></span>
    <span class="main"><span class="title">${esc(e.item.type === 'kitinfo' ? `Check sizes: ${e.item.kit}` : e.item.name)}</span><span class="sub">${esc([e.type === 'charge' ? 'Charge' : EVENT_LABEL[e.item.type], e.item.type === 'aid' ? aidParentLabel(e.item) : e.item.type === 'kit' ? e.item.kit : e.item.type === 'kitinfo' ? '' : e.item.location || e.item.kit].filter(Boolean).join(' · '))}</span></span>
    <span class="mark ${e.type}"></span></a>`;
}

function itemRow(i) {
  return `<a class="list-row" href="#/edit/${i.id}"><span class="main"><span class="title">${esc(i.name)}</span><span class="sub">${esc(itemSub(i))}</span></span>${dateChip(i)}</a>`;
}

function viewFood(sub) {
  if (sub === 'water') ui.foodTab = 'water';
  const s = db.settings, sup = supply(), water = ui.foodTab === 'water';
  const seg = `<div class="seg" style="grid-template-columns:repeat(2,minmax(0,1fr))">
    <button aria-pressed="${!water}" data-action="food-tab" data-tab="food">Food</button>
    <button aria-pressed="${water}" data-action="food-tab" data-tab="water">Water</button></div>`;
  if (!water) {
    const food = byType('food');
    const dated = food.filter((i) => i.date).sort((a, b) => a.date.localeCompare(b.date));
    const need = needsFor(s.targetDays, mealScale());
    const rows = Object.keys(INGREDIENTS).map((k) => {
      const have = sup.stock[k] || 0, want = need[k] || 0;
      return { k, have, want, short: Math.max(0, want - have), ratio: want ? have / want : 1 };
    }).sort((a, b) => a.ratio - b.ratio || ingName(a.k).localeCompare(ingName(b.k)));
    const shortN = rows.filter((r) => r.short > 1e-9).length;
    const extras = food.filter((i) => !ingOf(i));
    const noSize = food.filter((i) => ingOf(i) && !ingAmount(i));
    const scale = mealScale();
    const ingRow = (r) => { const u = INGREDIENTS[r.k].unit; return `<div class="list-row"><span class="main"><span class="title">${esc(ingName(r.k))}</span><span class="sub">Have ${esc(fmtAmount(r.have, u))} · need ${esc(fmtAmount(r.want, u))}</span></span>${r.short > 1e-9 ? `<span class="chip ${r.have ? 'soon' : 'urgent'}">${esc(fmtAmount(r.short, u))} short</span>` : '<span class="chip ok">Enough</span>'}</div>`; };
    return `${header('Food &amp; water', `Household of ${s.household}`, addBtn('food'))}${seg}
    <div class="card">
      <span class="eyebrow">Days on the meal plan</span>
      <div class="row" style="align-items:baseline;gap:8px"><span class="big" style="font-size:52px;color:var(--sand)">${sup.foodDays}</span><span>days of food</span></div>
      <div class="small muted">${sup.foodLimiter ? `Day ${sup.foodDays + 1} can't be cooked: ${esc(ingName(sup.foodLimiter))} runs out first.` : 'Every planned meal is covered.'} Three meals a day from the 7-day rotation${s.household !== PLAN_HOUSEHOLD ? `, scaled from 4 to ${s.household} people` : ''}.</div>
      ${bar(sup.foodDays, 'var(--sand)')}
      <div class="between small"><span class="muted">Target ${s.targetDays} days</span><strong style="color:${sup.foodDays >= s.targetDays ? 'var(--green)' : 'var(--amber)'}">${shortBy(sup.foodDays)}</strong></div>
      <a class="link-btn" href="#/recipes" style="align-self:flex-start">Recipe Book and rotation</a>
    </div>
    ${notCounted('food')}
    <div class="stack"><div class="between"><h2>Use first</h2><span class="tiny muted">Oldest stock first</span></div>
      ${dated.length ? dated.slice(0, 5).map(itemRow).join('') : '<div class="empty">No food with expiry dates yet.</div>'}</div>
    ${noSize.length ? `<div class="alert warn">${ICON.info}<div class="stack" style="gap:3px"><span class="head">${noSize.length} item${noSize.length === 1 ? '' : 's'} not counted: pack size needed</span><span class="tiny">${esc(noSize.map((i) => i.name).join(', '))}. Add a pack size such as "1 kg bag" or "500 ml".</span></div></div>` : ''}
    <div class="stack"><div class="between"><h2>Meals you can make</h2><span class="tiny muted">Batches for the family</span></div>
      <div class="tiny muted">Each recipe on its own, from all your stock. Shared ingredients are counted for every recipe, so the days figure above is the true total.</div>
      ${RECIPES.map((r) => { const b = recipeBatches(r, sup.stock, scale); return `<a class="list-row" href="#/recipes/${r.id}"><span class="main"><span class="title">${esc(r.name)}</span><span class="sub">${b.n ? `${b.n} batch${b.n === 1 ? '' : 'es'}` : 'Can\'t make'} · ${b.n ? 'then' : 'short of'} ${esc(ingName(b.limiter))}</span></span><span class="chip ${b.n ? 'ok' : 'urgent'}">${b.n}</span></a>`; }).join('')}</div>
    <div class="stack"><div class="between"><h2>Ingredients for ${s.targetDays} days</h2><span class="tiny muted">${shortN ? `${shortN} short` : 'All covered'}</span></div>
      ${rows.map(ingRow).join('')}
      <div class="tiny muted">Not counted, but check you have them: ${esc(STAPLES.join(', '))}.</div></div>
    ${extras.length ? `<div class="stack"><h2>Not in the meal plan (${extras.length})</h2><div class="tiny muted">These names didn't match any meal-plan ingredient, so they don't add to days of food. If one should, edit it and pick the ingredient.</div>${[...extras].sort((a, b) => a.name.localeCompare(b.name)).map(itemRow).join('')}</div>` : ''}
    <div class="stack"><h2>All food (${food.length})</h2>${food.length ? [...food].sort((a, b) => a.name.localeCompare(b.name)).map(itemRow).join('') : `<a class="btn btn-secondary" href="#/add/food">Add food</a>`}</div>`;
  }
  const w = byType('water');
  const target = s.targetDays * s.household * s.litresPerDay;
  return `${header('Food &amp; water', `Household of ${s.household}`, addBtn('water'))}${seg}
  <div class="card">
    <span class="eyebrow">Water stored</span>
    <div class="row" style="align-items:baseline;gap:8px"><span class="big" style="font-size:52px;color:var(--blue)">${fmtNum(sup.litres)} L</span><span>≈ ${Math.floor(sup.waterDays)} days</span></div>
    <div class="small muted">At ${s.litresPerDay} L per person per day for ${s.household} people</div>
    ${bar(sup.waterDays, 'var(--blue)')}
    <div class="between small"><span class="muted">Target ${s.targetDays} days · ${fmtNum(target)} L</span><strong style="color:${sup.waterDays >= s.targetDays ? 'var(--green)' : 'var(--amber)'}">${shortBy(sup.waterDays)}</strong></div>
  </div>
  ${notCounted('water')}
  <div class="stack"><h2>Containers (${w.length})</h2>${w.length ? w.map(itemRow).join('') : `<a class="btn btn-secondary" href="#/add/water">Add water</a>`}</div>`;
}

/** Say which food or water is left out of the home totals, and why. */
function notCounted(type) {
  const all = byType(type), expired = all.filter(isExpired), away = all.filter((i) => !isExpired(i) && i.kit && kitPortable(i.kit));
  if (!expired.length && !away.length) return '';
  const kits = [...new Set(away.map((i) => i.kit))];
  const awayTxt = away.length ? `${type === 'food' ? `${fmtNum(kcalOf(away))} kcal` : `${fmtNum(litresOf(away))} L`} packed in ${kits.join(', ')}, which go with you. Each kit shows its own hours of supply.` : '';
  const expTxt = expired.length ? `${expired.length} expired item${expired.length === 1 ? '' : 's'}: ${expired.map((i) => i.name).join(', ')}. Replace ${expired.length === 1 ? 'it' : 'them'} (they're on the shopping list).` : '';
  return `<div class="alert warn">${ICON.info}<div class="stack" style="gap:3px"><span class="head">Not counted in days at home</span>${expTxt ? `<span class="tiny">${esc(expTxt)}</span>` : ''}${awayTxt ? `<span class="tiny">${esc(awayTxt)}</span>` : ''}</div></div>`;
}

function viewKit() {
  const t = todayISO(), kit = byType('kit');
  const overdue = kit.filter((i) => i.date && i.date < t).length;
  const due = kit.filter((i) => i.date && i.date >= t && daysUntil(i.date) <= 14).length;
  const ok = kit.length - overdue - due;
  const groups = {};
  packedItems().forEach((i) => (groups[kitOf(i)] ||= []).push(i));
  byType('target').forEach((t) => { if (!t.inside && t.kit) groups[t.kit] ||= []; });
  const kits = Object.keys(groups).sort();
  const aidKits = firstAidKits();
  const devices = byType('kit').filter((i) => batteryOf(i)).length, charging = byType('kit').filter((i) => chargeable(i) && i.chargeDate && i.chargeDate < t).length;
  const shop = shoppingList();
  const intervals = kit.filter((i) => i.intervalMonths).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  return `${header('Kit', `${kits.length} kit${kits.length === 1 ? '' : 's'} · ${kit.length} item${kit.length === 1 ? '' : 's'}`, addBtn('kit'))}
  <div class="grid3">
    <div class="card" style="padding:12px;gap:4px"><span class="stat" style="color:var(--amber)">${overdue}</span><span class="tiny muted">Overdue</span></div>
    <div class="card" style="padding:12px;gap:4px"><span class="stat" style="color:var(--sand)">${due}</span><span class="tiny muted">Due in 14 days</span></div>
    <div class="card" style="padding:12px;gap:4px"><span class="stat" style="color:var(--green)">${ok}</span><span class="tiny muted">In date</span></div>
  </div>
  <a class="list-row" href="#/cash"><span class="main"><span class="title">Cash</span><span class="sub">${fmtGBP(cashTotal())} in ${byType('cash').length} place${byType('cash').length === 1 ? '' : 's'}</span></span>${ICON.chev}</a>
  <a class="list-row" href="#/shopping"><span class="main"><span class="title">Shopping list</span><span class="sub">${shop.count ? `${shop.count} thing${shop.count === 1 ? '' : 's'} to buy or replace` : 'Nothing to buy'}</span></span>${ICON.chev}</a>
  <a class="list-row" href="#/batteries"><span class="main"><span class="title">Batteries &amp; charging</span><span class="sub">${devices} device${devices === 1 ? '' : 's'}${charging ? ` · ${charging} need${charging === 1 ? 's' : ''} charging` : ''}</span></span>${ICON.chev}</a>
  <a class="list-row" href="#/firstaid"><span class="main"><span class="title">First aid kits</span><span class="sub">${esc(aidKits.length ? `${aidKits.length} kit${aidKits.length === 1 ? '' : 's'} · ${aidSummary(byType('aid'))}` : 'Contents and expiry dates')}</span></span>${ICON.chev}</a>
  <div class="stack"><h2>Kits</h2>
  ${kits.length ? kits.map((k) => {
    const items = groups[k];
    const next = items.filter((i) => i.date).sort((a, b) => a.date.localeCompare(b.date))[0];
    const late = items.filter((i) => i.date && i.date < t).length;
    const gaps = gapsFor({ kit: k }), missing = gaps.filter((g) => g.state === 'missing' || g.state === 'short').length;
    return `<a class="card" href="#/kit/${encodeURIComponent(k)}" style="gap:8px">
      <div class="between" style="align-items:center"><strong style="font-size:16px">${esc(k)}</strong>${next ? dateChip(next) : '<span class="chip none">No dates</span>'}</div>
      <div class="small muted">${items.length} item${items.length === 1 ? '' : 's'}${late ? ` · ${late} overdue` : ''}${gaps.length ? ` · ${missing ? `${missing} missing` : 'nothing missing'}` : ''}</div>
      <div class="row small" style="justify-content:space-between;color:var(--sand);font-weight:600"><span>Open checklist</span>${ICON.chev}</div></a>`;
  }).join('') : `<div class="empty">No kit yet.</div><a class="btn btn-secondary" href="#/add/kit">Add kit item</a>`}</div>
  ${intervals.length ? `<div class="stack"><h2>Service &amp; test intervals</h2>${intervals.map((i) => `<a class="list-row" href="#/edit/${i.id}"><span class="main"><span class="title">${esc(i.name)}</span><span class="sub">${esc(i.kit || '')} · every ${i.intervalMonths} month${i.intervalMonths === 1 ? '' : 's'}</span></span>${dateChip(i)}</a>`).join('')}</div>` : ''}`;
}

function viewKitDetail(name) {
  const items = packedItems().filter((i) => kitOf(i) === name);
  const cashIn = cashTotal(items.filter((i) => i.type === 'cash'));
  items.sort((a, b) => (a.type === 'kit') - (b.type === 'kit') || a.name.localeCompare(b.name));
  const done = items.filter((i) => ui.checks.has(i.id)).length;
  const last = items.map((i) => i.lastChecked).filter(Boolean).sort().pop();
  return `<a class="link-btn" href="#/kit" style="align-self:flex-start">${ICON.back} Kit</a>
  <div class="stack" style="gap:4px"><h1>${esc(name)}</h1><div class="small muted">${items.length} item${items.length === 1 ? '' : 's'}${cashIn ? ` · ${fmtGBP(cashIn)} cash` : ''}${last ? ` · last checked ${esc(fmtDate(last))}` : ''}</div></div>
  ${kitSupplyCard(name)}
  ${items.length ? `<div class="card">
    <div class="between"><strong style="font-size:14px">Kit check</strong><span class="big" style="font-size:20px;color:var(--sand)">${done} / ${items.length}</span></div>
    <div class="bar"><div style="width:${Math.round(done / items.length * 100)}%;background:var(--green)"></div></div>
    <div class="tiny muted">Tick each item once it is present, in date and working. Completing the check sets each ticked equipment item's next check from its interval, and moves cash to its next 3-monthly count. Food and water keep their own expiry dates.</div>
  </div>
  <div class="stack">${items.map((i) => `<div class="check-wrap"><button class="list-row check-row" data-action="toggle-check" data-id="${i.id}" aria-pressed="${ui.checks.has(i.id)}">
      <span class="box">${ui.checks.has(i.id) ? ICON.tick : ''}</span>
      <span class="main"><span class="title">${esc(i.name)}</span><span class="sub">${esc([i.type === 'food' ? 'Food' : i.type === 'water' ? 'Water' : i.type === 'cash' ? 'Cash ' + fmtGBP(cashValue(i)) : expiredIn(i.id) ? `${expiredIn(i.id)} expired inside` : '', i.notes, i.type === 'kit' && i.intervalMonths ? `every ${i.intervalMonths} mo` : ''].filter(Boolean).join(' · ') || itemSub(i))}</span></span>
      ${dateChip(i)}</button>
      <a class="icon-btn edit-btn" href="#/edit/${i.id}" aria-label="Edit ${esc(i.name)}">${ICON.edit}</a></div>`).join('')}</div>
  <button class="btn ${done ? 'btn-primary' : 'btn-secondary'} btn-block" data-action="complete-check" data-kit="${esc(name)}" ${done ? '' : 'disabled'}>${done === items.length ? 'Complete kit check' : done ? `Save check (${done} of ${items.length} ticked)` : 'Tick items to check them off'}</button>`
  : '<div class="empty">No items in this kit.</div>'}
  <div class="grid2"><a class="btn btn-secondary" href="#/add/kit/${encodeURIComponent(name)}">Add equipment</a><a class="btn btn-secondary" href="#/add/food/${encodeURIComponent(name)}">Add food</a><a class="btn btn-secondary" href="#/add/water/${encodeURIComponent(name)}">Add water</a><a class="btn btn-secondary" href="#/add/cash/${encodeURIComponent(name)}">Add cash</a></div>
  ${targetBlock({ kit: name }, name)}
  ${kitSettingsBlock(name)}`;
}

const hoursTxt = (h) => (h >= 48 ? `${Math.floor(h / 24)} days${h % 24 >= 1 ? ` ${Math.floor(h % 24)} h` : ''}` : `${Math.floor(h)} h`);
/** Hours the food and water packed in a kit would last the household. */
function kitSupply(name) {
  const items = packedItems().filter((i) => kitOf(i) === name);
  const food = items.filter((i) => i.type === 'food' && !isExpired(i)), water = items.filter((i) => i.type === 'water');
  const s = db.settings, kcal = kcalOf(food), litres = litresOf(water), people = kitPeople(name);
  const foodH = kcal / (people * s.kcalPerPerson) * 24, waterH = litres / (people * s.litresPerDay) * 24;
  return { kcal, litres, foodH, waterH, people, hours: Math.min(foodH, waterH), target: kitHours(name), any: food.length + water.length > 0 };
}
function kitSupplyCard(name) {
  const k = kitSupply(name);
  if (!k.any && !kitPortable(name)) return '';
  const s = db.settings, pct = (h) => Math.max(2, Math.min(100, Math.round(h / k.target * 100)));
  const line = (label, amount, h, colour) => `<div class="stack" style="gap:6px"><div class="between small"><span>${label} · ${amount}</span><strong>${hoursTxt(h)}</strong></div><div class="bar"><div style="width:${pct(h)}%;background:${colour}"></div></div></div>`;
  return `<div class="card">
    <div class="between"><span class="eyebrow">Supply in this kit</span><span class="tiny muted">Target ${hoursTxt(k.target)}</span></div>
    <div class="row" style="align-items:baseline;gap:8px"><span class="big" style="font-size:40px;color:var(--sand)">${hoursTxt(k.hours)}</span><span class="small muted">for ${k.people} ${k.people === 1 ? 'person' : 'people'}, limited by ${k.foodH <= k.waterH ? 'food' : 'water'}</span></div>
    ${line('Food', `${fmtNum(k.kcal)} kcal`, k.foodH, 'var(--sand)')}
    ${line('Water', `${fmtNum(k.litres)} L`, k.waterH, 'var(--blue)')}
    <div class="tiny muted">${s.kcalPerPerson.toLocaleString('en-GB')} kcal and ${s.litresPerDay} L per person per day. Expired food isn't counted.${kitPortable(name) ? ' This kit goes with you, so it isn\'t counted in days at home.' : ''}</div>
  </div>`;
}

const STATE_ORDER = { missing: 0, short: 1, ok: 2, skip: 3 };
/** "Should contain" list for a kit or first aid kit, with what's missing. */
function targetBlock(scope, label) {
  const gaps = gapsFor(scope).sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state]);
  const fa = !!scope.inside;
  const opts = Object.entries(TEMPLATES).filter(([k]) => fa === (k === 'firstaid' || k === 'personal'));
  const pick = suggestTemplate(label, fa) || opts[0][0];
  const attr = fa ? `data-inside="${esc(scope.inside)}"` : `data-kit="${esc(scope.kit)}"`;
  const active = gaps.filter((g) => g.state !== 'skip'), missing = active.filter((g) => g.state !== 'ok').length;
  const chip = (g) => g.state === 'ok' ? '<span class="chip ok">Have</span>' : g.state === 'short' ? `<span class="chip soon">${fmtNum(g.short)} short</span>` : g.state === 'skip' ? '<span class="chip none">Not needed</span>' : '<span class="chip urgent">Missing</span>';
  const row = (g) => `<div class="check-wrap"><div class="list-row"><span class="main"><span class="title">${esc(g.t.name)}${g.want > 1 ? ` × ${fmtNum(g.want)}` : ''}</span><span class="sub">${esc(g.state === 'skip' ? 'Marked as not needed' : g.items.length ? `Have ${fmtNum(g.have)}: ${g.items.map((i) => i.name).join(', ')}` : 'Nothing logged matches')}</span></span>${chip(g)}</div>
    <button class="icon-btn edit-btn" data-action="target-skip" data-id="${esc(g.t.id)}" aria-label="${g.state === 'skip' ? 'Needed after all' : 'Not needed'}: ${esc(g.t.name)}" title="${g.state === 'skip' ? 'Needed after all' : 'Not needed'}">${g.state === 'skip' ? ICON.undo : ICON.skip}</button>
    <button class="icon-btn edit-btn" data-action="target-del" data-id="${esc(g.t.id)}" aria-label="Remove ${esc(g.t.name)} from the list">${ICON.x}</button></div>`;
  return `<div class="stack"><div class="between"><h2>Should contain</h2><span class="tiny muted">${gaps.length ? (missing ? `${missing} of ${active.length} missing` : 'Nothing missing') : 'No list yet'}</span></div>
    ${gaps.length ? `<div class="tiny muted">Ticked off from what's logged in this kit, by name. Tap ${ICON.skip.replace('<svg', '<svg style="width:14px;height:14px;vertical-align:-2px"')} if a line doesn't apply. Missing lines go on the shopping list.</div>${gaps.map(row).join('')}` : `<div class="tiny muted">Load a suggested list from the household plan, or add your own lines. The app then shows what's missing and adds it to the shopping list.</div>`}
    <div class="row" style="gap:8px;align-items:flex-end"><div class="field" style="flex:1"><label for="t-tpl">Suggested list</label><select id="t-tpl">${opts.map(([k, v]) => `<option value="${k}" ${k === pick ? 'selected' : ''}>${esc(v.name)} (${v.lines.length})</option>`).join('')}</select></div>
      <button class="btn btn-secondary" data-action="target-load" ${attr}>${gaps.length ? 'Update list' : 'Load'}</button></div>
    <details class="card" style="padding:12px"><summary class="small" style="font-weight:600;cursor:pointer">Add your own line</summary>
      <div class="stack" style="gap:10px;margin-top:10px">
        <div class="grid2"><div class="field"><label for="t-name">Item</label><input id="t-name" type="text" placeholder="e.g. Tow rope"></div><div class="field"><label for="t-qty">How many</label><input id="t-qty" type="number" inputmode="numeric" min="1" step="1" value="1"></div></div>
        <div class="field"><label for="t-match">Match words (optional)</label><input id="t-match" type="text" placeholder="e.g. tow rope, tow strap"><span class="tiny muted">Comma-separated. Leave blank to match the item's name. Start a word with - to rule it out, e.g. "blanket, -space".</span></div>
        <button class="btn btn-primary" data-action="target-add" ${attr}>Add line</button></div></details>
  </div>`;
}

function kitSettingsBlock(name) {
  const k = kitInfo(name) || {}, portable = kitPortable(name), months = String(num(k.intervalMonths) || '');
  return `<div class="card"><h2>Kit settings</h2>
    <div class="grid2"><div class="field"><label for="k-portable">Goes with you</label><select id="k-portable" data-kitset="portable" data-kit="${esc(name)}">
        <option value="yes" ${portable ? 'selected' : ''}>Yes (grab bag, car)</option><option value="no" ${portable ? '' : 'selected'}>No (stays at home)</option></select></div>
      <div class="field"><label for="k-hours">Supply target</label><select id="k-hours" data-kitset="targetHours" data-kit="${esc(name)}">
        ${[12, 24, 48, 72, 168].map((h) => `<option value="${h}" ${kitHours(name) === h ? 'selected' : ''}>${hoursTxt(h)}</option>`).join('')}</select></div></div>
    <div class="field"><label for="k-people">Food and water for</label><select id="k-people" data-kitset="people" data-kit="${esc(name)}">
      ${Array.from({ length: Math.max(db.settings.household, kitPeople(name)) }, (_, i) => i + 1).map((n) => `<option value="${n}" ${kitPeople(name) === n ? 'selected' : ''}>${n} ${n === 1 ? 'person' : 'people'}</option>`).join('')}</select></div>
    <div class="tiny muted" style="margin-top:-6px">Food and water in a kit that goes with you show here as hours of supply, not as days at home. A grab bag is for 1 person unless you change it.</div>
    <div class="field"><label for="k-size">Children's clothes and nappy sizes</label><select id="k-size" data-kitset="intervalMonths" data-kit="${esc(name)}">
      ${[['', 'No size check'], ['3', 'Check every 3 months'], ['6', 'Check every 6 months']].map(([v, l]) => `<option value="${v}" ${months === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${months ? `<div class="between" style="align-items:center"><span class="small">Next size check ${k.date ? esc(fmtDate(k.date)) : ''}</span><button class="btn btn-secondary" data-action="size-checked" data-kit="${esc(name)}">Sizes checked</button></div>` : ''}
    <div class="row" style="gap:8px;align-items:flex-end"><div class="field" style="flex:1"><label for="k-rename">Rename or merge kit</label><input id="k-rename" type="text" value="${esc(name)}" list="dl-kits"></div>
      <button class="btn btn-secondary" data-action="kit-rename" data-kit="${esc(name)}">Rename</button></div>${datalist('dl-kits', kitNames().filter((n) => n !== name))}
    <div class="tiny muted" style="margin-top:-6px">Choose another kit's name to merge this kit into it.</div>
  </div>`;
}

function viewFirstAid() {
  const kits = firstAidKits(), loose = looseAid();
  const dated = byType('aid').filter((i) => i.date).sort(byExpiry);
  return `<a class="link-btn" href="#/kit" style="align-self:flex-start">${ICON.back} Kit</a>
  ${header('First aid kits', esc(aidSummary(byType('aid'))), `<a class="icon-btn" href="#/add/firstaid" aria-label="Add first aid kit">${ICON.plus}</a>`)}
  <div class="stack">${kits.length ? kits.map((k) => `<a class="list-row" href="#/firstaid/${esc(encodeURIComponent(k.id))}"><span class="main"><span class="title">${esc(firstAidLabel(k))}</span><span class="sub">${esc(aidSummary(aidIn(k.id)))}</span></span>${ICON.chev}</a>`).join('')
    : '<div class="empty">No first aid kits yet. Add one and choose the grab bag or car kit it lives in. It shows there as a single line, and its contents are listed here.</div><a class="btn btn-secondary" href="#/add/firstaid">Add first aid kit</a>'}</div>
  ${loose.length ? `<div class="stack"><h2>Not in a first aid kit (${loose.length})</h2><div class="tiny muted">Tap an item to choose the first aid kit it belongs in.</div>${loose.sort(byExpiry).map(itemRow).join('')}</div>` : ''}
  ${dated.length ? `<div class="stack"><h2>Expires first</h2>${dated.slice(0, 5).map(itemRow).join('')}</div>` : ''}`;
}

function viewFirstAidKit(id) {
  const k = firstAidKits().find((i) => i.id === id);
  if (!k) return viewFirstAid();
  const items = aidIn(id).sort(byExpiry);
  const add = `#/add/aid/${esc(encodeURIComponent(id))}`;
  return `<a class="link-btn" href="#/firstaid" style="align-self:flex-start">${ICON.back} First aid kits</a>
  ${header(esc(k.name), esc([k.kit, k.location].filter(Boolean).join(' · ')), `<a class="icon-btn" href="#/edit/${esc(encodeURIComponent(id))}" aria-label="Edit ${esc(k.name)}">${ICON.edit}</a><a class="icon-btn" href="${add}" aria-label="Add contents">${ICON.plus}</a>`)}
  <div class="small muted">${esc(aidSummary(items))}${k.lastChecked ? ` · last checked ${esc(fmtDate(k.lastChecked))}` : ''}</div>
  <div class="stack"><div class="between"><h2>Contents</h2><span class="tiny muted">Earliest expiry first</span></div>
  ${items.length ? items.map((i) => `<a class="list-row" href="#/edit/${esc(encodeURIComponent(i.id))}"><span class="main"><span class="title">${esc(i.name)}</span><span class="sub">${esc([`${i.qty ?? 1}${i.size ? ' × ' + i.size : ''}`, i.notes].filter(Boolean).join(' · '))}</span></span>${dateChip(i)}</a>`).join('') : '<div class="empty">Nothing listed yet.</div>'}</div>
  <a class="btn btn-primary btn-block" href="${add}">Add contents</a>
  ${targetBlock({ inside: id }, firstAidLabel(k))}`;
}

function viewCash() {
  const s = db.settings, cash = byType('cash'), total = cashTotal(cash);
  const group = (key) => {
    const g = {};
    cash.forEach((i) => { const k = (key === 'kit' ? i.kit : i.location) || (key === 'kit' ? 'Not in a kit' : 'No location'); g[k] = (g[k] || 0) + cashValue(i); });
    return Object.entries(g).sort((a, b) => b[1] - a[1]);
  };
  const table = (title, rows) => rows.length ? `<div class="stack"><h2>${title}</h2>${rows.map(([k, v]) => `<div class="list-row"><span class="main"><span class="title">${esc(k)}</span></span><strong>${fmtGBP(v)}</strong></div>`).join('')}</div>` : '';
  const pct = s.cashTarget ? Math.max(2, Math.min(100, Math.round(total / s.cashTarget * 100))) : 0;
  return `<a class="link-btn" href="#/kit" style="align-self:flex-start">${ICON.back} Kit</a>
  ${header('Cash', `${cash.length} entr${cash.length === 1 ? 'y' : 'ies'}`, addBtn('cash'))}
  <div class="card">
    <span class="eyebrow">Cash stored</span>
    <div class="row" style="align-items:baseline;gap:8px"><span class="big" style="font-size:52px;color:var(--green)">${fmtGBP(total)}</span></div>
    ${s.cashTarget ? `<div class="bar"><div style="width:${pct}%;background:var(--green)"></div></div>
    <div class="between small"><span class="muted">Target ${fmtGBP(s.cashTarget)}</span><strong style="color:${total >= s.cashTarget ? 'var(--green)' : 'var(--amber)'}">${total >= s.cashTarget ? 'Target met' : `${fmtGBP(s.cashTarget - total)} short`}</strong></div>` : '<div class="tiny muted">Set a cash target in Settings if you want one.</div>'}
  </div>
  ${table('By kit', group('kit'))}
  ${table('By location', group('location'))}
  <div class="stack"><h2>All cash (${cash.length})</h2>${cash.length ? '<div class="tiny muted">Counted every 3 months. Tap the tick once you have counted it.</div>' + [...cash].sort((a, b) => cashValue(b) - cashValue(a)).map((i) => `<div class="check-wrap">${itemRow(i)}<button class="icon-btn edit-btn" data-action="cash-counted" data-id="${esc(i.id)}" aria-label="Mark ${esc(i.name)} as counted today">${ICON.tick}</button></div>`).join('') : `<a class="btn btn-secondary" href="#/add/cash">Add cash</a>`}</div>`;
}

/* ---------- shopping list ---------- */

/** Everything to buy or replace: kit gaps, meal-plan shortfalls, water, batteries and expired stock. */
function shoppingList() {
  const s = db.settings, sections = [];
  allScopes().forEach((sc) => {
    const lines = gapsFor(sc).filter((g) => g.state === 'missing' || g.state === 'short')
      .map((g) => ({ key: 'gap:' + g.t.id, text: g.t.name + (g.short > 1 || g.state === 'short' ? ` × ${fmtNum(g.short)}` : ''), sub: g.state === 'short' ? `Have ${fmtNum(g.have)} of ${fmtNum(g.want)}` : '' }));
    if (lines.length) sections.push({ title: sc.label, href: sc.href, lines });
  });
  const sup = supply(), need = needsFor(s.targetDays, mealScale());
  const food = Object.keys(INGREDIENTS).map((k) => ({ k, short: Math.max(0, (need[k] || 0) - (sup.stock[k] || 0)) })).filter((r) => r.short > 1e-9)
    .map((r) => ({ key: 'food:' + r.k, text: `${ingName(r.k)} · ${fmtAmount(r.short, INGREDIENTS[r.k].unit)}`, sub: '' }));
  if (food.length) sections.push({ title: `Food for ${s.targetDays} days (meal plan)`, href: '#/food', lines: food });
  const waterShort = s.targetDays * s.household * s.litresPerDay - sup.litres;
  const extra = [];
  if (waterShort > 0) extra.push({ key: 'water', text: `Water · ${fmtNum(Math.ceil(waterShort))} L`, sub: `For ${s.targetDays} days at home` });
  batteryStock().filter((b) => b.short > 0).forEach((b) => extra.push({ key: 'bat:' + b.type, text: `${b.type} batteries × ${b.short}`, sub: `One spare set for ${b.devices.length} device${b.devices.length === 1 ? '' : 's'}` }));
  if (extra.length) sections.push({ title: 'Water and batteries', href: '#/batteries', lines: extra });
  const expired = db.items.filter(isExpired).map((i) => ({ key: 'exp:' + i.id, text: i.name, sub: `Expired ${fmtDate(i.date, true)} · ${i.type === 'aid' ? aidParentLabel(i) : i.kit || i.location || 'Home'}` }));
  if (expired.length) sections.push({ title: 'Replace (expired)', href: '#/calendar', lines: expired });
  const count = sections.reduce((a, x) => a + x.lines.filter((l) => !db.shopDone[l.key]).length, 0);
  return { sections, count };
}

function viewShopping() {
  const { sections, count } = shoppingList();
  const done = sections.reduce((a, x) => a + x.lines.filter((l) => db.shopDone[l.key]).length, 0);
  return `<a class="link-btn" href="#/home" style="align-self:flex-start">${ICON.back} Home</a>
  ${header('Shopping list', count ? `${count} to buy${done ? ` · ${done} ticked` : ''}` : 'Nothing to buy', count ? `<button class="icon-btn" data-action="shop-share" aria-label="Share the list">${ICON.share}</button>` : '')}
  <div class="tiny muted">Built from what's missing in each kit's list, the meal plan for your ${db.settings.targetDays}-day target, water, spare batteries and anything expired. Tick things as you buy them; log them in the app to clear them for good.</div>
  ${sections.length ? sections.map((x) => `<div class="stack"><div class="between"><h2>${esc(x.title)}</h2><a class="link-btn" href="${x.href}">Open</a></div>
    ${x.lines.map((l) => `<button class="list-row check-row" data-action="shop-tick" data-key="${esc(l.key)}" aria-pressed="${!!db.shopDone[l.key]}"><span class="box">${db.shopDone[l.key] ? ICON.tick : ''}</span><span class="main"><span class="title" ${db.shopDone[l.key] ? 'style="text-decoration:line-through;opacity:.6"' : ''}>${esc(l.text)}</span>${l.sub ? `<span class="sub">${esc(l.sub)}</span>` : ''}</span></button>`).join('')}</div>`).join('')
    : '<div class="empty">Nothing to buy. Load a suggested list in a kit to see what it should contain.</div>'}
  ${done ? '<button class="btn btn-secondary btn-block" data-action="shop-clear">Clear ticks</button>' : ''}`;
}

function shoppingText() {
  const { sections } = shoppingList();
  const out = [`Shopping list, ${fmtDate(todayISO(), true)}`];
  sections.forEach((x) => { const l = x.lines.filter((y) => !db.shopDone[y.key]); if (l.length) out.push('', x.title, ...l.map((y) => `- ${y.text}`)); });
  return out.join('\n');
}

/* ---------- batteries and charging ---------- */

/** Per battery type: the devices that take it, cells for one full set, and spare cells held. */
function batteryStock() {
  const types = {};
  byType('kit').forEach((i) => {
    const b = batteryOf(i);
    if (b && b.battery !== 'Rechargeable') { const t = (types[b.battery] ||= { type: b.battery, devices: [], need: 0, have: 0 }); t.devices.push(i); t.need += b.count * (num(i.qty) || 1); }
    const sp = spareBattery(i);
    if (sp && sp !== 'Rechargeable') { const t = (types[sp] ||= { type: sp, devices: [], need: 0, have: 0 }); t.have += num(i.qty) || 1; }
  });
  return Object.values(types).map((t) => ({ ...t, short: Math.max(0, t.need - t.have) })).sort((a, b) => b.short - a.short || a.type.localeCompare(b.type));
}

function viewBatteries() {
  const t = todayISO(), stock = batteryStock();
  const devices = byType('kit').filter((i) => batteryOf(i)).sort((a, b) => a.name.localeCompare(b.name));
  const guessed = devices.filter((i) => batteryOf(i).guessed);
  const charge = byType('kit').filter(chargeable).sort((a, b) => (a.chargeDate || '0').localeCompare(b.chargeDate || '0'));
  const chargeChip = (i) => !i.chargeDate ? '<span class="chip none">No reminder</span>' : `<span class="chip ${tone(i.chargeDate)}">${i.chargeDate < t ? 'Overdue' : 'Charge'} ${esc(fmtDate(i.chargeDate))}</span>`;
  return `<a class="link-btn" href="#/kit" style="align-self:flex-start">${ICON.back} Kit</a>
  ${header('Batteries &amp; charging', `${devices.length} device${devices.length === 1 ? '' : 's'}`, `<a class="icon-btn" href="#/add/kit" aria-label="Add item">${ICON.plus}</a>`)}
  <div class="stack"><h2>Spare batteries</h2>
    <div class="tiny muted">Aim for one full spare set for every device. Log spares as kit items marked "Spare battery stock".</div>
    ${stock.length ? stock.map((b) => `<div class="list-row"><span class="main"><span class="title">${esc(b.type)}</span><span class="sub">Need ${b.need} for ${b.devices.length} device${b.devices.length === 1 ? '' : 's'} · have ${b.have} spare</span></span>${b.short ? `<span class="chip ${b.have ? 'soon' : 'urgent'}">${b.short} short</span>` : '<span class="chip ok">Enough</span>'}</div>`).join('') : '<div class="empty">No battery devices yet.</div>'}</div>
  <div class="stack"><h2>To charge (${charge.length})</h2>
    <div class="tiny muted">Rechargeable kit loses charge in a cold car. Tap the tick after charging to set the next reminder.</div>
    ${charge.length ? charge.map((i) => `<div class="check-wrap"><a class="list-row" href="#/edit/${esc(i.id)}"><span class="main"><span class="title">${esc(i.name)}</span><span class="sub">${esc([i.kit, num(i.chargeMonths) ? `every ${num(i.chargeMonths)} month${num(i.chargeMonths) === 1 ? '' : 's'}` : 'tick to start a 3-monthly reminder'].filter(Boolean).join(' · '))}</span></span>${chargeChip(i)}</a><button class="icon-btn edit-btn" data-action="charged" data-id="${esc(i.id)}" aria-label="Mark ${esc(i.name)} as charged today">${ICON.tick}</button></div>`).join('') : '<div class="empty">No rechargeable kit yet. Set the battery to "Rechargeable" on an item.</div>'}</div>
  <div class="stack"><h2>Devices (${devices.length})</h2>
    ${guessed.length ? `<div class="alert warn">${ICON.info}<div class="stack" style="gap:6px"><span class="head">${guessed.length} read from the item details</span><span class="tiny">Battery types marked "guessed" were read from the details or notes. Check them, then save them to the items.</span><button class="btn btn-secondary" data-action="save-guesses">Save guessed types</button></div></div>` : ''}
    ${devices.length ? devices.map((i) => { const b = batteryOf(i); return `<a class="list-row" href="#/edit/${esc(i.id)}"><span class="main"><span class="title">${esc(i.name)}</span><span class="sub">${esc([b.battery === 'Rechargeable' ? 'Rechargeable' : `${b.count} × ${b.battery}`, i.kit].filter(Boolean).join(' · '))}${b.guessed ? ' · guessed' : ''}</span></span>${ICON.chev}</a>`; }).join('') : '<div class="empty">Set a battery type on torches, radios and other devices.</div>'}</div>`;
}

function viewCalendar() {
  const t = todayISO();
  if (!ui.calMonth) ui.calMonth = t.slice(0, 7);
  if (!ui.calSel) ui.calSel = t;
  const [y, m] = ui.calMonth.split('-').map(Number);
  const all = events().filter((e) => ui.calFilter === 'all' || e.type === ui.calFilter);
  const byDay = {};
  all.forEach((e) => (byDay[e.date] ||= []).push(e));
  const first = new Date(y, m - 1, 1);
  const lead = (first.getDay() + 6) % 7; // Monday first
  const days = new Date(y, m, 0).getDate();
  let cells = '';
  for (let i = 0; i < lead; i++) cells += '<span></span>';
  for (let d = 1; d <= days; d++) {
    const iso = `${y}-${pad(m)}-${pad(d)}`;
    const ev = byDay[iso] || [];
    const types = [...new Set(ev.map((e) => e.type))];
    cells += `<button class="cal-day${iso < t ? ' past' : ''}${iso === t ? ' today' : ''}" data-action="cal-day" data-date="${iso}" aria-pressed="${iso === ui.calSel}" aria-label="${d} ${MONTH[m - 1]}${ev.length ? `, ${ev.length} due` : ''}">
      <span>${d}</span><span class="marks">${types.map((tp) => `<span class="mark ${tp}"></span>`).join('')}</span></button>`;
  }
  const sel = byDay[ui.calSel] || [];
  const upcoming = all.filter((e) => e.date > t).slice(0, 6);
  const f = (id, label, mark) => `<button class="pill" data-action="cal-filter" data-filter="${id}" aria-pressed="${ui.calFilter === id}">${mark ? `<span class="mark ${mark}"></span>` : ''}${label}</button>`;
  return `<div class="row" style="justify-content:space-between"><h1>${MONTH[m - 1]} ${y}</h1>
    <div class="row" style="gap:4px"><button class="icon-btn" style="color:var(--text)" data-action="cal-move" data-step="-1" aria-label="Previous month">${ICON.back}</button><button class="icon-btn" style="color:var(--text)" data-action="cal-move" data-step="1" aria-label="Next month">${ICON.chev}</button></div></div>
  <div class="pills">${f('all', 'All')}${f('expiry', 'Expiry', 'expiry')}${f('service', 'Water', 'service')}${f('check', 'Kit check', 'check')}${f('charge', 'Charge', 'charge')}${f('size', 'Sizes', 'size')}</div>
  <div class="card" style="padding:10px 8px;gap:0">
    <div class="cal-grid cal-head"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div>
    <div class="cal-grid">${cells}</div>
  </div>
  <div class="stack"><h2>${esc(fmtDate(ui.calSel))}${ui.calSel === t ? ' · today' : ''}</h2>
    ${sel.length ? sel.map(eventRow).join('') : '<div class="empty">Nothing due this day.</div>'}</div>
  <div class="stack"><h2>Coming up</h2>${upcoming.length ? upcoming.map(eventRow).join('') : '<div class="empty">Nothing scheduled.</div>'}</div>`;
}

/* ---------- add / edit ---------- */

function blankDraft(type = 'food', kit = '') {
  return { id: null, type, name: '', qty: '1', size: '', kcalPerUnit: '', category: '', litresEach: '', valueEach: '', ingredient: '', ingredientAmount: '', kit, intervalMonths: '', date: '', location: '', barcode: '', notes: '', lastChecked: '', inside: '', firstAid: '', battery: '', batteryCount: '', spare: '', chargeMonths: '', chargeDate: '' };
}

/** Battery type, spare stock and charging reminder for equipment. */
function batteryFields() {
  const d = ui.draft, rech = d.battery === 'Rechargeable', spare = d.spare === 'yes';
  const g = !d.battery && guessBattery(spare ? `${d.name} ${d.size}` : `${d.size} ${d.notes}`);
  const guessTxt = g ? ` (looks like ${g.battery === 'Rechargeable' ? 'rechargeable' : spare ? g.battery : `${g.count} × ${g.battery}`})` : '';
  return `<div class="grid2"><div class="field"><label for="f-battery">${spare ? 'Battery type' : 'Takes batteries'}</label><select id="f-battery" data-field="battery"><option value="">None set${esc(guessTxt)}</option>${BATTERIES.map((b) => `<option value="${b}" ${d.battery === b ? 'selected' : ''}>${b}</option>`).join('')}</select></div>
    <div class="field"><label for="f-spare">Spare battery stock</label><select id="f-spare" data-field="spare"><option value="">No</option><option value="yes" ${spare ? 'selected' : ''}>Yes, these are spares</option></select></div></div>
  ${spare ? '<div class="tiny muted" style="margin-top:-6px">Set the quantity to the number of cells.</div>' : ''}
  ${d.battery && !rech && !spare ? field('batteryCount', 'Batteries per device', 'inputmode="numeric" min="1" step="1" placeholder="1"', 'number') : ''}
  ${rech && !spare ? `<div class="grid2"><div class="field"><label for="f-chargeMonths">Charge</label><select id="f-chargeMonths" data-field="chargeMonths">
      ${[['', 'No reminder'], ['1', 'Monthly'], ['3', 'Every 3 months'], ['6', 'Every 6 months']].map(([v, l]) => `<option value="${v}" ${String(d.chargeMonths ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    ${field('chargeDate', 'Next charge', '', 'date')}</div>` : ''}`;
}

function field(key, label, attrs = '', type = 'text') {
  const v = ui.draft[key] ?? '';
  const filled = ui.filled.has(key) ? ' filled' : '';
  return `<div class="field"><label for="f-${key}">${label}</label><input id="f-${key}" class="${filled.trim()}" type="${type}" data-field="${key}" value="${esc(v)}" ${attrs}></div>`;
}
const datalist = (id, opts) => `<datalist id="${id}">${opts.map((o) => `<option value="${esc(o)}"></option>`).join('')}</datalist>`;

function ingredientFields() {
  const d = ui.draft, auto = matchIngredient(d.name);
  const key = d.ingredient === 'none' ? '' : INGREDIENTS[d.ingredient] ? d.ingredient : auto, ing = INGREDIENTS[key];
  const opts = Object.entries(INGREDIENTS).sort((a, b) => a[1].name.localeCompare(b[1].name));
  const unitWord = ing ? { g: 'grams', ml: 'ml', tin: 'tins', each: 'number', pouch: 'pouches' }[ing.unit] : '';
  return `<div class="grid2"><div class="field"><label for="f-ingredient">Meal-plan ingredient</label><select id="f-ingredient" data-field="ingredient">
      <option value="">Automatic${auto ? `: ${esc(INGREDIENTS[auto].name)}` : ' (no match)'}</option><option value="none" ${d.ingredient === 'none' ? 'selected' : ''}>Not in the meal plan</option>${opts.map(([k, v]) => `<option value="${k}" ${d.ingredient === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
    ${ing ? field('ingredientAmount', `Each item holds (${unitWord})`, `inputmode="decimal" min="0" step="any" placeholder="${esc(String(amountFromSize(ing.pack, ing.unit) ?? 1))}"`, 'number') : '<span></span>'}</div>
  ${ing ? `<div class="tiny muted" style="margin-top:-6px">e.g. ${esc(ing.pack)} = ${esc(fmtAmount(amountFromSize(ing.pack, ing.unit) ?? 1, ing.unit))}. Leave blank to read it from the pack size.</div>` : ''}`;
}

function viewForm() {
  const d = ui.draft, L = ui.lookup, editing = !!d.id;
  const typeSeg = `<div class="seg" style="grid-template-columns:repeat(4,minmax(0,1fr))">
    ${[['food', 'Food'], ['water', 'Water'], ['kit', 'Kit'], ['cash', 'Cash']].map(([t, l]) => `<button aria-pressed="${d.type === t}" data-action="set-type" data-type="${t}">${l}</button>`).join('')}</div>`;
  const locations = [...usedLocations().values()].map(mostUsed).sort();

  const lookupBlock = d.type !== 'food' ? '' : `
    <button class="scan-btn" data-action="scan" ${scannerAvailable() ? '' : 'disabled'}>${ICON.scan}
      <span class="stack" style="gap:2px"><strong style="font-size:15px">${L.status === 'idle' ? 'Scan barcode' : 'Scan again'}</strong>
      <span class="tiny muted">${scannerAvailable() ? 'Looks up Open Food Facts · fills name, size and calories' : 'Camera scanning is not available here · type the number below'}</span></span></button>
    <div class="row" style="align-items:flex-end;gap:8px">
      <div class="field" style="flex:1"><label for="f-barcode">Barcode number</label><input id="f-barcode" type="text" inputmode="numeric" autocomplete="off" data-field="barcode" value="${esc(d.barcode)}" placeholder="e.g. 13 digits under the bars"></div>
      <button class="btn btn-secondary" data-action="lookup" ${L.status === 'loading' ? 'disabled' : ''}>${L.status === 'loading' ? 'Looking…' : 'Look up'}</button>
    </div>
    ${L.status === 'found' ? `<div class="alert good">${ICON.ok}<div class="stack" style="gap:3px"><span class="head">Found on Open Food Facts${L.source === 'cache' ? ' (saved copy)' : ''}</span><span class="tiny">${esc(L.summary)}</span><span class="tiny muted">Check the details, then add the expiry date from the pack. Data from <a href="https://world.openfoodfacts.org/" target="_blank" rel="noopener">Open Food Facts</a>, ODbL.</span></div></div>` : ''}
    ${L.status === 'missing' ? `<div class="alert warn">${ICON.info}<div class="stack" style="gap:3px"><span class="head">${esc(L.head)}</span><span class="tiny">${esc(L.msg)}</span></div></div>` : ''}`;

  const food = d.type === 'food', water = d.type === 'water', kit = d.type === 'kit', cash = d.type === 'cash', aid = d.type === 'aid';
  const aidKits = firstAidKits().filter((k) => k.id !== d.id);
  const isAidKit = kit && (isFirstAidKit(d) || (editing && aidIn(d.id).length > 0));
  const insideField = (none) => `<div class="field"><label for="f-inside">Inside first aid kit</label><select id="f-inside" data-field="inside"><option value="">${none}</option>${aidKits.map((k) => `<option value="${esc(k.id)}" ${d.inside === k.id ? 'selected' : ''}>${esc(firstAidLabel(k))}</option>`).join('')}</select></div>`;
  return `<div class="row" style="justify-content:space-between">
    <a class="link-btn" href="${esc(ui.returnTo || '#/home')}">Cancel</a><h2>${editing ? 'Edit' : 'Add'} ${aid ? 'contents' : !editing && d.firstAid === 'yes' ? 'first aid kit' : 'item'}</h2><span style="width:56px"></span></div>
  ${editing || aid || d.firstAid === 'yes' ? '' : typeSeg}
  ${editing && isAidKit ? `<a class="list-row" href="#/firstaid/${esc(encodeURIComponent(d.id))}"><span class="main"><span class="title">Contents</span><span class="sub">${esc(aidSummary(aidIn(d.id)))}</span></span>${ICON.chev}</a>` : ''}
  ${lookupBlock}
  ${field('name', 'Name', `required placeholder="${food ? 'e.g. Chopped tomatoes' : water ? 'e.g. Jerrycan' : cash ? 'e.g. £20 notes' : aid ? 'e.g. Sterile dressing' : 'e.g. Head torch'}"`)}
  <div class="grid2">
    ${field('qty', 'Quantity', 'inputmode="decimal" min="0" step="any"', 'number')}
    ${cash ? field('valueEach', 'Value each (£)', 'inputmode="decimal" min="0" step="any" placeholder="20"', 'number') : water ? field('litresEach', 'Litres each', 'inputmode="decimal" min="0" step="any" placeholder="20"', 'number') : field('size', food ? 'Pack size' : 'Details', `placeholder="${food ? '400 g tin' : aid ? 'Medium, 12 × 12 cm' : 'AAA batteries'}"`)}
  </div>
  ${food ? ingredientFields() : ''}
  ${food ? `<div class="grid2">${field('kcalPerUnit', 'kcal per item', 'inputmode="decimal" min="0" step="any" placeholder="350"', 'number')}${field('category', 'Category', 'list="dl-cat" placeholder="Tinned"')}</div>${datalist('dl-cat', FOOD_CATEGORIES)}` : ''}
  ${kit ? `<div class="grid2">${field('kit', 'Kit', 'list="dl-kit" placeholder="Grab bag"')}
    <div class="field"><label for="f-interval">Check / service</label><select id="f-interval" data-field="intervalMonths">
      ${[['', 'No interval'], ['1', 'Monthly'], ['3', 'Every 3 months'], ['6', 'Every 6 months'], ['12', 'Yearly']].map(([v, l]) => `<option value="${v}" ${String(d.intervalMonths ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}
    </select></div></div>${datalist('dl-kit', kitNames())}` : ''}
  ${kit ? batteryFields() : ''}
  ${kit ? `<div class="field"><label for="f-firstAid">First aid kit with its own contents list</label><select id="f-firstAid" data-field="firstAid">
      ${[['', 'Automatic, from the name'], ['yes', 'Yes'], ['no', 'No']].map(([v, l]) => `<option value="${v}" ${(d.firstAid || '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` : ''}
  ${kit && !isAidKit && aidKits.length ? `${insideField('No, keep it as kit')}<div class="tiny muted" style="margin-top:-6px">Choosing one moves this item into that first aid kit's contents, and its date becomes the expiry date.</div>` : ''}
  ${aid ? insideField('Choose…') : ''}
  ${kit || aid ? '' : `${field('kit', 'Packed in a kit (optional)', 'list="dl-kit" placeholder="e.g. Grab bag"')}${datalist('dl-kit', kitNames())}`}
  <div class="grid2">
    ${field('date', food || aid ? 'Expiry date' : water ? 'Rotate by' : cash ? 'Count date' : 'Next check', '', 'date')}
    ${aid ? '<span></span>' : field('location', 'Location', 'list="dl-loc" placeholder="Garage"')}
  </div>${cash ? '<div class="tiny muted" style="margin-top:-6px">Repeats every 3 months from this date. A past date moves on to the next one due. Leave blank to start 3 months from today.</div>' : ''}${datalist('dl-loc', locations.length ? locations : ['Kitchen cupboard', 'Garage', 'Loft', 'Hallway cupboard', 'Vehicle'])}
  ${cash && num(d.valueEach) ? `<div class="small muted">Total ${fmtGBP((num(d.qty) ?? 1) * num(d.valueEach))}</div>` : ''}
  <div class="field"><label for="f-notes">Notes</label><textarea id="f-notes" data-field="notes" placeholder="Optional">${esc(d.notes)}</textarea></div>
  <button class="btn btn-primary btn-block" data-action="save">${editing ? 'Save changes' : 'Save item'}</button>
  ${aid && !editing ? '<button class="btn btn-secondary btn-block" data-action="save-another">Save and add another</button>' : ''}
  ${editing ? '<button class="btn btn-danger btn-block" data-action="delete">Delete item</button>' : ''}`;
}

/* ---------- recipe book ---------- */

function viewRecipes() {
  const groups = ['Breakfast', 'Lunch', 'Dinner'];
  const row = (r) => `<a class="list-row" href="#/recipes/${r.id}"><span class="main"><span class="title">${esc(r.name)}</span><span class="sub">${esc([r.serves, r.time, r.kcal].join(' · '))}</span></span>${ICON.chev}</a>`;
  return `<div class="row" style="justify-content:space-between"><a class="link-btn" href="#/settings">${ICON.back} Settings</a><span></span></div>
  <h1>Recipe Book</h1>
  <p class="small muted" style="margin:0">Shelf-stable, no-oven meals for the family of four. One-pot or no-cook.</p>
  ${groups.map((g) => `<div class="stack"><h2>${g}${g === 'Lunch' ? ' (no cooking)' : g === 'Dinner' ? ' (one pot, no oven)' : ''}</h2>${RECIPES.filter((r) => r.meal === g).map(row).join('')}</div>`).join('')}
  <div class="stack"><h2>7-day rotation</h2><div class="tiny muted">Days 8–14 repeat days 1–7. Fresh carrots, apples and onions are used first.</div>
    ${ROTATION.map((day, i) => `<div class="card" style="padding:12px;gap:4px"><strong style="font-size:14px">Day ${i + 1}</strong>
      ${day.map((id, m) => `<a href="#/recipes/${id}" class="small" style="color:var(--text)"><span class="muted">${['Breakfast', 'Lunch', 'Dinner'][m]}:</span> ${esc(m === 1 && ROTATION_LABEL[i] ? ROTATION_LABEL[i] : recipeById[id].name)}</a>`).join('')}</div>`).join('')}</div>
  <div class="card"><h2>Notes</h2>
    <p class="small" style="margin:0"><strong>Calories:</strong> one portion of each meal gives an adult about 1,500–1,900 kcal a day. Snacks such as biscuits, nuts, chocolate or extra oatcakes close the gap. You'll need more than usual in winter without heating.</p>
    <p class="small" style="margin:0"><strong>Nuts:</strong> peanut butter is in the oats, PB&amp;J oatcakes and Thai curry, and ground almonds are in the korma. Each has a swap noted.</p>
    <p class="small" style="margin:0"><strong>Fuel:</strong> breakfast and all the lunches need no fuel. The mackerel bowl's bulgur can be soaked in cold water.</p>
  </div>`;
}

function viewRecipe(id) {
  const r = recipeById[id];
  if (!r) return viewRecipes();
  return `<div class="row" style="justify-content:space-between"><a class="link-btn" href="#/recipes">${ICON.back} Recipe Book</a><span></span></div>
  <div class="stack" style="gap:4px"><span class="eyebrow">${esc(r.meal)}</span><h1>${esc(r.name)}</h1><div class="small muted">${esc([r.serves, r.time, r.kcal].join(' · '))}</div></div>
  <div class="alert good">${ICON.ok}<span class="small"><strong>Family of 4:</strong> ${esc(r.batchNote)}</span></div>
  <div class="card"><h2>Ingredients</h2><ul class="small" style="margin:0;padding-left:20px;display:grid;gap:4px">${r.ingredients.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
  <div class="card"><h2>Method</h2><ol class="small" style="margin:0;padding-left:20px;display:grid;gap:8px">${r.method.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>
  ${r.note ? `<p class="small muted" style="margin:0"><strong>Note:</strong> ${esc(r.note)}</p>` : ''}</div>`;
}

/* ---------- settings ---------- */

/** Kit and location names that differ only in case or spacing, with a one-tap merge. */
function tidyCard() {
  const groups = (what, used) => [...used.values()].filter((l) => new Set(l).size > 1).map((l) => ({ what, names: [...new Set(l)], to: mostUsed(l) }));
  const all = [...groups('kit', usedKits()), ...groups('location', usedLocations())];
  if (!all.length) return '';
  return `<div class="card"><h2>Tidy names</h2>
    <p class="tiny muted" style="margin:0">These names differ only in capitals or spacing. Merge each into one so items group together.</p>
    ${all.map((g) => `<div class="between" style="align-items:center;gap:8px"><span class="small"><span class="muted">${g.what === 'kit' ? 'Kit' : 'Location'}:</span> ${esc(g.names.join(' / '))}</span><button class="btn btn-secondary" data-action="tidy-merge" data-what="${g.what}" data-to="${esc(g.to)}" data-names="${esc(JSON.stringify(g.names))}">Use "${esc(g.to)}"</button></div>`).join('')}
  </div>`;
}

function viewSettings() {
  const s = db.settings, P = ui.pendingImport;
  const num = (key, label, min, max, unit) => `<div class="field"><label for="s-${key}">${label}</label><input id="s-${key}" type="number" inputmode="numeric" min="${min}" max="${max}" data-setting="${key}" value="${s[key]}"><span class="tiny muted">${unit}</span></div>`;
  return `<div class="row" style="justify-content:space-between"><a class="link-btn" href="#/home">${ICON.back} Home</a><span></span></div>
  <h1>Settings</h1>
  <div class="card"><h2>Household</h2>
    <div class="grid2">${num('household', 'People', 1, 50, 'in the household')}${num('targetDays', 'Target', 1, 730, 'days of supply')}</div>
    <div class="grid2">${num('litresPerDay', 'Water', 1, 20, 'litres per person per day')}${num('cashTarget', 'Cash target', 0, 100000, '£ in total (0 for none)')}</div>
    <p class="tiny muted" style="margin:0">Days of food come from the meal plan, which is written for 4 people and scaled to the household.</p>
  </div>

  ${tidyCard()}

  <div class="card"><h2>Meal plan</h2>
    <a class="list-row" href="#/recipes"><span class="main"><span class="title">Recipe Book</span><span class="sub">${RECIPES.length} recipes, methods and the 7-day rotation</span></span>${ICON.chev}</a>
  </div>

  <div class="card"><h2>Backup &amp; spreadsheet</h2>
    <p class="small muted" style="margin:0">Everything is stored only on this phone. Export a CSV to back it up or edit it in Excel, Numbers or Google Sheets, then import it back.${db.lastExport ? ` Last export: ${esc(fmtDate(db.lastExport, true))}.` : ' No export yet.'}</p>
    <button class="btn btn-primary btn-block" data-action="export" ${db.items.length ? '' : 'disabled'}>Export CSV (${db.items.filter((i) => !META_TYPES.has(i.type)).length} items${byType('target').length ? ' and kit lists' : ''})</button>
    <label class="btn btn-secondary btn-block" for="import-file">Import CSV…</label>
    <input id="import-file" type="file" accept=".csv,text/csv" class="sr-only">
    ${P ? `<div class="alert ${P.items.length ? 'good' : 'warn'}" style="flex-direction:column;gap:10px">
      <div class="stack" style="gap:4px"><span class="head">${P.items.length ? `${P.items.length} items ready to import` : 'Nothing could be imported'}</span>
      <span class="tiny">From ${esc(P.fileName)}${P.errors.length ? ` · ${P.errors.length} row${P.errors.length > 1 ? 's' : ''} skipped` : ''}</span>
      ${P.errors.slice(0, 5).map((e) => `<span class="tiny muted">${esc(e)}</span>`).join('')}${P.errors.length > 5 ? `<span class="tiny muted">…and ${P.errors.length - 5} more</span>` : ''}</div>
      ${P.items.length ? `<button class="btn btn-primary btn-block" data-action="import-merge">${db.items.length ? 'Merge · update matching items, add the rest' : 'Import'}</button>
      ${db.items.length ? `<button class="btn btn-danger btn-block" data-action="import-replace">Replace all ${db.items.length} current items</button>` : ''}` : ''}
      <button class="btn btn-secondary btn-block" data-action="import-cancel">Cancel</button></div>` : ''}
    <p class="tiny muted" style="margin:0">Columns: type (food, water, kit, cash or aid), name, quantity, size, kcal_per_unit, category, litres_each, kit, check_interval_months, date (YYYY-MM-DD or DD/MM/YYYY), location, barcode, last_checked, notes, value_each (£, for cash), ingredient (meal-plan ingredient), ingredient_amount (per item, in g, ml or count), inside (for aid: the first aid kit's id, or its name if only one has it), first_aid_kit (yes or no, blank to go by the name), battery (AA, AAA, C, D, 9V, CR2032, CR123A, 18650 or Rechargeable), battery_count (per device), spare (yes for spare battery stock), charge_months, charge_date, then match, status, portable and target_hours for kit lists (type target) and kit settings (type kitinfo). Leave id blank for new rows.</p>
  </div>

  <div class="card"><h2>Data</h2>
    <button class="btn btn-secondary btn-block" data-action="load-sample">Add sample data</button>
    <button class="btn btn-danger btn-block" data-action="erase" ${db.items.length ? '' : 'disabled'}>Erase all items</button>
    <p class="tiny muted" style="margin:0" id="storage-note"></p>
  </div>

  <div class="card credits"><h2>About &amp; credits</h2>
    <p><strong>Prepping Supply Tracker</strong> · version ${VERSION}. Works offline; your data never leaves this device unless you export it.</p>
    <hr>
    <p><strong>Product data from Open Food Facts</strong> — a free, open, collaborative database of food products from around the world, made available under the <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">Open Database Licence (ODbL)</a>. Individual contents are under the <a href="https://opendatacommons.org/licenses/dbcl/1-0/" target="_blank" rel="noopener">Database Contents Licence</a>; product images under <a href="https://creativecommons.org/licenses/by-sa/3.0/" target="_blank" rel="noopener">CC BY-SA</a>. <a href="https://world.openfoodfacts.org/" target="_blank" rel="noopener">openfoodfacts.org</a> · missing a product? Add it with the Open Food Facts app.</p>
    <hr>
    <p><strong>Barcode scanning by ZXing for JS</strong> — <a href="https://github.com/zxing-js/browser" target="_blank" rel="noopener">@zxing/browser</a> (<a href="vendor/LICENSE-zxing-browser.txt" target="_blank">MIT licence</a>), built on <a href="https://github.com/zxing-js/library" target="_blank" rel="noopener">@zxing/library</a> (<a href="vendor/LICENSE-zxing-library.txt" target="_blank">Apache License 2.0</a>), a port of the ZXing ("Zebra Crossing") project.</p>
  </div>`;
}

/* ================= router ================= */

const view = document.getElementById('view');
function route() {
  stopScanning(); document.getElementById('scanner').hidden = true;
  const parts = (location.hash || '#/home').slice(2).split('/').map(decodeURIComponent);
  const [r, a, b] = parts;
  let html, tab = r, hideTabs = false;
  switch (r) {
    case 'food': html = viewFood(a); break;
    case 'kit': html = a ? viewKitDetail(a) : viewKit(); if (!a) ui.checks.clear(); break;
    case 'calendar': html = viewCalendar(); break;
    case 'firstaid': html = a ? viewFirstAidKit(a) : viewFirstAid(); tab = 'kit'; break;
    case 'cash': html = viewCash(); tab = 'kit'; break;
    case 'shopping': html = viewShopping(); tab = 'home'; break;
    case 'batteries': html = viewBatteries(); tab = 'kit'; break;
    case 'add':
      if (!ui.draft || ui.draft.id || ui.draftRoute !== location.hash) {
        ui.draft = a === 'firstaid' ? { ...blankDraft('kit'), name: 'First aid kit', firstAid: 'yes' }
          : a === 'aid' ? { ...blankDraft('aid'), inside: b || '' } : blankDraft(a || 'food', b || ''); ui.lookup = { status: 'idle' }; ui.filled = new Set(); ui.draftRoute = location.hash;
      }
      html = viewForm(); hideTabs = true; tab = null; break;
    case 'edit': {
      const it = db.items.find((i) => i.id === a);
      if (!it) { location.replace('#/home'); return; }
      if (!ui.draft || ui.draft.id !== it.id) {
        ui.draft = Object.fromEntries(Object.entries(it).map(([k, v]) => [k, v ?? '']));
        ui.lookup = { status: 'idle' }; ui.filled = new Set();
      }
      html = viewForm(); hideTabs = true; tab = null; break;
    }
    case 'settings': html = viewSettings(); hideTabs = true; tab = null; break;
    case 'recipes': html = a ? viewRecipe(a) : viewRecipes(); hideTabs = true; tab = null; break;
    default: html = viewHome(); tab = 'home';
  }
  if (r !== 'add' && r !== 'edit') { ui.draft = null; ui.draftRoute = null; ui.returnTo = location.hash || '#/home'; }
  view.innerHTML = html;
  document.body.classList.toggle('no-tabs', hideTabs);
  document.querySelectorAll('#tabs a').forEach((el) => {
    if (el.dataset.tab === tab) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  });
  if (r === 'settings') storageNote();
}
let lastRoute = '';
window.addEventListener('hashchange', () => { const changed = location.hash.split('/')[1] !== lastRoute; lastRoute = location.hash.split('/')[1]; route(); if (changed) window.scrollTo(0, 0); });
const rerender = () => { const y = window.scrollY; route(); window.scrollTo(0, y); };

/* ================= actions ================= */

let toastTimer;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

async function storageNote() {
  const el = document.getElementById('storage-note'); if (!el) return;
  let persisted = false;
  try { persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : false; } catch { /* ignore */ }
  el.textContent = persisted
    ? 'This browser has agreed to keep the app\'s data. Still export a backup now and then.'
    : 'Tip: add the app to your Home Screen so the phone keeps its data, and export a backup now and then.';
}

function applyLookup(result) {
  const d = ui.draft;
  if (result.found) {
    const it = result.item;
    ui.filled = new Set();
    const set = (k, v) => { if (v !== null && v !== undefined && v !== '') { d[k] = String(v); ui.filled.add(k); } };
    set('name', it.brand && it.name && !it.name.toLowerCase().includes(it.brand.toLowerCase()) ? `${it.brand} ${it.name}` : it.name);
    set('size', it.packSize);
    set('kcalPerUnit', it.kcalPerUnit);
    set('category', it.category);
    set('ingredient', it.ingredient);
    set('ingredientAmount', it.ingredientAmount);
    const kcalTxt = it.kcalPerUnit != null ? `${it.kcalPer100} kcal per 100 g × ${it.packSize} = ${it.kcalPerUnit} kcal each` : it.kcalPer100 != null ? `${it.kcalPer100} kcal per 100 g · pack size unknown, enter kcal per item` : 'No calorie data · enter kcal per item';
    ui.lookup = { status: 'found', source: result.source, summary: `${it.name || 'Unnamed product'} · ${kcalTxt}` };
  } else {
    const msgs = {
      'not-found': ['Not on Open Food Facts yet', 'Enter the details manually. They are saved with the barcode for next time.'],
      offline: ['No signal', 'Enter the details manually. The lookup works again when you are back online.'],
      timeout: ['Lookup timed out', 'Enter the details manually, or try Look up again.'],
      invalid: ['That barcode did not read correctly', 'Check the number or scan again.'],
      error: ['Lookup failed', 'Open Food Facts did not answer. Enter the details manually or try again.']
    }[result.reason];
    ui.lookup = { status: 'missing', head: msgs[0], msg: msgs[1] };
  }
}

/** Saved items with the same barcode count as a local product database. */
function localBarcodeMatch(code) {
  const it = db.items.find((i) => i.barcode === code && i.type === 'food');
  if (!it) return null;
  return { found: true, source: 'cache', item: { name: it.name, brand: '', packSize: it.size, kcalPer100: null, kcalPerUnit: num(it.kcalPerUnit), category: it.category, ingredient: it.ingredient, ingredientAmount: it.ingredientAmount } };
}

async function doLookup(code) {
  code = String(code || '').replace(/\s/g, '');
  ui.draft.barcode = code;
  if (!isValidBarcode(code)) { applyLookup({ found: false, reason: 'invalid' }); rerender(); return; }
  ui.lookup = { status: 'loading' }; rerender();
  let result = await lookupBarcode(code);
  if (!result.found) result = localBarcodeMatch(code) || result;
  applyLookup(result); rerender();
}

async function startScan() {
  const overlay = document.getElementById('scanner');
  overlay.hidden = false;
  try {
    const code = await scanOnce(document.getElementById('scanner-video'));
    overlay.hidden = true;
    await doLookup(code);
  } catch (err) {
    overlay.hidden = true;
    if (err && err.message === 'cancelled') return;
    ui.lookup = { status: 'missing', head: 'Camera not available', msg: cameraErrorMessage(err) };
    rerender();
  }
}

function saveDraft(another = false) {
  const d = ui.draft;
  if (!String(d.name).trim()) { toast('Give the item a name'); document.getElementById('f-name')?.focus(); return; }
  if (d.type === 'aid' && !d.inside) { toast('Choose a first aid kit'); document.getElementById('f-inside')?.focus(); return; }
  const idx = db.items.findIndex((i) => i.id === d.id);
  // Equipment moved into a first aid kit becomes part of its contents.
  const isKitWithContents = isFirstAidKit(d) || (d.id && aidIn(d.id).length > 0);
  const type = d.type === 'kit' && d.inside && !isKitWithContents ? 'aid' : d.type;
  let date = d.date || '';
  if (type === 'cash') {
    if (!date) date = addMonths(todayISO(), CASH_COUNT_MONTHS);
    // Only a newly typed past date rolls on; an overdue count stays overdue until it is counted.
    else if (date < todayISO() && (idx < 0 || db.items[idx].date !== date)) date = nextCashCount(date, todayISO());
  }
  const item = {
    id: d.id || newId(), type, name: String(d.name).trim(),
    qty: num(d.qty) ?? 1, size: String(d.size || '').trim(),
    kcalPerUnit: d.type === 'food' ? num(d.kcalPerUnit) : null,
    category: d.type === 'food' ? String(d.category || '').trim() : '',
    litresEach: d.type === 'water' ? num(d.litresEach) : null,
    valueEach: d.type === 'cash' ? num(d.valueEach) : null,
    ingredient: d.type === 'food' && (INGREDIENTS[d.ingredient] || d.ingredient === 'none') ? d.ingredient : '',
    ingredientAmount: d.type === 'food' ? num(d.ingredientAmount) : null,
    kit: type === 'aid' ? '' : type === 'kit' ? (canonName(d.kit, usedKits()) || 'Other') : canonName(d.kit, usedKits()),
    intervalMonths: type === 'kit' ? num(d.intervalMonths) : null,
    date, location: type === 'aid' ? '' : canonName(d.location, usedLocations()),
    inside: type === 'aid' ? d.inside : '', firstAid: type === 'kit' ? d.firstAid || '' : '',
    barcode: String(d.barcode || '').trim(), lastChecked: d.lastChecked || '',
    notes: String(d.notes || '').trim(),
    battery: type === 'kit' && BATTERIES.includes(d.battery) ? d.battery : '',
    batteryCount: type === 'kit' && d.battery && d.battery !== 'Rechargeable' && d.spare !== 'yes' ? num(d.batteryCount) : null,
    spare: type === 'kit' && d.spare === 'yes' ? 'yes' : '',
    chargeMonths: type === 'kit' && d.battery === 'Rechargeable' && d.spare !== 'yes' ? num(d.chargeMonths) : null,
    chargeDate: type === 'kit' && d.battery === 'Rechargeable' && d.spare !== 'yes' && num(d.chargeMonths) ? d.chargeDate || addMonths(todayISO(), num(d.chargeMonths)) : '',
    match: '', status: '', portable: '', targetHours: null, people: null
  };
  if (idx >= 0) db.items[idx] = item; else db.items.push(item);
  save();
  if (another) {
    ui.draft = { ...blankDraft('aid'), inside: item.inside };
    toast(`${item.name} added`); rerender(); window.scrollTo(0, 0); document.getElementById('f-name')?.focus();
    return;
  }
  const back = ui.returnTo && !ui.returnTo.startsWith('#/add') && !ui.returnTo.startsWith('#/edit') ? ui.returnTo : '#/home';
  ui.draft = null;
  toast(idx >= 0 ? 'Changes saved' : 'Item added');
  location.hash = back;
}

/** Move a kit's items, list lines and settings to another name (merging if it exists). */
function renameKit(from, to) {
  const keep = kitInfo(to);
  db.items = db.items.filter((i) => !(i.type === 'kitinfo' && i.kit === from && keep && keep !== i));
  db.items.forEach((i) => {
    if (i.kit !== from) return;
    i.kit = to;
    if (i.type === 'kitinfo') i.name = to;
  });
}

async function exportCsv() {
  const csv = itemsToCsv(db.items);
  const name = `prep-supplies-${todayISO()}.csv`;
  const file = new File([csv], name, { type: 'text/csv' });
  db.lastExport = todayISO(); save();
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'Prep supplies backup' });
      toast('Export ready'); rerender(); return;
    }
  } catch (err) { if (err && err.name === 'AbortError') { rerender(); return; } }
  const url = URL.createObjectURL(file);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  toast('CSV downloaded'); rerender();
}

function sampleItems() {
  const t = todayISO(), d = (n) => addDays(t, n), mo = (n) => addMonths(t, n);
  const I = (o) => ({ id: newId(), ...blankItem(), ...o });
  const aidKit = I({ type: 'kit', name: 'First aid pouch', kit: 'Grab bag', intervalMonths: 6, date: mo(2) });
  return [
    I({ type: 'food', name: 'UHT milk', qty: 6, size: '1 L', kcalPerUnit: 460, category: 'Drinks', date: d(2), location: 'Kitchen cupboard' }),
    I({ type: 'food', name: 'Chopped tomatoes', qty: 8, size: '400 g tin', kcalPerUnit: 84, category: 'Tinned', date: d(11), location: 'Garage' }),
    I({ type: 'food', name: 'Baked beans', qty: 12, size: '415 g tin', kcalPerUnit: 330, category: 'Tinned', date: mo(14), location: 'Garage' }),
    I({ type: 'food', name: 'Rice', qty: 10, size: '1 kg bag', kcalPerUnit: 3600, category: 'Dry goods', date: mo(18), location: 'Garage' }),
    I({ type: 'food', name: 'Pasta', qty: 8, size: '500 g bag', kcalPerUnit: 1780, category: 'Dry goods', date: mo(16), location: 'Kitchen cupboard' }),
    I({ type: 'food', name: 'Rolled oats', qty: 3, size: '1 kg bag', kcalPerUnit: 3750, category: 'Dry goods', date: mo(10), location: 'Kitchen cupboard' }),
    I({ type: 'food', name: 'Tuna chunks', qty: 12, size: '145 g tin', kcalPerUnit: 160, category: 'Tinned', date: mo(30), location: 'Garage' }),
    I({ type: 'food', name: 'Chickpeas', qty: 10, size: '400 g tin', kcalPerUnit: 280, category: 'Tinned', date: mo(24), location: 'Garage' }),
    I({ type: 'food', name: 'Freeze-dried meals', qty: 24, size: 'pouch', kcalPerUnit: 600, category: 'Freeze-dried', date: mo(60), location: 'Loft' }),
    I({ type: 'food', name: 'Oat bars', qty: 12, size: 'bar', kcalPerUnit: 200, category: 'Snacks', date: d(38), location: 'Grab bag' }),
    I({ type: 'water', name: 'Jerrycans', qty: 4, litresEach: 20, date: d(21), location: 'Garage' }),
    I({ type: 'water', name: 'Bottled water', qty: 24, litresEach: 1.5, date: mo(8), location: 'Loft' }),
    I({ type: 'kit', name: 'Head torches', qty: 4, kit: 'Grab bag', intervalMonths: 3, date: d(-5), notes: 'Battery test' }),
    I({ type: 'kit', name: 'Power bank', kit: 'Grab bag', intervalMonths: 1, date: d(5), notes: 'Charge to full' }),
    aidKit,
    I({ type: 'aid', name: 'Sterile dressing', qty: 4, size: 'medium', inside: aidKit.id, date: mo(20) }),
    I({ type: 'aid', name: 'Antiseptic wipes', qty: 10, inside: aidKit.id, date: d(-12) }),
    I({ type: 'aid', name: 'Triangular bandage', qty: 2, inside: aidKit.id }),
    I({ type: 'kit', name: 'Foil blankets', qty: 4, kit: 'Grab bag', date: '' }),
    I({ type: 'kit', name: 'Generator run test', kit: 'Home power & light', intervalMonths: 1, date: d(8), notes: '30 minute run' }),
    I({ type: 'kit', name: 'Handheld radios', qty: 2, kit: 'Comms', intervalMonths: 1, date: d(14), notes: 'Charge and test' }),
    I({ type: 'kit', name: 'Jump starter', kit: 'Vehicle kit', intervalMonths: 3, date: mo(1) }),
    I({ type: 'cash', name: '£20 notes', qty: 10, valueEach: 20, location: 'Cash box', date: mo(6) }),
    I({ type: 'cash', name: 'Mixed notes and coins', qty: 1, valueEach: 100, kit: 'Grab bag', location: 'Hallway cupboard' }),
    I({ type: 'cash', name: '£10 notes', qty: 5, valueEach: 10, kit: 'Vehicle kit', location: 'Vehicle' })
  ];
}

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const A = el.dataset.action;
  switch (A) {
    case 'food-tab': ui.foodTab = el.dataset.tab; if (location.hash !== '#/food') location.hash = '#/food'; else rerender(); break;
    case 'set-type': ui.draft = { ...blankDraft(el.dataset.type), name: ui.draft.name, qty: ui.draft.qty, date: ui.draft.date, location: ui.draft.location, notes: ui.draft.notes, kit: ui.draft.kit }; ui.lookup = { status: 'idle' }; ui.filled = new Set(); rerender(); break;
    case 'scan': startScan(); break;
    case 'scan-cancel': stopScanning(true); document.getElementById('scanner').hidden = true; break;
    case 'lookup': doLookup(ui.draft.barcode); break;
    case 'save': saveDraft(); break;
    case 'save-another': saveDraft(true); break;
    case 'delete': {
      const id = ui.draft.id, inside = aidIn(id).length;
      if (confirm(`Delete "${ui.draft.name}"${inside ? ` and the ${inside} item${inside === 1 ? '' : 's'} listed inside it` : ''}?`)) { db.items = db.items.filter((i) => i.id !== id && !(i.type === 'aid' && i.inside === id)); save(); ui.draft = null; toast('Item deleted'); location.hash = ui.returnTo || '#/home'; }
      break;
    }
    case 'cash-counted': {
      const i = db.items.find((x) => x.id === el.dataset.id);
      if (i) { markCounted(i); save(); toast(`Counted. Next count ${fmtDate(i.date)}`); rerender(); }
      break;
    }
    case 'toggle-check': { const id = el.dataset.id; ui.checks.has(id) ? ui.checks.delete(id) : ui.checks.add(id); rerender(); break; }
    case 'complete-check': {
      const t = todayISO(); let n = 0;
      db.items.forEach((i) => { if (ui.checks.has(i.id)) { i.lastChecked = t; if (i.type === 'cash') markCounted(i); if (i.type === 'kit' && i.intervalMonths) i.date = addMonths(t, i.intervalMonths); n++; } });
      save(); ui.checks.clear(); toast(`${n} item${n === 1 ? '' : 's'} checked`); rerender(); break;
    }
    case 'target-skip': { const tg = db.items.find((x) => x.id === el.dataset.id); if (tg) { tg.status = tg.status === 'skip' ? '' : 'skip'; save(); rerender(); } break; }
    case 'target-del': { const tg = db.items.find((x) => x.id === el.dataset.id); if (tg && confirm(`Remove "${tg.name}" from this list?`)) { db.items = db.items.filter((x) => x.id !== tg.id); save(); rerender(); } break; }
    case 'target-load': {
      const tpl = TEMPLATES[document.getElementById('t-tpl')?.value]; if (!tpl) break;
      const scope = el.dataset.inside ? { inside: el.dataset.inside } : { kit: el.dataset.kit };
      const existing = new Map(targetsFor(scope).map((x) => [nameKey(x.name), x]));
      // Lines already on the list pick up the template's latest match words.
      tpl.lines.forEach(([n, , match]) => { const x = existing.get(nameKey(n)); if (x) x.match = match; });
      const add = tpl.lines.filter(([n]) => !existing.has(nameKey(n))).map(([name, qty, match]) => ({ ...blankItem(), id: newId(), type: 'target', name, qty, match, kit: scope.kit || '', inside: scope.inside || '' }));
      db.items.push(...add); save(); toast(add.length ? `${add.length} line${add.length === 1 ? '' : 's'} added` : 'List up to date'); rerender(); break;
    }
    case 'target-add': {
      const name = document.getElementById('t-name')?.value.trim(); if (!name) { toast('Name the item'); break; }
      const qty = Math.max(1, Math.round(num(document.getElementById('t-qty')?.value) || 1));
      db.items.push({ ...blankItem(), id: newId(), type: 'target', name, qty, match: document.getElementById('t-match')?.value.trim() || '', kit: el.dataset.kit || '', inside: el.dataset.inside || '' });
      save(); toast(`${name} added to the list`); rerender(); break;
    }
    case 'size-checked': { const k = kitInfoFor(el.dataset.kit); k.lastChecked = todayISO(); k.date = addMonths(todayISO(), num(k.intervalMonths) || 3); save(); toast(`Next size check ${fmtDate(k.date)}`); rerender(); break; }
    case 'kit-rename': {
      const from = el.dataset.kit, raw = String(document.getElementById('k-rename')?.value || '').trim();
      const other = kitNames().find((n) => n !== from && nameKey(n) === nameKey(raw));
      const to = other || raw;
      if (!to || to === from) break;
      const merging = !!other;
      if (merging && !confirm(`Merge "${from}" into "${to}"? Its items and list lines move across.`)) break;
      renameKit(from, to); save(); toast(merging ? `Merged into ${to}` : `Renamed to ${to}`); location.hash = `#/kit/${encodeURIComponent(to)}`; break;
    }
    case 'tidy-merge': {
      const names = JSON.parse(el.dataset.names), to = el.dataset.to;
      if (el.dataset.what === 'kit') names.forEach((n) => n !== to && renameKit(n, to));
      else db.items.forEach((i) => { if (names.includes(i.location)) i.location = to; });
      save(); toast(`Merged into ${to}`); rerender(); break;
    }
    case 'shop-tick': { const k = el.dataset.key; if (db.shopDone[k]) delete db.shopDone[k]; else db.shopDone[k] = todayISO(); save(); rerender(); break; }
    case 'shop-clear': db.shopDone = {}; save(); rerender(); break;
    case 'shop-share': {
      const text = shoppingText();
      try { if (navigator.share) { await navigator.share({ title: 'Shopping list', text }); break; } } catch (err) { if (err && err.name === 'AbortError') break; }
      try { await navigator.clipboard.writeText(text); toast('List copied'); } catch { toast('Could not share the list'); }
      break;
    }
    case 'charged': {
      const i = db.items.find((x) => x.id === el.dataset.id);
      if (i) { i.battery ||= 'Rechargeable'; i.chargeMonths = num(i.chargeMonths) || 3; i.chargeDate = addMonths(todayISO(), i.chargeMonths); save(); toast(`Next charge ${fmtDate(i.chargeDate)}`); rerender(); }
      break;
    }
    case 'save-guesses': {
      let n = 0;
      byType('kit').forEach((i) => { const b = batteryOf(i); if (b && b.guessed) { i.battery = b.battery; i.batteryCount = b.battery === 'Rechargeable' ? null : b.count; n++; } });
      save(); toast(`${n} battery type${n === 1 ? '' : 's'} saved`); rerender(); break;
    }
    case 'cal-day': ui.calSel = el.dataset.date; rerender(); break;
    case 'cal-filter': ui.calFilter = el.dataset.filter; rerender(); break;
    case 'cal-move': { const [y, m] = ui.calMonth.split('-').map(Number); const d = new Date(y, m - 1 + Number(el.dataset.step), 1); ui.calMonth = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; ui.calSel = `${ui.calMonth}-01`; rerender(); break; }
    case 'export': exportCsv(); break;
    case 'import-merge': {
      const P = ui.pendingImport; let added = 0, updated = 0;
      P.items.forEach((it) => { const i = db.items.findIndex((x) => x.id === it.id); if (i >= 0) { db.items[i] = it; updated++; } else { db.items.push(it); added++; } });
      save(); ensureCashDates(); ui.pendingImport = null; toast(`${added} added, ${updated} updated`); rerender(); break;
    }
    case 'import-replace':
      if (confirm(`Replace all ${db.items.length} items with the ${ui.pendingImport.items.length} in the file? Export a backup first if unsure.`)) {
        db.items = ui.pendingImport.items; save(); ensureCashDates(); ui.pendingImport = null; toast('Items replaced'); rerender();
      }
      break;
    case 'import-cancel': ui.pendingImport = null; rerender(); break;
    case 'load-sample': db.items.push(...sampleItems()); save(); toast('Sample data added'); rerender(); break;
    case 'erase':
      if (confirm(`Erase all ${db.items.length} items from this device? This cannot be undone unless you have exported a CSV.`)) { db.items = []; save(); toast('All items erased'); rerender(); }
      break;
  }
});

document.addEventListener('input', (e) => {
  const f = e.target.dataset && e.target.dataset.field;
  if (f && ui.draft) { ui.draft[f] = e.target.value; ui.filled.delete(f); e.target.classList.remove('filled'); }
  // Keep the "Automatic: …" ingredient label in step with the name without redrawing the form.
  if (f === 'name' && ui.draft) {
    const opt = document.querySelector('#f-ingredient option[value=""]');
    if (opt) { const k = matchIngredient(ui.draft.name); opt.textContent = `Automatic${k ? ': ' + INGREDIENTS[k].name : ' (no match)'}`; }
  }
});
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset && t.dataset.field && ui.draft) { ui.draft[t.dataset.field] = t.value; if (['ingredient', 'battery', 'spare', 'chargeMonths'].includes(t.dataset.field)) rerender(); }
  if (t.dataset && t.dataset.kitset) {
    const k = kitInfoFor(t.dataset.kit), key = t.dataset.kitset;
    if (key === 'portable') k.portable = t.value;
    if (key === 'targetHours') k.targetHours = num(t.value);
    if (key === 'people') k.people = num(t.value);
    if (key === 'intervalMonths') { k.intervalMonths = num(t.value); k.date = k.intervalMonths ? addMonths(todayISO(), k.intervalMonths) : ''; }
    save(); toast('Saved'); rerender();
  }
  if (t.dataset && t.dataset.setting) {
    const v = Number(t.value);
    if (Number.isFinite(v) && v >= Number(t.min) && v <= Number(t.max)) { db.settings[t.dataset.setting] = v; save(); toast('Saved'); }
    else { t.value = db.settings[t.dataset.setting]; toast(`Enter a number from ${t.min} to ${t.max}`); }
  }
  if (t.id === 'import-file' && t.files && t.files[0]) {
    const file = t.files[0];
    const text = await file.text();
    const { items, errors } = csvToItems(text, newId, db.items);
    ui.pendingImport = { items, errors, fileName: file.name };
    t.value = '';
    rerender();
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'f-barcode') { e.preventDefault(); doLookup(e.target.value); }
});

/* ================= start ================= */

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
ensureCashDates();
lastRoute = (location.hash || '#/home').split('/')[1];
route();
