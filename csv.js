/**
 * CSV export / import for the Prepping Supply Tracker.
 * Standard RFC 4180 CSV: comma separated, double-quoted where needed, UTF-8.
 * Opens cleanly in Excel, Numbers and Google Sheets.
 */

export const COLUMNS = [
  'id', 'type', 'name', 'quantity', 'size', 'kcal_per_unit', 'category',
  'litres_each', 'kit', 'check_interval_months', 'date', 'location',
  'barcode', 'last_checked', 'notes', 'value_each', 'ingredient', 'ingredient_amount'
];

import { INGREDIENTS } from './meals.js';

/** Accept an ingredient key (rice) or its name (Rice). '' if blank, null if unknown. */
function ingredientKey(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  if (INGREDIENTS[s] || s === 'none') return s;
  const low = s.toLowerCase();
  const hit = Object.entries(INGREDIENTS).find(([, i]) => i.name.toLowerCase() === low || i.name.toLowerCase().replace(/ \(.*\)$/, '') === low);
  return hit ? hit[0] : null;
}

const TYPES = ['food', 'water', 'kit', 'cash'];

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
      it.barcode, it.lastChecked, it.notes, it.valueEach, it.ingredient, it.ingredientAmount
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
 * each error naming the spreadsheet row number so the user can fix it.
 */
export function csvToItems(text, newId) {
  const rows = parseCsv(text);
  if (!rows.length) return { items: [], errors: ['The file is empty.'] };

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (name) => header.indexOf(name);
  if (col('name') < 0 || col('type') < 0) {
    return { items: [], errors: ['The first row must be the column headings, including "type" and "name". Export a file first to see the layout.'] };
  }

  const items = [], errors = [];
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (name) => (col(name) >= 0 ? (r[col(name)] ?? '').trim() : '');
    const type = get('type').toLowerCase();
    const problems = [];
    if (!TYPES.includes(type)) problems.push('type must be food, water, kit or cash');
    if (!get('name')) problems.push('name is empty');

    const NUMS = { qty: 'quantity', kcalPerUnit: 'kcal_per_unit', litresEach: 'litres_each', intervalMonths: 'check_interval_months', valueEach: 'value_each', ingredientAmount: 'ingredient_amount' };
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

    if (problems.length) { errors.push(`Row ${line}: ${problems.join('; ')}.`); return; }

    items.push({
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
      kit: get('kit'),
      intervalMonths: fields.intervalMonths,
      date,
      location: get('location'),
      barcode: get('barcode'),
      lastChecked,
      notes: get('notes')
    });
  });
  return { items, errors };
}
