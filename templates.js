/**
 * Suggested "should contain" lists for kits, taken from the household
 * emergency plan's kit lists. Each line is [name, quantity, match words].
 *
 * Match words: comma-separated phrases. An item counts towards the line if
 * any phrase matches its name (every word in the phrase must start a word in
 * the name). A phrase starting with "-" rules an item out, e.g.
 * "blanket, -space" counts a fleece blanket but not a space blanket. "=spare"
 * counts items marked as spare battery stock, "=food" any food item. Blank match words mean "use the
 * line's name".
 */

export const TEMPLATES = {
  car: {
    name: 'Car kit (winter)',
    lines: [
      ['Ice scraper', 1, 'scraper'],
      ['De-icer', 1, 'de-icer, deicer, de icer'],
      ['Torch', 1, 'torch, lantern, -bit'],
      ['Spare batteries', 1, '=spare, battery, batteries, -jump, -bank'],
      ['Hi-vis vest', 2, 'hi-vis, hi vis, high vis, hivis, high-vis'],
      ['Warning triangle', 1, 'warning triangle, triangle, -bandage'],
      ['Blanket or sleeping bag', 4, 'blanket, sleeping bag, woobie, -space, -foil, -emergency'],
      ['Foil blankets', 4, 'space blanket, foil blanket, emergency blanket'],
      ['Warm layer', 2, 'jacket, fleece, jumper, coat, warm layer, insulated'],
      ['Hat', 2, 'hat, beanie'],
      ['Warm gloves', 2, 'warm glove, winter glove, thermal glove, fleece glove, -mechanix, -disposable, -vinyl, -nitrile'],
      ['Boots', 2, 'boot'],
      ['Folding shovel', 1, 'shovel, spade, entrenching'],
      ['Grit or traction aid', 1, 'grit, sand, cat litter, traction, snow sock, snow chain'],
      ['Tow rope', 1, 'tow rope, tow strap, towrope, tow-rope'],
      ['Jump starter or leads', 1, 'jump'],
      ['Tyre inflator', 1, 'inflator, compressor, tyre pump'],
      ['Power bank', 1, 'power bank, powerbank'],
      ['Phone charging cable', 1, 'cable, 12v'],
      ['First aid kit', 1, 'first aid'],
      ['Belt cutter / window breaker', 1, 'belt cutter, window breaker, window hammer'],
      ['Winter screenwash', 1, 'screenwash, screen wash'],
      ['Hand warmers', 1, 'hand warmer'],
      ['Sunglasses', 1, 'sunglasses'],
      ['Road atlas or paper map', 1, 'atlas, road map, paper map'],
      ['Stove for hot drinks', 1, 'stove, burner']
    ]
  },
  grab: {
    name: 'Adult grab bag',
    lines: [
      ['Torch or head torch', 1, 'torch, -bit'],
      ['Spare batteries', 1, '=spare, battery, batteries, -bank'],
      ['Radio', 1, 'radio, uv-k5, uv-5k, uv-5r, quansheng, quangsheng, baofeng'],
      ['Mesh node', 1, 'heltec, node, meshtastic, t-beam'],
      ['Power bank and cable', 1, 'power bank, powerbank'],
      ['First aid kit', 1, 'first aid'],
      ['Trauma dressing', 1, 'ecb, emergency care bandage, israeli, trauma dressing, emergency bandage, ambulance dressing'],
      ['Personal medication', 1, 'medication, prescription, medicine'],
      ['Water bottle', 1, 'water, bottle'],
      ['Water purification', 1, 'puritab, purification, purifier, filter, millbank'],
      ['Food (3 days)', 1, '=food'],
      ['Warm layer', 1, 'jacket, fleece, jumper, coat, warm layer'],
      ['Waterproof', 1, 'waterproof, poncho, rain'],
      ['Foil blanket', 1, 'space blanket, foil blanket, emergency blanket'],
      ['Documents pouch', 1, 'document, passport, certificate'],
      ['Cash', 1, 'cash, notes, coins'],
      ['Notebook and pen', 1, 'notebook, notepad, note pad, pen, pencil'],
      ['Knife or multitool', 1, 'knife, multitool, multi-tool, leatherman, gerber'],
      ['Whistle', 1, 'whistle'],
      ['Masks (FFP2/FFP3)', 2, 'mask, ffp'],
      ['Hygiene and wipes', 1, 'wipes, hygiene, toothbrush, sanitiser']
    ]
  },
  child: {
    name: "Child's bag",
    lines: [
      ['Nappies', 6, 'nappy, nappies, pull-up, pull up'],
      ['Wipes', 1, 'wipes'],
      ['Change of clothes', 2, 'clothes, outfit, sleepsuit, vest, trousers, top, leggings'],
      ['Warm layer and hat', 1, 'fleece, jumper, hat, coat, jacket'],
      ['Snacks', 4, '=food'],
      ['Cup or bottle', 1, 'cup, beaker, sippy, bottle, -water'],
      ['Comfort toy', 1, 'toy, teddy, comforter, bunny'],
      ['Hygiene pack', 1, 'hygiene, nappy bag, cream']
    ]
  },
  firstaid: {
    name: 'First aid kit (full)',
    lines: [
      ['Plasters', 20, 'plaster, band aid, bandaid, adhesive bandage, bandages adhesive, fabric bandage'],
      ['Sterile dressings', 4, 'dressing, non-adherent, gauze, pad, -eye'],
      ['Large trauma dressing', 1, 'trauma dressing, ambulance dressing, israeli, ecb, emergency care bandage, emergency bandage, haemostatic, celox, abdominal'],
      ['Crepe or conforming bandage', 2, 'crepe, conforming, elastic bandage, roller bandage'],
      ['Triangular bandage', 1, 'triangular'],
      ['Tape', 1, 'tape'],
      ['Gloves', 2, 'glove'],
      ['Shears or scissors', 1, 'shears, scissors'],
      ['Tweezers', 1, 'tweezers'],
      ['Antiseptic wipes', 10, 'antiseptic, alcohol, cleansing, wipe'],
      ['Burn gel or dressing', 1, 'burn'],
      ['Eye wash', 1, 'eye wash, eyewash, saline'],
      ['Foil blanket', 1, 'space blanket, foil blanket, emergency blanket'],
      ['Thermometer', 1, 'thermometer'],
      ["Children's paracetamol", 1, 'calpol, infant paracetamol, children paracetamol, childrens paracetamol, paracetamol suspension'],
      ["Children's ibuprofen", 1, 'calprofen, children ibuprofen, childrens ibuprofen, infant ibuprofen, nurofen for children, ibuprofen suspension'],
      ['Adult paracetamol', 1, 'paracetamol, -calpol, -infant, -children, -childrens, -suspension'],
      ['Adult ibuprofen', 1, 'ibuprofen, -calprofen, -infant, -children, -childrens, -suspension'],
      ['Antihistamine', 1, 'antihistamine, cetirizine, loratadine, piriton, chlorphenamine, piriteze'],
      ['Rehydration sachets', 1, 'rehydration, dioralyte, electrolade'],
      ['CPR face shield', 1, 'mouth shield, face shield, cpr']
    ]
  },
  personal: {
    name: 'First aid kit (personal)',
    lines: [
      ['Plasters', 10, 'plaster, band aid, bandaid, adhesive bandage, fabric bandage'],
      ['Sterile dressing', 2, 'dressing, gauze, pad, -eye'],
      ['Trauma dressing', 1, 'trauma dressing, ambulance dressing, israeli, ecb, emergency care bandage, emergency bandage, haemostatic, celox'],
      ['Tape', 1, 'tape'],
      ['Gloves', 2, 'glove'],
      ['Antiseptic wipes', 5, 'antiseptic, alcohol, cleansing, wipe'],
      ['Painkillers', 1, 'paracetamol, ibuprofen'],
      ['Foil blanket', 1, 'space blanket, foil blanket, emergency blanket']
    ]
  },
  house: {
    name: 'House (power cut)',
    lines: [
      ['Torches', 2, 'torch, -bit'],
      ['Lanterns', 2, 'lantern'],
      ['Spare batteries', 1, '=spare, battery, batteries, -jump, -bank'],
      ['FM radio (battery or wind-up)', 1, 'fm radio, wind-up radio, wind up radio, dab radio, roberts, -uv, -baofeng, -quansheng, -quangsheng'],
      ['Camping stove', 1, 'stove, burner'],
      ['Gas canisters', 2, 'gas canister, gas cartridge, canister, cartridge'],
      ['Matches or lighter', 1, 'matches, lighter'],
      ['Battery CO alarm', 1, 'co alarm, carbon monoxide'],
      ['Fire blanket', 1, 'fire blanket'],
      ['Sleeping bags', 4, 'sleeping bag'],
      ['Hot-water bottles', 2, 'hot water bottle, hot-water bottle'],
      ['Power station', 1, 'power station, ecoflow, delta, river, anker, solix'],
      ['Water purification', 1, 'puritab, purification, purifier, filter, millbank'],
      ['Bin bags', 1, 'bin bag, refuse sack'],
      ['Toilet bags or bucket', 1, 'toilet, bucket'],
      ['Hand sanitiser', 1, 'sanitiser, sanitizer'],
      ['Masks (FFP2/FFP3)', 4, 'mask, ffp'],
      ['Duct tape', 1, 'duct tape']
    ]
  }
};

/** Best template to suggest for a kit, from its name. */
export function suggestTemplate(kitName, isFirstAid = false) {
  const n = String(kitName || '').toLowerCase();
  if (isFirstAid) return /personal|mini|ifak|pouch/.test(n) ? 'personal' : 'firstaid';
  if (/car|vehicle|van/.test(n)) return 'car';
  if (/child|kid|baby|toddler/.test(n)) return 'child';
  if (/grab|bag|go\b|bug/.test(n)) return 'grab';
  if (/house|home/.test(n)) return 'house';
  return '';
}
