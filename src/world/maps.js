// The places you can fly. `id` picks the relief in terrain.js and the colours in the shaders; the rest shapes the town, sea and weather.
export const MAPS = {
  bay: { id: 0, name: 'Kestrel Bay', note: 'Home. A big harbor city under snowy mountains, with a long red bridge.', town: 1850, core: 1, seed: 20261, bridge: true, cut: 1, sea: [0.006, 0.045, 0.058], haze: [1, 1, 1, 1], cover: 0, hour: 15.8, start: [-700, 4300, 7, 520] },
  jade: { id: 1, name: 'Jade Islands', note: 'Steep green rock towers rising straight out of a warm, shallow sea.', town: 1150, core: 0.5, seed: 411, cut: 0.35, sea: [0.006, 0.092, 0.088], haze: [0.97, 1.02, 1, 1.35], cover: 0.02, hour: 9.2, start: [300, 5200, 0, 620] },
  highlands: { id: 2, name: 'Autumn Highlands', note: 'Golden forests, long lakes and high peaks around a small lakeside town.', town: 1000, core: 0.35, seed: 902, cut: 1, sea: [0.007, 0.034, 0.045], haze: [1.03, 1, 0.96, 1.05], cover: -0.03, hour: 16.6, start: [200, 5000, 0, 900] },
  ember: { id: 3, name: 'Ember Isle', note: 'A live volcano. Black rock, rivers of lava and falling ash.', town: 1050, core: 0.45, seed: 77, cut: 0.9, sea: [0.007, 0.030, 0.040], haze: [1.06, 0.92, 0.85, 1.7], cover: 0.03, hour: 17.5, fall: 'ash', plume: [-300, 2950, -7900], start: [500, 4800, -4, 700] },
  frost: { id: 4, name: 'Frost Sound', note: 'Frozen fjords, drifting ice and snow in the air.', town: 900, core: 0.3, seed: 1313, cut: 1, sea: [0.008, 0.032, 0.042], haze: [0.97, 1.01, 1.05, 1.6], cover: 0.02, hour: 11, fall: 'snow', start: [-300, 5000, 3, 700] },
  canyon: { id: 5, name: 'Red Canyon', note: 'Deep river gorges cut through banded red rock, with a desert town in the middle.', town: 1300, core: 0.75, seed: 5150, cut: 0.55, sea: [0.020, 0.070, 0.055], haze: [1.12, 0.98, 0.84, 1.25], cover: -0.12, hour: 16.9, start: [0, 5400, 0, 900] },
};
export const mapOf = (k) => (Object.hasOwn(MAPS, k) ? k : 'bay');
