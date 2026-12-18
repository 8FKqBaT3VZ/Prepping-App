/**
 * Prepping meal plan: recipes, the 7-day rotation and the maths that turns
 * stock into "days of food".
 *
 * Days of food = how many days the family can follow the rotation, eating
 * every meal in order, before any counted ingredient runs out.
 * Store-cupboard staples (salt, spices, garlic granules, sugar, lemon juice)
 * are listed but do not limit the count.
 */

/* ---------- ingredients the plan counts ---------- */
// unit: g, ml or a count (tin, each, pouch). `pack` is a hint for the add form.
export const INGREDIENTS = {
  oats: { name: 'Rolled oats', unit: 'g', pack: '1 kg bag' },
  uht_milk: { name: 'UHT milk', unit: 'ml', pack: '1 L carton' },
  dried_fruit: { name: 'Dried fruit', unit: 'g', pack: '500 g bag' },
  peanut_butter: { name: 'Peanut butter', unit: 'g', pack: '340 g jar' },
  tuna: { name: 'Tuna (145 g tin)', unit: 'tin', pack: 'tin' },
  mackerel: { name: 'Mackerel (125 g tin)', unit: 'tin', pack: 'tin' },
  sweetcorn: { name: 'Sweetcorn', unit: 'g', pack: '340 g tin' },
  oil: { name: 'Cooking oil (olive or vegetable)', unit: 'ml', pack: '1 L bottle' },
  oatcakes: { name: 'Oatcakes', unit: 'each', pack: 'pack of 20' },
  chickpeas: { name: 'Chickpeas (400 g tin)', unit: 'tin', pack: 'tin' },
  chopped_tomatoes: { name: 'Chopped tomatoes (400 g tin)', unit: 'tin', pack: 'tin' },
  vinegar: { name: 'Cider vinegar', unit: 'ml', pack: '350 ml bottle' },
  onion: { name: 'Onions', unit: 'each', pack: 'each' },
  bulgur: { name: 'Bulgur wheat', unit: 'g', pack: '500 g bag' },
  honey: { name: 'Honey', unit: 'g', pack: '340 g jar' },
  capers: { name: 'Capers', unit: 'g', pack: '100 g jar' },
  jam: { name: 'Jam', unit: 'g', pack: '340 g jar' },
  fruit_pouch: { name: 'Fruit pouches', unit: 'pouch', pack: 'pouch' },
  red_lentils: { name: 'Red lentils', unit: 'g', pack: '1 kg bag' },
  spinach: { name: 'Leaf spinach (400 g tin)', unit: 'tin', pack: 'tin' },
  rice: { name: 'Rice', unit: 'g', pack: '1 kg bag' },
  pasta: { name: 'Dried pasta', unit: 'g', pack: '500 g bag' },
  apples: { name: 'Apples', unit: 'each', pack: 'each' },
  tomato_puree: { name: 'Tomato purée', unit: 'g', pack: '200 g tube' },
  curry_paste: { name: 'Thai red curry paste', unit: 'g', pack: '195 g jar' },
  coconut_milk: { name: 'Coconut milk (400 ml tin)', unit: 'tin', pack: 'tin' },
  soy_sauce: { name: 'Soy sauce', unit: 'ml', pack: '150 ml bottle' },
  kidney_beans: { name: 'Kidney beans (400 g tin)', unit: 'tin', pack: 'tin' },
  butter_beans: { name: 'Butter beans (400 g tin)', unit: 'tin', pack: 'tin' },
  stock_cubes: { name: 'Stock cubes', unit: 'each', pack: 'pack of 10' },
  carrots: { name: 'Carrots', unit: 'g', pack: '1 kg bag' },
  ground_almonds: { name: 'Ground almonds', unit: 'g', pack: '200 g bag' }
};

