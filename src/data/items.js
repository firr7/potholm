// Everything you can carry, buy or place. Prices live here and nowhere else (money unit: marks, "mk").
export const START_MONEY = 20;
export const DELIVERY_FEE = 0.12,
  DELIVERY_MIN = 12; // share of the price, and the least a delivery costs
export const RESALE = 0.5;
export const FUEL_PRICE = 1.4; // per litre
export const SERVICE = { repair: 160, wash: 8, paint: 90, towHome: 25 };
export const TESTDRIVE = 180; // seconds

// size = [w, h, d] in metres. kg matters: heavy things slow you down and weigh on the car.
const T = (n, shop, price, size, kg, o) => ({ n, shop, price, size, kg, ...o });
export const ITEMS = {
  // --- tools. tier changes how the work feels, see game/jobs.js
  hatchet: T('Rusty hatchet', 'hardware', 38, [0.12, 0.07, 0.42], 1.2, {
    tool: 'axe',
    tier: 1,
    pocket: true,
    d: 'Ten good swings per tree. Builds character.',
  }),
  axe: T('Felling axe', 'hardware', 145, [0.2, 0.08, 0.8], 2.4, {
    tool: 'axe',
    tier: 2,
    pocket: true,
    d: 'Bites deep: four swings and it is timber.',
  }),
  chainsaw: T('Growler chainsaw', 'hardware', 620, [0.24, 0.28, 0.8], 6, {
    tool: 'axe',
    tier: 3,
    pocket: true,
    d: 'Hold and lean in. Seconds per tree, all of them loud.',
  }),
  mower1: T('Hand reel mower', 'garden', 65, [0.5, 1.0, 1.1], 11, {
    tool: 'mower',
    tier: 1,
    d: 'Narrow, quiet, and it bogs down in long grass.',
  }),
  mower2: T('Petrol mower', 'garden', 290, [0.62, 1.0, 1.3], 26, {
    tool: 'mower',
    tier: 2,
    d: 'Wider deck, does not care how long the grass is.',
  }),
  mower3: T('Stallion self-drive mower', 'garden', 780, [1.0, 1.05, 1.5], 44, {
    tool: 'mower',
    tier: 3,
    d: 'A metre wide and it drags you along. Hold on.',
  }),
  rod1: T('Bamboo pole', 'hardware', 30, [0.06, 0.06, 1.7], 0.5, {
    tool: 'rod',
    tier: 1,
    pocket: true,
    d: 'Short cast, thin line. Perch weather.',
  }),
  rod2: T('Spinning rod', 'hardware', 170, [0.07, 0.08, 1.5], 0.6, {
    tool: 'rod',
    tier: 2,
    pocket: true,
    d: 'A proper reel: casts further, forgives more.',
  }),
  rod3: T('Carbon rod', 'hardware', 460, [0.07, 0.08, 1.8], 0.5, {
    tool: 'rod',
    tier: 3,
    pocket: true,
    d: 'Reaches the deep water where the pike live.',
  }),
  spanner1: T('Spanner set', 'hardware', 34, [0.3, 0.05, 0.16], 1.6, {
    tool: 'spanner',
    tier: 1,
    pocket: true,
    d: 'For anything with a bolt under the bonnet.',
  }),
  spanner2: T('Ratchet set', 'hardware', 120, [0.36, 0.07, 0.2], 2.4, {
    tool: 'spanner',
    tier: 2,
    pocket: true,
    d: 'One click per bolt instead of three.',
  }),
  torch: T('Torch', 'hardware', 14, [0.06, 0.06, 0.2], 0.3, {
    tool: 'torch',
    tier: 1,
    pocket: true,
    d: 'Press L on foot. The nights are properly dark.',
  }),
  sponge: T('Bucket and sponge', 'hardware', 12, [0.3, 0.3, 0.3], 1.5, {
    tool: 'sponge',
    tier: 1,
    pocket: true,
    d: 'Scrub the car yourself and save the wash money.',
  }),
  taxisign: T('Taxi roof sign', 'depot', 130, [0.5, 0.16, 0.18], 2, {
    d: 'Click a four-door car with it. Then find people waiting at taxi stops.',
  }),
  jerrycan: T('Jerrycan', 'fuel', 18, [0.18, 0.42, 0.32], 3, {
    d: 'Holds 15 litres. Fill it at the pump, pour it into any car.',
    fuel: 15,
  }),
  // --- car parts
  battery: T('Car battery', 'fuel', 58, [0.18, 0.19, 0.25], 14, {
    part: 'battery',
    d: 'Cranks strongly when new, clicks sadly when not.',
  }),
  oilcan: T('Engine oil', 'fuel', 22, [0.2, 0.28, 0.12], 4, { part: 'oil', d: 'One can fills the engine.' }),
  coolantcan: T('Coolant', 'fuel', 16, [0.2, 0.28, 0.12], 4, {
    part: 'coolant',
    d: 'Keeps the needle out of the red.',
  }),
  plugs: T('Spark plugs', 'fuel', 26, [0.16, 0.06, 0.1], 0.4, { part: 'plugs', d: 'Set of four. Cures the hiccups.' }),
  belt: T('Fan belt', 'fuel', 18, [0.3, 0.05, 0.3], 0.3, { part: 'belt', d: 'Stops the squealing.' }),
  // --- job goods
  parcel_s: T('Small parcel', null, 0, [0.3, 0.2, 0.24], 2, {}),
  parcel_m: T('Parcel', null, 0, [0.46, 0.34, 0.36], 6, {}),
  parcel_l: T('Big parcel', null, 0, [0.7, 0.5, 0.5], 14, {}),
  log: T('Birch log', null, 9, [0.26, 0.26, 1.1], 18, { wood: 1 }),
  firewood: T('Split firewood', null, 7, [0.34, 0.24, 0.42], 7, { wood: 0.6 }),
  scrap_tyre: T('Old tyre', null, 5, [0.6, 0.2, 0.6], 8, { scrap: 1 }),
  scrap_pipe: T('Copper pipes', null, 14, [0.16, 0.16, 1.1], 7, { scrap: 1 }),
  scrap_radiator: T('Radiator', null, 11, [0.7, 0.5, 0.12], 12, { scrap: 1 }),
  scrap_washer: T('Dead washing machine', null, 24, [0.6, 0.82, 0.58], 42, { scrap: 1 }),
  scrap_engine: T('Seized engine', null, 34, [0.55, 0.5, 0.7], 60, { scrap: 1 }),
  scrap_barrel: T('Rusty barrel', null, 9, [0.56, 0.85, 0.56], 16, { scrap: 1 }),
  scrap_bike: T('Bent bicycle', null, 12, [0.3, 0.9, 1.6], 13, { scrap: 1 }),
  fish_perch: T('Perch', null, 6, [0.07, 0.1, 0.3], 0.6, { fish: [0.3, 1.1], pull: 0.7 }),
  fish_roach: T('Roach', null, 4, [0.06, 0.09, 0.26], 0.4, { fish: [0.2, 0.8], pull: 0.5 }),
  fish_bream: T('Bream', null, 5, [0.08, 0.2, 0.44], 1.8, { fish: [0.8, 3], pull: 0.9 }),
  fish_pike: T('Pike', null, 7, [0.12, 0.16, 0.8], 4, { fish: [2, 8], pull: 1.35 }),
  fish_boot: T('Old boot', null, 1, [0.12, 0.26, 0.3], 1, { fish: [1, 1], pull: 0.35 }),
  box: T('Flat-pack box', null, 0, [0.7, 0.5, 0.5], 14, { box: true }),
};

