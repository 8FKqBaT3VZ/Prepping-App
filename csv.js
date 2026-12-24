/**
 * CSV export / import for the Prepping Supply Tracker.
 * Standard RFC 4180 CSV: comma separated, double-quoted where needed, UTF-8.
 * Opens cleanly in Excel, Numbers and Google Sheets.
 */

export const COLUMNS = [
  'id', 'type', 'name', 'quantity', 'size', 'kcal_per_unit', 'category',
  'litres_each', 'kit', 'check_interval_months', 'date', 'location',
  'barcode', 'last_checked', 'notes', 'value_each', 'ingredient', 'ingredient_amount',
  'inside', 'first_aid_kit', 'battery', 'battery_count', 'spare', 'charge_months', 'charge_date',
  'match', 'status', 'portable', 'target_hours', 'people'
];

import { INGREDIENTS } from './meals.js';
import { isFirstAidKit, firstAidLabel } from './firstaid.js';
import { BATTERIES } from './gaps.js';

/** Accept an ingredient key (rice) or its name (Rice). '' if blank, null if unknown. */
function ingredientKey(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (INGREDIENTS[s] || s === 'none') return s;
  const low = s.toLowerCase();
  const hit = Object.entries(INGREDIENTS).find(([, i]) => i.name.toLowerCase() === low || i.name.toLowerCase().replace(/ \(.*\)$/, '') === low);
  return hit ? hit[0] : null;
}

/** target = a "should contain" line for a kit; kitinfo = one kit's settings. */
const TYPES = ['food', 'water', 'kit', 'cash', 'aid', 'target', 'kitinfo'];

/* ---------- writing ---------- */