/* ---------- automatic matching by item name ---------- */
// [keywords, words that rule a match out]. The longest matching keyword wins.
const MATCH = {
  oats: [['rolled oats', 'porridge oats', 'jumbo oats', 'oats'], ['oatcake', 'oat cake', 'oat bar', 'oat milk']],
  uht_milk: [['uht milk', 'long life milk', 'milk'], ['coconut', 'oat milk', 'condensed', 'powder', 'chocolate']],
  dried_fruit: [['dried fruit', 'raisins', 'sultanas', 'dried apricots', 'apricots'], []],
  peanut_butter: [['peanut butter'], []],
  tuna: [['tuna'], []],
  mackerel: [['mackerel'], []],
  sweetcorn: [['sweetcorn', 'sweet corn'], []],
  oil: [['olive oil', 'vegetable oil', 'rapeseed oil', 'sunflower oil', 'cooking oil'], ['in olive oil', 'in sunflower oil', 'in oil']],
  oatcakes: [['oatcake', 'oat cake'], []],
  chickpeas: [['chickpea', 'chick pea'], []],
  chopped_tomatoes: [['chopped tomatoes', 'plum tomatoes', 'tinned tomatoes', 'tomatoes'], ['puree', 'purée', 'paste', 'ketchup', 'sun dried', 'sundried']],
  vinegar: [['cider vinegar', 'vinegar'], []],
  onion: [['onion'], ['granule', 'powder', 'pickled', 'crispy', 'fried onion']],
  bulgur: [['bulgur', 'bulghur', 'bulgar'], []],
  honey: [['honey'], []],
  capers: [['caper'], []],
  jam: [['jam', 'preserve', 'marmalade'], []],
  fruit_pouch: [['fruit pouch', 'fruit puree', 'fruit purée', 'fruit squeeze'], []],
  red_lentils: [['red lentil', 'lentils'], []],
  spinach: [['spinach'], []],
  rice: [['rice'], ['pudding', 'crispies', 'cake', 'noodle', 'rice milk']],
  pasta: [['pasta', 'penne', 'fusilli', 'spaghetti', 'macaroni', 'farfalle', 'conchiglie', 'rigatoni'], ['pasta sauce']],
  apples: [['apple'], ['juice', 'sauce', 'cider', 'puree', 'purée', 'pouch', 'dried', 'crisps']],
  tomato_puree: [['tomato purée', 'tomato puree', 'tomato paste'], []],
  curry_paste: [['red curry paste', 'thai curry paste', 'curry paste'], []],
  coconut_milk: [['coconut milk', 'coconut cream'], []],
  soy_sauce: [['soy sauce', 'soya sauce'], []],
  kidney_beans: [['kidney bean'], []],
  butter_beans: [['butter bean'], []],
  stock_cubes: [['stock cube', 'stock pot', 'oxo', 'bouillon'], []],
  carrots: [['carrot'], ['cake']],
  ground_almonds: [['ground almond'], []]
};

/** Best meal-plan ingredient for an item name, or '' if none fits. */
export function matchIngredient(name) {
  const n = ' ' + String(name || '').toLowerCase().replace(/\s+/g, ' ') + ' ';
  let best = '', score = 0;
  for (const [key, [words, not]] of Object.entries(MATCH)) {
    if (not.some((w) => n.includes(w))) continue;
    for (const w of words) if (n.includes(w) && w.length > score) { best = key; score = w.length; }
  }
  return best;
}

/** How many family batches of one recipe the stock makes on its own, and what limits it. */
export function recipeBatches(r, stock, scale = 1) {
  let n = Infinity, limiter = null;
  for (const [k, v] of Object.entries(r.uses)) {
    const can = Math.floor(((stock[k] || 0) + 1e-9) / (v * r.batch * scale));
    if (can < n) { n = can; limiter = k; }
  }
  return { n, limiter };
}

/** Not counted towards days: check these are in the cupboard. */
export const STAPLES = [
  'Salt', 'Black pepper', 'Garlic granules', 'Sugar', 'Lemon juice (bottled)', 'Ground cumin / cumin seeds',
  'Ground turmeric', 'Chilli powder', 'Ground coriander', 'Smoked paprika', 'Paprika', 'Garam masala',
  'Ground ginger', 'Mustard seeds (optional)', 'Worcestershire sauce (optional)', 'Cured chorizo (optional)'
];

