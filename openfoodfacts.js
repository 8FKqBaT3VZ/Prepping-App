/**
 * Open Food Facts barcode lookup for the Prepping Supply Tracker.
 *
 * Turns a scanned barcode into pre-filled "Add item" fields:
 *   name, brand, pack size, kcal per 100 g, kcal per unit, suggested category.
 *
 * Design rules:
 *  - Never block the user: any failure returns { found: false } and the form
 *    stays editable for manual entry.
 *  - Offline-first: every successful lookup is cached on the device, so a
 *    repeat scan works with no signal.
 *  - Expiry dates are NOT in any product database; the user always enters them.
 *
 * API: https://world.openfoodfacts.org/api/v2/product/<barcode>.json
 * Free, no key. Open Food Facts asks apps to identify themselves; browsers
 * cannot set User-Agent, so APP_ID is sent as a query parameter instead.
 * Data licence: ODbL — show "Data from Open Food Facts" where results appear.
 */

const OFF_BASE = 'https://world.openfoodfacts.org/api/v2/product/';
const APP_ID = 'PreppingSupplyTracker/0.1';
const FIELDS = [
  'product_name', 'product_name_en', 'brands', 'quantity',
  'product_quantity', 'product_quantity_unit',
  'nutriments', 'categories_tags', 'image_front_small_url'
].join(',');
const TIMEOUT_MS = 8000;
const CACHE_KEY = 'off-cache-v1';

/* ---------- barcode validation ---------- */

/** True for a valid EAN-8, UPC-A (12) or EAN-13 barcode, checksum included. */
export function isValidBarcode(code) {
  if (!/^\d{8}$|^\d{12,13}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop();
  // Weights alternate 3,1,3,1… counting from the digit next to the check digit.
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/* ---------- local cache (works offline) ---------- */

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; }
  catch { return {}; }
}

function writeCache(barcode, item) {
  try {
    const cache = readCache();
    cache[barcode] = { ...item, cachedAt: new Date().toISOString() };
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
  } catch { /* storage full or blocked: lookup still works, just not cached */ }
}

/* ---------- mapping OFF data to our form ---------- */

function kcalPer100(n = {}) {
  if (typeof n['energy-kcal_100g'] === 'number') return n['energy-kcal_100g'];
  if (typeof n.energy_100g === 'number') return n.energy_100g / 4.184; // kJ → kcal
  return null;
}

function guessCategory(tags = []) {
  const t = tags.join(' ');
  if (/freeze-dried|dehydrated-meals/.test(t)) return 'Freeze-dried';
  if (/canned|tinned/.test(t)) return 'Tinned';
  if (/snacks|bars|biscuits|chocolate/.test(t)) return 'Snacks';
  if (/pastas|rices|cereals|legumes|flours|oats/.test(t)) return 'Dry goods';
  return null; // leave the dropdown for the user
}

function mapProduct(barcode, p) {
  const per100 = kcalPer100(p.nutriments);
  const size = typeof p.product_quantity === 'number' ? p.product_quantity : Number(p.product_quantity) || null;
  const unit = (p.product_quantity_unit || 'g').toLowerCase();
  // Only multiply out when the pack size is in g or ml (per-100 g/ml values).
  const perUnit = per100 != null && size && (unit === 'g' || unit === 'ml')
    ? Math.round(per100 * size / 100)
    : null;

  return {
    barcode,
    name: p.product_name_en || p.product_name || '',
    brand: (p.brands || '').split(',')[0].trim(),
    packSize: p.quantity || (size ? size + ' ' + unit : ''),
    kcalPer100: per100 != null ? Math.round(per100) : null,
    kcalPerUnit: perUnit,
    category: guessCategory(p.categories_tags),
    imageUrl: p.image_front_small_url || null,
    // Fields the user must check or complete themselves:
    missing: [
      !(p.product_name_en || p.product_name) && 'name',
      perUnit == null && 'kcal per unit',
      'expiry date'
    ].filter(Boolean)
  };
}

/* ---------- the lookup ---------- */

/**
 * Look up a barcode. Always resolves, never throws.
 * @returns {Promise<
 *   { found: true, source: 'openfoodfacts' | 'cache', item: object } |
 *   { found: false, reason: 'invalid' | 'not-found' | 'offline' | 'timeout' | 'error' }
 * >}
 */
export async function lookupBarcode(barcode) {
  const code = String(barcode).trim();
  if (!isValidBarcode(code)) return { found: false, reason: 'invalid' };

  const cached = readCache()[code];

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return cached ? { found: true, source: 'cache', item: cached } : { found: false, reason: 'offline' };
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const url = OFF_BASE + code + '.json?fields=' + FIELDS + '&app_name=' + encodeURIComponent(APP_ID);
    const res = await fetch(url, { signal: ctrl.signal });
    if (res.status === 404) return { found: false, reason: 'not-found' };
    if (!res.ok) throw new Error('HTTP ' + res.status); // OFF returns 503 now and then
    const data = await res.json();
    if (data.status !== 1 || !data.product) return { found: false, reason: 'not-found' };

    const item = mapProduct(code, data.product);
    writeCache(code, item);
    return { found: true, source: 'openfoodfacts', item };
  } catch (err) {
    // Network trouble: fall back to the device cache if we have it.
    if (cached) return { found: true, source: 'cache', item: cached };
    return { found: false, reason: err.name === 'AbortError' ? 'timeout' : 'error' };
  } finally {
    clearTimeout(timer);
  }
}

/* ---------- example: wiring it to the Add item form ---------- */

/*
const result = await lookupBarcode(scannedCode);
if (result.found) {
  const { item } = result;
  form.name.value     = item.brand ? `${item.brand} ${item.name}` : item.name;
  form.unit.value     = item.packSize;
  form.kcal.value     = item.kcalPerUnit ?? '';
  if (item.category) form.cat.value = item.category;
  showBanner(`Found on Open Food Facts · check ${item.missing.join(', ')}`);
  form.date.focus();                      // expiry is always manual
} else {
  showBanner({
    'not-found': 'Not on Open Food Facts yet — enter details manually',
    offline:     'No signal — enter details manually',
    timeout:     'Lookup timed out — enter details manually',
    invalid:     'That barcode did not read correctly — try again',
    error:       'Lookup failed — enter details manually'
  }[result.reason]);
}

Camera scanning: iPhone Safari does not support the browser BarcodeDetector API,
so use a scanning library such as ZXing (@zxing/browser) in a web app, or
Apple's VisionKit DataScannerViewController in a native iOS app.
*/
