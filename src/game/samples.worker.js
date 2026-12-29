// Works out the one-shot sounds beside the game, so the picture never stutters.
import { RECIPES, ORDER } from './samples.js';
for (const k of ORDER) for (let i = 0; i < RECIPES[k][1]; i++) { const s = RECIPES[k][0](); postMessage([k, s], [s.buffer]); }
postMessage(null);
