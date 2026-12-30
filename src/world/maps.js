// The places you can fly. `id` picks the relief in terrain.js and the colours in the shaders; the rest shapes the town, sea and weather.
export const MAPS = {
  bay: { id: 0, name: 'Kestrel Bay', note: 'Home. A big harbor city under snowy mountains, with a long red bridge.', town: 1850, core: 1, seed: 20261, bridge: true, cut: 1, sea: [0.006, 0.045, 0.058], haze: [1, 1, 1, 1], cover: 0, hour: 15.8, start: [-700, 4300, 7, 520] },
  jade: { id: 1, name: 'Jade Islands', note: 'Steep green rock towers rising straight out of a warm, shallow sea.', town: 1150, core: 0.5, seed: 411, cut: 0.35, sea: [0.006, 0.092, 0.088], haze: [0.97, 1.02, 1, 1.35], cover: 0.02, hour: 9.2, start: [300, 5200, 0, 620] },
  highlands: { id: 2, name: 'Autumn Highlands', note: 'Golden forests, long lakes and high peaks around a small lakeside town.', town: 1000, core: 0.35, seed: 902, cut: 1, sea: [0.007, 0.034, 0.045], haze: [1.03, 1, 0.96, 1.05], cover: -0.03, hour: 16.6, start: [200, 5000, 0, 900] },
  ember: { id: 3, name: 'Ember Isle', note: 'A live volcano. Black rock, rivers of lava and falling ash.', town: 1050, core: 0.45, seed: 77, cut: 0.9, sea: [0.007, 0.030, 0.040], haze: [1.06, 0.92, 0.85, 1.7], cover: 0.03, hour: 17.5, fall: 'ash', plume: [-300, 2950, -7900], start: [500, 4800, -4, 700] },
  frost: { id: 4, name: 'Frost Sound', note: 'Frozen fjords, drifting ice and snow in the air.', town: 900, core: 0.3, seed: 1313, cut: 1, sea: [0.008, 0.032, 0.042], haze: [0.97, 1.01, 1.05, 1.6], cover: 0.02, hour: 11, fall: 'snow', start: [-300, 5000, 3, 700] },
  canyon: { id: 5, name: 'Red Canyon', note: 'Deep river gorges cut through banded red rock, with a desert town in the middle.', town: 1300, core: 0.75, seed: 5150, cut: 0.55, sea: [0.020, 0.070, 0.055], haze: [1.12, 0.98, 0.84, 1.25], cover: -0.12, hour: 16.9, start: [0, 5400, 0, 900] },
};
// The look of each place. mist: [density, height]; swell: wave strength; cloud: [base, top, thickness] and tint; ground: colour the land throws back up;
// dust: what explosions kick up; beam: strength of light shafts; grade: shadow tint, highlight tint, colour strength; lens: 1 frost, 2 heat; humid: vapor; trail: contrail height
const LOOK = {
  bay: { mist: [0.00007, 90], swell: 1, cloud: [1500, 3300, 1], tint: [1, 1, 1], ground: [0.10, 0.16, 0.20], dust: [0.60, 0.51, 0.41], beam: 1, grade: [[0.94, 1, 1.06], [1.04, 1, 0.95], 1.24], lens: 0, humid: 1, trail: 4600 },
  jade: { mist: [0.00020, 75], swell: 0.62, cloud: [1250, 4300, 1.12], tint: [1, 1, 1], ground: [0.10, 0.34, 0.32], dust: [0.52, 0.50, 0.40], beam: 1.7, grade: [[0.90, 1.03, 1.04], [1.05, 1.02, 0.93], 1.32], lens: 0, humid: 1.45, trail: 4600, fall: 'petals', paint: { base: '#7f9c99', dark: '#2c5a5b', mid: '#507b79', accent: '#f0b429' } },
  highlands: { mist: [0.00019, 55], swell: 0.30, cloud: [1750, 2950, 0.9], tint: [1.02, 1, 0.97], ground: [0.26, 0.19, 0.09], dust: [0.44, 0.33, 0.21], beam: 1.9, grade: [[0.97, 0.98, 1.05], [1.09, 1, 0.88], 1.32], lens: 0, humid: 1.1, trail: 3800, fall: 'leaves', paint: { base: '#918c6b', dark: '#46482f', mid: '#6c6a47', accent: '#e8501f' } },
  ember: { mist: [0.00015, 130], swell: 1.12, cloud: [1900, 3700, 1.15], tint: [0.50, 0.43, 0.41], ground: [0.17, 0.115, 0.095], dust: [0.20, 0.18, 0.17], beam: 1.5, grade: [[0.99, 0.94, 1.06], [1.12, 0.97, 0.84], 1.26], lens: 2, humid: 0.8, trail: 5200, paint: { base: '#5d5856', dark: '#1f1d1e', mid: '#3a3636', accent: '#ff6a1a', ink: '#e8ddd0' } },
  frost: { mist: [0.00022, 80], swell: 0.55, cloud: [1150, 2500, 1.05], tint: [0.93, 0.97, 1.03], ground: [0.46, 0.53, 0.60], dust: [0.82, 0.87, 0.93], beam: 1.3, grade: [[0.89, 1, 1.13], [1, 1.01, 1.03], 1.12], lens: 1, humid: 1.5, trail: 500, paint: { base: '#e2e8eb', dark: '#7f9cb2', mid: '#b4c6d2', accent: '#1f7fd0' } },
  canyon: { mist: [0.00006, 170], swell: 0.34, cloud: [2300, 3600, 0.95], tint: [1.04, 0.99, 0.93], ground: [0.44, 0.22, 0.12], dust: [0.66, 0.37, 0.21], beam: 1.4, grade: [[1, 0.95, 1.03], [1.10, 1, 0.86], 1.32], lens: 2, humid: 0.45, trail: 6500, fall: 'sand', paint: { base: '#cbaa80', dark: '#7f5237', mid: '#a67c56', accent: '#12867f' } },
};
for (const k in MAPS) Object.assign(MAPS[k], LOOK[k], MAPS[k].fall ? { fall: MAPS[k].fall } : {});