/* ---------- recipes ---------- */
// `uses` = counted ingredients for ONE recipe as written; `batch` = how many
// recipes the family of four makes. tbsp = 15 g/ml, tsp = 5 g/ml, honey 7 g a tsp,
// capers 10 g and ground almonds 7 g a tbsp.
export const RECIPES = [
  {
    id: 'overnight-oats', name: 'Overnight oats', meal: 'Breakfast', serves: 'Serves 1', batch: 4,
    batchNote: 'Make ×4 (children\'s portions can be halved)', time: 'Prep: 2 min plus overnight', kcal: 'About 460 kcal',
    ingredients: ['50g rolled oats', '150ml UHT milk', '15g dried fruit (raisins or chopped apricots)', '1 tbsp (15g) peanut butter'],
    method: ['Stir the oats, milk, dried fruit and peanut butter together in a jar or bowl.',
      'Leave overnight, or for at least 20 minutes, until the oats are soft. Eat cold, or warm gently if fuel allows.'],
    note: 'If anyone has a nut allergy, use jam or honey instead of peanut butter.',
    uses: { oats: 50, uht_milk: 150, dried_fruit: 15, peanut_butter: 15 }
  },
  {
    id: 'tuna-oatcakes', name: 'Tuna and sweetcorn oatcakes', meal: 'Lunch', serves: 'Serves 2', batch: 2,
    batchNote: 'Make ×2', time: 'Prep: 5 min', kcal: 'About 400 kcal',
    ingredients: ['1 × 145g tin tuna, drained', '3 tbsp tinned sweetcorn, drained', '1 tbsp olive oil', 'Squeeze of lemon juice', 'Salt and black pepper', '6 oatcakes'],
    method: ['Mix the tuna, sweetcorn, oil and lemon juice with a fork. Season to taste.', 'Spoon onto the oatcakes and serve.'],
    uses: { tuna: 1, sweetcorn: 45, oil: 15, oatcakes: 6 }
  },
  {
    id: 'chickpea-salad', name: 'Chickpea and tomato salad', meal: 'Lunch', serves: 'Serves 2', batch: 2,
    batchNote: 'Make ×2', time: 'Prep: 5 min', kcal: 'About 450 kcal with oatcakes',
    ingredients: ['1 × 400g tin chickpeas, drained and rinsed', '1 × 400g tin chopped tomatoes, most of the juice drained', '1 tsp ground cumin',
      '1 tbsp cider vinegar', '1 tbsp olive oil', '½ small onion, very finely chopped (optional)', 'Salt and black pepper', '4 oatcakes, to serve'],
    method: ['Combine the chickpeas, tomatoes, cumin, vinegar and oil, and stir in the onion if using.', 'Season and leave for 10 minutes. Serve with the oatcakes.'],
    uses: { chickpeas: 1, chopped_tomatoes: 1, vinegar: 15, oil: 15, oatcakes: 4 }
  },
  {
    id: 'mackerel-bowl', name: 'Mackerel and bulgur bowl', meal: 'Lunch', serves: 'Serves 2', batch: 2,
    batchNote: 'Make ×2', time: 'Prep: 5 min plus soaking', kcal: 'About 430 kcal',
    ingredients: ['100g bulgur wheat', '1 × 125g tin mackerel, drained and flaked', '½ × 400g tin chopped tomatoes', '1 tbsp cider vinegar', '1 tsp honey', '1 tbsp capers', 'Salt and black pepper'],
    method: ['Soak the bulgur in cold water for 1–2 hours, or in boiling water for 15 minutes if fuel allows. Drain well.',
      'Stir in the tomatoes, vinegar, honey and capers. Season, fold in the mackerel and serve.'],
    uses: { bulgur: 100, mackerel: 1, chopped_tomatoes: 0.5, vinegar: 15, honey: 7, capers: 10 }
  },
  {
    id: 'pbj-oatcakes', name: 'PB&J oatcakes', meal: 'Lunch', serves: 'Serves 1', batch: 4,
    batchNote: 'Make ×4', time: 'Prep: 2 min', kcal: 'About 480 kcal with the fruit pouch',
    ingredients: ['4 oatcakes', '2 tbsp peanut butter', '1 tbsp jam', '1 fruit pouch'],
    method: ['Spread the oatcakes with peanut butter, top with jam, and serve with the fruit pouch.'],
    note: 'This is the meal for a bad day with no fuel. Swap the peanut butter if anyone has a nut allergy.',
    uses: { oatcakes: 4, peanut_butter: 30, jam: 15, fruit_pouch: 1 }
  },
  {
    id: 'dahl', name: 'Red lentil and spinach dahl', meal: 'Dinner', serves: 'Serves 4', batch: 1,
    batchNote: 'One batch', time: 'Cook: about 30 min', kcal: 'About 635 kcal with rice',
    ingredients: ['300g red lentils, rinsed', '1 × 400g tin chopped tomatoes', '1 tsp ground turmeric', '2 tbsp vegetable oil', '1 onion, finely chopped',
      '2 tsp garlic granules', '2 tsp cumin seeds (or ground cumin)', '1 tsp mustard seeds (optional)', '½–1 tsp chilli powder (less for the children)',
      '1 × 400g tin leaf spinach, drained', '1 tsp sugar', '1½ tsp salt', 'Juice of ½ lemon (or 1 tbsp bottled lemon juice)', '300g rice, to serve'],
    method: ['Put the lentils, tomatoes and turmeric in a large pan with 900ml water. Bring to the boil, then simmer for 20–25 minutes, stirring, until tender.',
      'Meanwhile, cook the rice. In a small pan, fry the onion in the oil until soft, then add the garlic, cumin, mustard seeds and chilli for 30 seconds.',
      'Stir the spiced onions, spinach, sugar, salt and lemon into the lentils. Loosen with water until it\'s like thick porridge, and serve with the rice.'],
    uses: { red_lentils: 300, chopped_tomatoes: 1, oil: 30, onion: 1, spinach: 1, rice: 300 }
  },
  {
    id: 'tuna-pasta', name: 'Tuna and apple tomato pasta', meal: 'Dinner', serves: 'Serves 4', batch: 1,
    batchNote: 'One batch', time: 'Cook: about 20 min', kcal: 'About 470 kcal',
    ingredients: ['300g dried pasta', '2 tbsp olive oil', '2 tsp garlic granules', '2 × 400g tins chopped tomatoes', '1 tsp ground turmeric', '½ tsp sugar',
      '2 × 145g tins tuna, drained', '1 tbsp capers', '2 apples, grated', '1 tbsp tomato purée', 'Salt and black pepper'],
    method: ['Cook the pasta in salted boiling water, then drain it, keeping a little of the water.',
      'Meanwhile, warm the oil and add the garlic, tomatoes, turmeric and sugar. Simmer for 5 minutes. Flake in the tuna, add the capers, apple and purée, and cook for another 5 minutes.',
      'Stir the pasta into the sauce and loosen with the pasta water. Season and serve.'],
    uses: { pasta: 300, oil: 30, chopped_tomatoes: 2, tuna: 2, capers: 10, apples: 2, tomato_puree: 15 }
  },
  {
    id: 'thai-curry', name: 'Thai peanut chickpea curry', meal: 'Dinner', serves: 'Serves 4', batch: 1,
    batchNote: 'One batch', time: 'Cook: about 25 min', kcal: 'About 780 kcal with rice',
    ingredients: ['1 tbsp vegetable oil', '1 onion, chopped', '2 tsp garlic granules', '2–3 tbsp Thai red curry paste (1 tbsp for the children)', '1 × 400ml tin coconut milk',
      '3 tbsp peanut butter', '2 × 400g tins chickpeas, drained', '1 × 340g tin sweetcorn, drained', '1 tbsp soy sauce', '1 tsp sugar', '1 tbsp cider vinegar', '300g rice, to serve'],
    method: ['Fry the onion in the oil until soft, then stir in the garlic and curry paste for 1 minute.',
      'Add the coconut milk, 200ml water and the peanut butter, and whisk until smooth.',
      'Add the chickpeas and sweetcorn and simmer for 15 minutes. Stir in the soy sauce, sugar and vinegar, and serve with rice.'],
    note: 'If anyone has a nut allergy, use extra coconut milk instead of the peanut butter.',
    uses: { oil: 15, onion: 1, curry_paste: 45, coconut_milk: 1, peanut_butter: 45, chickpeas: 2, sweetcorn: 340, soy_sauce: 15, vinegar: 15, rice: 300 }
  },
  {
    id: 'bean-stew', name: 'Smoky bean stew', meal: 'Dinner', serves: 'Serves 4–6', batch: 1,
    batchNote: 'One batch (may leave some for the next day\'s lunch)', time: 'Cook: about 35 min', kcal: 'About 520 kcal with rice, without chorizo',
    ingredients: ['1 tbsp oil', '1 onion, sliced', '2 tsp garlic granules', '1 tbsp smoked paprika', '1 tbsp tomato purée', '1 × 400g tin chopped tomatoes',
      '1 × 400g tin kidney beans, drained', '1 × 400g tin butter beans, drained', '1 × 340g tin sweetcorn, drained', '600ml beef or vegetable stock',
      'Dash of Worcestershire sauce (optional)', '100g cured chorizo, diced (optional)', 'Rice or oatcakes, to serve'],
    method: ['Fry the onion (and the chorizo, if using) in the oil until soft. Stir in the garlic, paprika and purée for 1 minute.',
      'Add the tomatoes, beans, sweetcorn and stock. Bring to the boil, then simmer uncovered for 25–30 minutes until thick.',
      'Add the Worcestershire sauce if using, season, and serve.'],
    // Rice to serve: counted as 300 g, the same as the other rice dinners. Stock: 1 cube.
    uses: { oil: 15, onion: 1, tomato_puree: 15, chopped_tomatoes: 1, kidney_beans: 1, butter_beans: 1, sweetcorn: 340, stock_cubes: 1, rice: 300 }
  },
  {
    id: 'carrot-soup', name: 'Carrot and red lentil soup', meal: 'Dinner', serves: 'Serves 4–6', batch: 1,
    batchNote: 'One batch (may leave some for the next day\'s lunch)', time: 'Cook: about 40 min', kcal: 'About 340 kcal with 2 oatcakes',
    ingredients: ['1 tbsp oil', '1 onion, chopped', '600g carrots, chopped', '1 tsp garlic granules', '2 tsp ground cumin', '1 tsp ground coriander',
      'Small pinch of chilli powder', '250g red lentils, rinsed', '2 vegetable stock cubes', '1.2 litres water', 'Oatcakes, to serve'],
    method: ['Soften the onion and carrots in the oil for 5 minutes, then stir in the garlic and spices.',
      'Add the lentils, stock cubes and water. Bring to the boil, then simmer for 30–35 minutes until soft.',
      'Blend if you have power, or mash with a fork. Loosen with water if needed, and serve with oatcakes.'],
    note: 'Carrots keep 3–6 weeks somewhere cool and dark. Tinned carrots can be used instead.',
    // Oatcakes to serve: 2 each for 4 people.
    uses: { oil: 15, onion: 1, carrots: 600, red_lentils: 250, stock_cubes: 2, oatcakes: 8 }
  },
  {
    id: 'mackerel-pilaf', name: 'Mackerel and tomato bulgur pilaf', meal: 'Dinner', serves: 'Serves 4', batch: 1,
    batchNote: 'One batch', time: 'Cook: about 25 min', kcal: 'About 480 kcal',
    ingredients: ['1 tbsp oil', '1 onion, chopped', '1 tsp garlic granules', '250g bulgur wheat', '1 × 400g tin chopped tomatoes', '400ml stock or water',
      '1 tsp paprika (optional)', '2 × 125g tins mackerel, drained and flaked', '1 tbsp cider vinegar', '1 tbsp capers', '2 tsp honey', 'Salt and black pepper'],
    method: ['Fry the onion in the oil until soft. Stir in the garlic and paprika, then add the bulgur, tomatoes and stock.',
      'Cover and simmer for 12–15 minutes, until the bulgur is tender and the liquid has been absorbed.',
      'Fold in the mackerel, vinegar, capers and honey. Season, cover, and rest for 5 minutes.'],
    uses: { oil: 15, onion: 1, bulgur: 250, chopped_tomatoes: 1, stock_cubes: 1, mackerel: 2, vinegar: 15, capers: 10, honey: 14 }
  },
  {
    id: 'korma', name: 'Korma-style chickpea and lentil curry', meal: 'Dinner', serves: 'Serves 4', batch: 1,
    batchNote: 'One batch', time: 'Cook: about 30 min', kcal: 'About 850 kcal with rice',
    ingredients: ['2 tbsp oil', '2 onions, chopped', '2 tsp garlic granules', '2 tsp ground ginger', '2 tbsp garam masala', '¼ tsp chilli powder', '1 tsp ground turmeric',
      '150g red lentils, rinsed', '2 × 400g tins chickpeas, drained', '1 × 400ml tin coconut milk', '400ml water', '3 tbsp ground almonds', '1½ tsp sugar', '1 tsp salt', '300g rice, to serve'],
    method: ['Soften the onions in the oil for 6 minutes. Add the garlic, ginger, garam masala, chilli and turmeric and stir for 1 minute.',
      'Add the lentils, chickpeas, coconut milk and water. Bring to the boil, then simmer for 20–25 minutes until thick.',
      'Stir in the almonds, sugar and salt, and serve with rice.'],
    note: 'Sealed ground almonds keep for about 6–12 months. Leave them out if anyone has a nut allergy.',
    uses: { oil: 30, onion: 2, red_lentils: 150, chickpeas: 2, coconut_milk: 1, ground_almonds: 21, rice: 300 }
  }
];
export const recipeById = Object.fromEntries(RECIPES.map((r) => [r.id, r]));

