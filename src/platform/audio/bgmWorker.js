// @ts-check
import { renderBgm } from './recipes/bgmRecipes.js?v=e72585b2';

const worker = /** @type {any} */ (globalThis);
worker.onmessage = ({ data: { sampleRate, weather } }) => {
  const pcm = renderBgm(sampleRate, { weather });
  worker.postMessage(pcm, [pcm.buffer]);
};
