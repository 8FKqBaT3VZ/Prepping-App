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
last_checked, notes, value_each, ingredient, ingredient_amount, inside, first_aid_kit, battery,
battery_count, spare, charge_months, charge_date, match, status, portable, target_hours, people`. For cash, `value_each` is in £ (e.g. quantity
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

## Kit lists: what's missing

Each kit and first aid kit can have a "should contain" list. Open a kit,
pick a suggested list (car winter kit, adult grab bag, child's bag, house
power-cut kit, full or personal first aid kit; all in `templates.js`) and
tap **Load**. Each line is ticked off by matching the names of what's logged
in that kit, so "Folding Entrenching Tool" counts as the folding shovel.
Every item counts towards one line only, and expired items don't count. Tap
the circle-slash on a line that doesn't apply, or add your own line with
optional match words (comma-separated; `-word` rules a word out, e.g.
`blanket, -space`). Missing lines go on the shopping list. In the CSV, list
lines have type `target` (with `kit`, or `inside` for a first aid kit) and
use the `match` and `status` (`skip`) columns.

## Shopping list

Home › **Shopping list** gathers: missing kit-list lines, meal-plan
ingredients short of the days target, water short of the target, spare
batteries short of one set per device, and expired food and first aid
items. Tick things as you buy them, and share the list (Messages, Notes)
with the share button.

## Days of supply per kit

Grab bags and the car kit go with you, so their food and water are not
counted in days at home. Each kit shows its own hours of supply for the
household instead, against a target (24 h for a car kit and 72 h for a grab
bag by default). A grab bag counts for 1 person and anything else for the whole household; change it in the kit's settings. "Goes with you" is guessed from the kit's name and can be
changed in the kit's settings. Kit settings are saved as `kitinfo` rows in
the CSV (`portable`, `target_hours`, `people`, and `check_interval_months`/`date` for
the size check).

Expired food never counts towards days of supply. The Food screen says what
was left out and why.

## Batteries and charging

Set a battery type on any equipment (AA, AAA, … or Rechargeable) and how
many it takes. Kit › **Batteries & charging** shows spare cells against one
full set per device, the devices themselves, and a charging list for
rechargeable kit with a reminder every 1, 3 or 6 months (on Home and in the
calendar). Types not set yet are guessed from the item's details or notes
(e.g. "2 x AA Batteries") and can be saved in one tap. Log spares as an
equipment item marked "Spare battery stock", quantity = number of cells.

## Children's size check

In a child's bag, Kit settings › **Children's clothes and nappy sizes** sets
a reminder every 3 or 6 months. Tap **Sizes checked** to move it on.

## Tidy names and backups

Kit and location names are suggested as you type, and a name that differs
only in capitals or spacing is saved with the existing spelling. Settings ›
**Tidy names** merges any that already differ, and a kit's settings can
rename it or merge it into another kit. Home shows a reminder to export a
backup when there has never been one, or the last was over 30 days ago.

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
| templates.js | Suggested kit lists from the household plan |
| gaps.js | Kit-list matching, battery guesses, portable kits |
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