function cell(v) {
  if (v === null || v === undefined) return '';
  const s = String(v);
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function itemsToCsv(items) {
  const rows = [COLUMNS.join(',')];
  for (const it of items) {
    rows.push([
      it.id, it.type, it.name, it.qty, it.size, it.kcalPerUnit, it.category,
      it.litresEach, it.kit, it.intervalMonths, it.date, it.location,
      it.barcode, it.lastChecked, it.notes, it.valueEach, it.ingredient, it.ingredientAmount,
      it.inside, it.firstAid, it.battery, it.batteryCount, it.spare, it.chargeMonths, it.chargeDate,
      it.match, it.status, it.portable, it.targetHours, it.people
    ].map(cell).join(','));
  }
  // BOM so Excel reads UTF-8 (e.g. "£", accents) correctly.
  return '﻿' + rows.join('\r\n') + '\r\n';
}

/* ---------- reading ---------- */

/** Parse CSV text into an array of rows (arrays of strings). Handles quotes, commas and newlines in cells. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f.trim() !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== '')) rows.push(row);
  return rows;
}

function num(v) {
  if (v === undefined || v === null || String(v).trim() === '') return null;
  const n = Number(String(v).replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
}

function isoDate(v) {
  const s = (v || '').trim();
  if (!s) return '';
  let y, m, d, x;
  if ((x = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) [, y, m, d] = x.map(Number);
  // Accept UK style 31/12/2027 as typed into a spreadsheet.
  else if ((x = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) [, d, m, y] = x.map(Number);
  else return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null; // e.g. 31 Feb
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Turn CSV text into items. Returns { items, errors } — rows with errors are skipped,
 * each error naming the spreadsheet row number so the user can fix it. `existing`
 * lets first aid contents refer to a first aid kit already in the app.
 */
export function csvToItems(text, newId, existing = []) {
  const rows = parseCsv(text);
  if (!rows.length) return { items: [], errors: ['The file is empty.'] };

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name) => header.indexOf(name);
  if (col('name') < 0 || col('type') < 0) {
    return { items: [], errors: ['The first row must be the column headings, including "type" and "name". Export a file first to see the layout.'] };
  }

  const items = [], errors = [], lineOf = new Map();
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (name) => (col(name) >= 0 ? (r[col(name)] ?? '').trim() : '');
    const type = get('type').toLowerCase();
    const problems = [];
    if (!TYPES.includes(type)) problems.push('type must be food, water, kit, cash, aid, target or kitinfo');
    if (!get('name')) problems.push('name is empty');

    const NUMS = { qty: 'quantity', kcalPerUnit: 'kcal_per_unit', litresEach: 'litres_each', intervalMonths: 'check_interval_months', valueEach: 'value_each', ingredientAmount: 'ingredient_amount', batteryCount: 'battery_count', chargeMonths: 'charge_months', targetHours: 'target_hours', people: 'people' };
    const fields = {};
    for (const [k, colName] of Object.entries(NUMS)) {
      fields[k] = num(get(colName));
      if (Number.isNaN(fields[k])) problems.push(`${colName} is not a number`);
    }
    const date = isoDate(get('date'));
    const lastChecked = isoDate(get('last_checked'));
    if (date === null) problems.push('date must be a real date as YYYY-MM-DD or DD/MM/YYYY');
    if (get('ingredient') && ingredientKey(get('ingredient')) === null) problems.push(`ingredient "${get('ingredient')}" is not in the meal plan`);
    if (lastChecked === null) problems.push('last_checked must be YYYY-MM-DD or DD/MM/YYYY');
    const chargeDate = isoDate(get('charge_date'));
    if (chargeDate === null) problems.push('charge_date must be YYYY-MM-DD or DD/MM/YYYY');
    const battery = BATTERIES.find((b) => b.toLowerCase() === get('battery').toLowerCase()) || '';
    if (get('battery') && !battery) problems.push(`battery must be one of ${BATTERIES.join(', ')}`);
    const yesNo = (v) => ({ '': '', yes: 'yes', y: 'yes', true: 'yes', no: 'no', n: 'no', false: 'no' }[v.toLowerCase()]);
    const spare = yesNo(get('spare')), portable = yesNo(get('portable'));
    if (spare === undefined) problems.push('spare must be yes, no or blank');
    if (portable === undefined) problems.push('portable must be yes, no or blank');
    const status = get('status').toLowerCase();
    if (status && status !== 'skip') problems.push('status must be skip or blank');

    const firstAid = { '': '', yes: 'yes', y: 'yes', true: 'yes', no: 'no', n: 'no', false: 'no' }[get('first_aid_kit').toLowerCase()];
    if (firstAid === undefined) problems.push('first_aid_kit must be yes, no or blank');

    if (problems.length) { errors.push(`Row ${line}: ${problems.join('; ')}.`); return; }

    const item = {
      id: get('id') || newId(),
      type,
      name: get('name'),
      qty: fields.qty ?? 1,
      size: get('size'),
      kcalPerUnit: fields.kcalPerUnit,
      category: get('category'),
      litresEach: fields.litresEach,
      valueEach: fields.valueEach,
      ingredient: ingredientKey(get('ingredient')),
      ingredientAmount: fields.ingredientAmount,
      kit: type === 'aid' ? '' : get('kit'),
      intervalMonths: fields.intervalMonths,
      date,
      location: get('location'),
      barcode: get('barcode'),
      lastChecked,
      notes: get('notes'),
      inside: type === 'aid' || type === 'target' ? get('inside') : '',
      firstAid: type === 'kit' ? firstAid : '',
      battery: type === 'kit' ? battery : '',
      batteryCount: type === 'kit' ? fields.batteryCount : null,
      spare: type === 'kit' && spare === 'yes' ? 'yes' : '',
      chargeMonths: type === 'kit' ? fields.chargeMonths : null,
      chargeDate: type === 'kit' ? chargeDate : '',
      match: type === 'target' ? get('match') : '',
      status: type === 'target' ? status : '',
      portable: type === 'kitinfo' ? portable : '',
      targetHours: type === 'kitinfo' ? fields.targetHours : null,
      people: type === 'kitinfo' ? fields.people : null
    };
    items.push(item);
    lineOf.set(item, line);
  });

  // Contents can come before their first aid kit in the file, so link them last.
  const link = (ref, list) => {
    const kits = list.filter((i) => i.type === 'kit');
    const byId = kits.find((i) => i.id === ref);
    if (byId) return [byId];
    const low = ref.toLowerCase();
    return kits.filter((i) => isFirstAidKit(i) && (i.name.toLowerCase() === low || firstAidLabel(i).toLowerCase() === low));
  };
  const linked = items.filter((it) => {
    if ((it.type !== 'aid' && it.type !== 'target') || !it.inside) return true;
    let hits = link(it.inside, items);
    if (!hits.length) hits = link(it.inside, existing);
    if (hits.length === 1) { it.inside = hits[0].id; return true; }
    errors.push(`Row ${lineOf.get(it)}: ${hits.length ? `more than one first aid kit is called "${it.inside}"; use e.g. "${firstAidLabel(hits[0])}" or its id` : `first aid kit "${it.inside}" was not found`}.`);
    return false;
  });
  return { items: linked, errors };
}