// Every map has four areas: the same kind of country with other islands, valleys and another town. Their keys are the map's name plus nothing, b, c or d.
const AREAS = {
  bay: ['Kestrel City', 'Lantern Point', 'Old Harbor', 'Gull Sands'], jade: ['Jade Town', 'Twin Sisters', 'Pearl Channel', 'Monkey Teeth'], highlands: ['Amberlake', 'Copperwood', 'Stag Water', 'Harvest Pass'],
  ember: ['Cinder Port', 'Black Shore', 'Furnace Bay', 'Ashfall'], frost: ['Northwatch', 'Broken Ice', 'Whitefang Fjord', 'Silent Sound'], canyon: ['Redrock', 'Snake River', 'Coyote Mesa', 'Painted Gorge'],
};
const TURNS = [0, 1.15, -1.1, 0.5]; // radians the mountains are swung round the town, per area
const TOWN = [1, 0.86, 1.1, 0.74], CORE = [1, 0.7, 1.2, 0.5], AIR = [0, -0.05, 0.05, -0.02], made = {};
export const areaKey = (id, n) => id + ['', 'b', 'c', 'd'][n & 3], baseOf = (key) => (Object.hasOwn(MAPS, key) ? key : key.slice(0, -1)), areaOf = (key) => (Object.hasOwn(MAPS, key) ? 0 : ' bcd'.indexOf(key.at(-1)));
/** A usable key, whatever a save contains. */
export const mapOf = (key) => { const k = typeof key === 'string' ? key : ''; return Object.hasOwn(MAPS, k) || (Object.hasOwn(MAPS, k.slice(0, -1)) && 'bcd'.includes(k.at(-1))) ? k : 'bay'; };
export const areaNames = (id) => AREAS[id];
/** Everything about one area of one map. */
export function place(key) {
  key = mapOf(key); if (made[key]) return made[key]; const base = baseOf(key), n = areaOf(key), M = MAPS[base], turn = [0, 3, 4].includes(M.id) ? TURNS[n] : 0, c = Math.cos(turn), s = Math.sin(turn);
  const plume = M.plume && [c * M.plume[0] - s * (M.plume[2] + 700), M.plume[1], -700 + s * M.plume[0] + c * (M.plume[2] + 700)]; // the crater turns with its mountain
  return (made[key] = { ...M, turn, plume, key, base, area: n, areaName: AREAS[base][n], town: M.bridge ? M.town : Math.round(M.town * TOWN[n]), core: M.core * CORE[n], seed: M.seed + n * 97, cover: M.cover + AIR[n] });
}
