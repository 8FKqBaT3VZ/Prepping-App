# Prepping Supply Tracker — offline web app

Tracks food, water, kit and emergency cash on your phone: days of supply, expiry and rotation
dates, kit checks, and a calendar. Works with no signal once installed.
All data stays on the phone; nothing is sent anywhere except barcode lookups
to Open Food Facts.

## Put it on your iPhone

The camera and offline mode only work when the app is served over **https**,
so it needs a (free) web host. Any static host works; two simple options:

**Netlify Drop (no account set-up beyond sign-in)**
1. On a computer, go to https://app.netlify.com/drop
2. Drag this whole folder onto the page. You get an https address.

**GitHub Pages**
1. Create a new repository and upload the contents of this folder.
2. Settings › Pages › Deploy from branch › `main` / root. You get an
   `https://<you>.github.io/<repo>/` address.

Then on the iPhone:
1. Open the address in **Safari**.
2. Tap Share › **Add to Home Screen**.
3. Open it once from the Home Screen icon while you have signal, so every
   file is saved for offline use. Allow camera access the first time you scan.

The address is public but the app holds no data until you add it on your own
phone, and each phone keeps its own separate data.

## Backups

Settings › **Export CSV** saves everything as a spreadsheet (via the share
sheet, so you can save it to Files, email it or AirDrop it). **Import CSV**
reads it back: *Merge* updates matching items and adds new ones, *Replace*
swaps everything. Export regularly — clearing Safari website data, or iOS
removing data for a web app you have not opened in weeks, deletes it.

CSV columns: `id, type (food|water|kit|cash|aid), name, quantity, size, kcal_per_unit,
category, litres_each, kit, check_interval_months, date, location, barcode,
last_checked, notes, value_each, ingredient, ingredient_amount, inside, first_aid_kit`. For cash, `value_each` is in £ (e.g. quantity
10, value_each 20 for ten £20 notes); older files without it still import. Dates as YYYY-MM-DD or DD/MM/YYYY. Leave `id` blank for
new rows.

## First aid kits

A first aid kit is an equipment item, so a grab bag or car kit checklist shows
it as one line. Kit › **First aid kits** opens each one to list its contents
with quantities and expiry dates, which also appear on Home and in the
calendar. Equipment is treated as a first aid kit from its name ("First aid
kit", "IFAK"), or by setting it on the item. In the CSV, contents have type
`aid` and `inside` holds the first aid kit's id (or its name if unique, or
e.g. `First aid kit (Vehicle kit)`).

## Cash counts

Cash is counted every 3 months from the count date you set. Tick it on the
Cash screen, or in a kit check, to move it to the next date in that series.
Cash with no date gets one 3 months ahead.

## Days of food (meal plan)

Days of food come from the prepping meal plan in `meals.js`, not calories.
Each food item is matched to a meal-plan ingredient from its name (e.g.
"Tilda basmati rice" → Rice) and its amount is read from the pack size (e.g.
"1 kg bag"). Either can be overridden on the item, or set to "Not in the meal
plan". The app follows the 7-day rotation, three meals a day for the family of
four (scaled to the household size in Settings), using up stock until a day
can't be fully cooked. The Food screen shows what runs out first and what is
short for the target. Store-cupboard staples (salt, spices, garlic granules,
sugar, lemon juice) are listed but don't limit the count. Leftover-lunch days
count as chickpea salad, and the bean stew counts 300 g rice.

The Recipe Book (Settings › Recipe Book) holds every recipe's ingredients,
method and the rotation.

## Updating the app

Change the files, then bump `CACHE` in `sw.js` (e.g. `pst-v1.0.1`) and
re-upload. Phones pick up the new version the next time the app is opened
with signal (close and reopen it once more if it still shows the old one).

## Files

| File | Purpose |
|---|---|
| index.html, styles.css | App shell and look |
| app.js | Screens, storage, kit checks, calendar, settings |
| meals.js | Meal plan recipes, rotation and days-of-food maths |
| firstaid.js | What counts as a first aid kit, and its label |
| openfoodfacts.js | Barcode lookup, field mapping, on-device cache |
| scanner.js | Camera scanning wrapper |
| csv.js | CSV export / import with row-by-row validation |
| sw.js, manifest.webmanifest, icons/ | Offline support and Home Screen install |
| vendor/ | ZXing scanning library and its licences |

## Limits

- No push reminders: iPhone web apps cannot reliably schedule notifications
  without a server. Due and overdue items show on Home and in the calendar.
- Days of food only count items whose name matches a meal-plan ingredient (or that are set by hand) and that have a pack size.
- Calories are only as good as the Open Food Facts entry; check them, and
  expiry dates are always typed in from the pack.

## Credits

- Product data from **Open Food Facts** (https://world.openfoodfacts.org),
  available under the Open Database Licence (ODbL); contents under the
  Database Contents Licence; images under CC BY-SA.
- Barcode scanning by **ZXing for JS**: @zxing/browser (MIT) built on
  @zxing/library (Apache License 2.0). Licence texts are in `vendor/`.