/** 7-day rotation, repeated. "Leftover soup/stew or chickpea salad" is counted as chickpea salad. */
export const ROTATION = [
  ['overnight-oats', 'tuna-oatcakes', 'carrot-soup'],
  ['overnight-oats', 'chickpea-salad', 'tuna-pasta'],
  ['overnight-oats', 'mackerel-bowl', 'dahl'],
  ['overnight-oats', 'pbj-oatcakes', 'thai-curry'],
  ['overnight-oats', 'tuna-oatcakes', 'bean-stew'],
  ['overnight-oats', 'chickpea-salad', 'mackerel-pilaf'],
  ['overnight-oats', 'mackerel-bowl', 'korma']
];
export const ROTATION_LABEL = { 1: 'Leftover soup or chickpea salad', 5: 'Leftover stew or chickpea salad' };
export const PLAN_HOUSEHOLD = 4;

/* ---------- maths ---------- */

/** Counted ingredients the household eats on rotation day `d` (0-based). */
export function dayNeeds(d, scale = 1) {
  const need = {};
  for (const id of ROTATION[d % ROTATION.length]) {
    const r = recipeById[id];
    for (const [k, v] of Object.entries(r.uses)) need[k] = (need[k] || 0) + v * r.batch * scale;
  }
  return need;
}

