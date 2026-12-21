/**
 * First aid kits. A first aid kit is an ordinary equipment item (type "kit"),
 * so it shows as one line in a grab bag or car kit. Its detailed contents are
 * separate items of type "aid" whose `inside` is the first aid kit's id.
 */

const NAME = /\bfirst[\s-]?aid\s*(kit|pouch|bag|box|pack|case)|\bfirst[\s-]?aid\s*$|\b(ifak|fak)\b|\btrauma\s*(kit|pouch|bag|pack)\b/i;

/** `firstAid` is 'yes' or 'no' when set by hand; blank means go by the name. */
export const isFirstAidKit = (i) => i.type === 'kit' && (i.firstAid === 'yes' || (i.firstAid !== 'no' && NAME.test(i.name || '')));

/** Two kits are often both called "First aid kit", so say where each one is. */
export const firstAidLabel = (i) => { const where = i.kit && i.kit !== 'Other' ? i.kit : i.location; return where ? `${i.name} (${where})` : i.name; };