// --- furniture. f: what it does. top: things can stand on it. wall: hangs on walls. small: may stand on other things
const F = (n, price, size, o = {}) => ({ n, price, size, shop: 'furniture', ...o });
const Y = (n, price, size, o = {}) => ({ n, price, size, shop: 'garden', out: true, ...o });
export const FURN = {
  mattress: F('Stained mattress', 15, [0.95, 0.2, 1.95], { f: 'bed' }),
  bed: F('Pine double bed', 160, [1.5, 0.9, 2.1], { f: 'bed' }),
  sofa: F('Brown sofa', 120, [1.9, 0.82, 0.85], { f: 'seat' }),
  sofa2: F('Mustard corner sofa', 290, [2.2, 0.8, 1.6], { f: 'seat' }),
  armchair: F('Smoking chair', 75, [0.85, 0.95, 0.85], { f: 'seat' }),
  coffeetable: F('Coffee table', 40, [1.1, 0.42, 0.6], { top: true }),
  dining: F('Dining table', 85, [1.5, 0.75, 0.85], { top: true }),
  chair: F('Kitchen chair', 18, [0.44, 0.9, 0.46], { f: 'seat' }),
  stool: F('Milking stool', 9, [0.36, 0.42, 0.36], { f: 'seat' }),
  desk: F('School desk', 48, [1.2, 0.75, 0.6], { top: true }),
  bookshelf: F('Bookshelf', 65, [0.9, 1.85, 0.3], { top: true }),
  wardrobe: F('Wardrobe', 110, [1.2, 1.95, 0.6], {}),
  dresser: F('Chest of drawers', 70, [0.9, 0.85, 0.45], { top: true }),
  counter: F('Kitchen counter', 60, [1.2, 0.9, 0.6], { top: true }),
  sink: F('Sink unit', 85, [1.0, 0.92, 0.6], {}),
  fridge: F('Humming fridge', 140, [0.62, 1.45, 0.62], { f: 'fridge', top: true }),
  stove: F('Cooker', 125, [0.6, 0.9, 0.6], {}),
  washer: F('Washing machine', 150, [0.6, 0.85, 0.6], { top: true }),
  tv: F('Colour TV', 210, [0.72, 0.56, 0.46], { f: 'tv', small: true }),
  radio: F('Valve radio', 45, [0.48, 0.3, 0.22], { f: 'radio', small: true }),
  clock: F('Kitchen clock', 16, [0.34, 0.34, 0.06], { wall: true }),
  lamp: F('Standard lamp', 35, [0.42, 1.6, 0.42], { f: 'lamp', lh: 1.4 }),
  tablelamp: F('Table lamp', 22, [0.28, 0.44, 0.28], { f: 'lamp', small: true, lh: 0.34 }),
  walllamp: F('Wall lamp', 26, [0.2, 0.26, 0.2], { f: 'lamp', wall: true, lh: 0.1 }),
  rug: F('Woven rug', 38, [2.0, 0.02, 1.4], { flat: true }),
  rug2: F('Runner', 24, [0.8, 0.02, 2.4], { flat: true }),
  painting: F('Landscape in oils', 55, [0.9, 0.7, 0.05], { wall: true }),
  mirror: F('Hall mirror', 30, [0.5, 1.0, 0.05], { wall: true }),
  antlers: F('Antlers', 60, [0.8, 0.6, 0.3], { wall: true }),
  plant: F('Rubber plant', 28, [0.5, 1.2, 0.5], { small: true }),
  coatrack: F('Coat rack', 20, [0.5, 1.75, 0.5], {}),
  bathtub: F('Enamel bath', 130, [0.75, 0.58, 1.6], {}),
  toilet: F('Toilet', 60, [0.4, 0.78, 0.68], { f: 'seat' }),
  woodstove: F('Iron stove', 180, [0.55, 1.9, 0.5], { f: 'fire', lh: 0.4 }),
  dartboard: F('Dartboard', 25, [0.5, 0.5, 0.06], { wall: true }),
  // garden
  gnome: Y('Garden gnome', 14, [0.26, 0.5, 0.26], { small: true }),
  flamingo: Y('Tin flamingo', 18, [0.24, 0.9, 0.5]),
  bench: Y('Garden bench', 48, [1.5, 0.82, 0.6], { f: 'seat' }),
  gtable: Y('Garden table', 42, [1.1, 0.72, 1.1], { top: true }),
  gchair: Y('Deck chair', 22, [0.6, 0.9, 0.9], { f: 'seat' }),
  parasol: Y('Parasol', 36, [2.2, 2.4, 2.2]),
  bbq: Y('Barrel barbecue', 90, [1.0, 1.05, 0.6], { f: 'bbq', lh: 0.95 }),
  fence: Y('Picket fence', 12, [2.0, 0.95, 0.08], { snap: 2 }),
  hedge: Y('Box hedge', 20, [1.6, 1.1, 0.6]),
  flowerbed: Y('Flower bed', 24, [1.8, 0.4, 0.8]),
  flowerpot: Y('Geranium pot', 9, [0.36, 0.5, 0.36], { small: true }),
  birdhouse: Y('Birdhouse', 16, [0.3, 1.9, 0.3]),
  lantern: Y('Garden lantern', 28, [0.26, 1.2, 0.26], { f: 'lamp', lh: 1.05 }),
  appletree: Y('Apple tree', 58, [2.4, 3.2, 2.4]),
  sapling: Y('Spruce sapling', 25, [1.1, 1.9, 1.1]),
  firepit: Y('Fire pit', 40, [1.1, 0.35, 1.1], { f: 'fire', lh: 0.5 }),
  woodpile: Y('Log store', 34, [1.7, 1.2, 0.6]),
  pond: Y('Goldfish pond', 95, [2.4, 0.24, 1.8]),
  scarecrow: Y('Scarecrow', 26, [1.4, 1.8, 0.3]),
  path: Y('Stepping stones', 8, [0.8, 0.04, 1.6], { flat: true }),
  pool: Y('Paddling pool', 45, [2.2, 0.35, 2.2]),
  hammock: Y('Hammock', 65, [2.8, 1.3, 0.9], { f: 'seat' }),
};
export const furnKg = (d) => {
  const s = FURN[d].size;
  return Math.round(Math.min(45, 4 + s[0] * s[1] * s[2] * 34));
};
/** Shipping box for a piece of furniture: real enough to need a boot. */
export const boxSize = (d) => {
  const s = FURN[d].size,
    v = Math.cbrt(Math.max(0.012, s[0] * s[1] * s[2]) * 0.4),
    l = Math.min(1.5, Math.max(...s) * 0.66, v * 2.6);
  const a = Math.max(0.24, Math.min(0.8, Math.sqrt((v * v * v) / l) * 1.08));
  return [Math.max(a, 0.26), Math.max(0.2, a * 0.82), Math.max(0.3, l)];
};
export const itemSize = (it) => (it.d === 'box' ? boxSize(it.v) : ITEMS[it.d].size);
export const itemKg = (it) => (it.d === 'box' ? furnKg(it.v) : ITEMS[it.d].kg);
export const itemName = (it) =>
  it.d === 'box'
    ? `Box: ${FURN[it.v].n}`
    : it.kg
      ? `${it.gr ? 'Grilled ' + ITEMS[it.d].n.toLowerCase() : ITEMS[it.d].n}, ${it.kg} kg`
      : ITEMS[it.d].n;
export const SHOPS = {
  hardware: { name: 'Nut & Bolt Hardware', hi: 'If it has a handle, we have it.' },
  furniture: { name: 'Second Sofa Furniture', hi: 'All of it has been sat on. Professionally.' },
  garden: { name: 'Green Thumb Garden Centre', hi: 'Everything grows if you ignore it properly.' },
  fuel: { name: 'Halfway Fuel & Repair', hi: 'Fuel, parts, and a man called Osk.' },
  depot: { name: 'Potholm Depot', hi: 'Parcels go out, people come in.' },
};
export const stockOf = (shop) =>
  [...Object.entries(ITEMS), ...Object.entries(FURN)].filter(([, d]) => d.shop === shop).map(([k]) => k);
export const priceOf = (k) => (ITEMS[k] ?? FURN[k]).price;