/** Total needed to follow the plan for `days` days. */
export function needsFor(days, scale = 1) {
  const total = {};
  for (let d = 0; d < days; d++) for (const [k, v] of Object.entries(dayNeeds(d, scale))) total[k] = (total[k] || 0) + v;
  return total;
}

/**
 * Walk through the rotation day by day, using up stock, until a day can't be
 * fully cooked. Returns { days, limiter } where limiter is the ingredient key
 * that ran out first (null if the cap was reached).
 */
export function planDays(stock, scale = 1, cap = 3650) {
  const left = { ...stock };
  const EPS = 1e-9;
  for (let d = 0; d < cap; d++) {
    const need = dayNeeds(d, scale);
    const short = Object.keys(need).find((k) => (left[k] || 0) + EPS < need[k]);
    if (short) return { days: d, limiter: short };
    for (const [k, v] of Object.entries(need)) left[k] -= v;
  }
  return { days: cap, limiter: null };
}

/** Amount of one stock item (in the ingredient's unit) read from a pack size such as "1 kg bag" or "400ml". */
export function amountFromSize(size, unit) {
  if (!unit) return null;
  if (unit !== 'g' && unit !== 'ml') return 1;
  const m = String(size || '').toLowerCase().replace(',', '.').match(/(\d+(?:\.\d+)?)\s*(kg|g|ml|cl|l|litres?|liters?)\b/);
  if (!m) return null;
  const n = Number(m[1]), u = m[2];
  const base = u === 'kg' || u === 'l' || u.startsWith('lit') ? n * 1000 : u === 'cl' ? n * 10 : n;
  // g and ml stand in for each other (near enough for oil, milk, soy, vinegar, honey).
  return base;
}

export function fmtAmount(v, unit) {
  const r = (x) => (Math.round(x * 10) / 10).toLocaleString('en-GB');
  if (unit === 'g') return v >= 1000 ? `${r(v / 1000)} kg` : `${Math.round(v)} g`;
  if (unit === 'ml') return v >= 1000 ? `${r(v / 1000)} L` : `${Math.round(v)} ml`;
  const n = r(v);
  if (unit === 'tin') return `${n} tin${v === 1 ? '' : 's'}`;
  if (unit === 'pouch') return `${n} pouch${v === 1 ? '' : 'es'}`;
  return n;
}
