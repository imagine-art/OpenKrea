import score from './adapters/score.mjs';
// Only trusted server code can replace an adapter. Never import a request-supplied path.
import comfyui from './adapters/comfyui.mjs';
import fal from './adapters/fal.mjs';
import replicate from './adapters/replicate.mjs';
import imagineart from './adapters/imagineart.mjs';
import hardware from './adapters/hardware.mjs';
import huggingface from './adapters/huggingface.mjs';

import media from './adapters/media.mjs';
import agent from './adapters/agent.mjs';
import training from './adapters/ai-toolkit.mjs'

const bundled = { score, media, agent, training, comfyui, fal, replicate, imagineart, hardware, huggingface };
const contracts = {
  training: ['local-training/1', 'run', 'busy', 'close'],
  score: ['local-score/1', 'run'],
  media: ['fal-media/1','run'],
  agent: ['local-chat/1','run'],
  comfyui: ['local-image/1', 'inventory', 'generate'],
  fal: ['hosted-image/1', 'generate'],
  replicate: ['hosted-image/1', 'generate'],
  imagineart: ['hosted-image/1', 'generate'],
  hardware: ['hardware/1', 'detect'],
  huggingface: ['checkpoint/1', 'download']
};

export function selectModules(overrides = {}) {
  const selected = { ...bundled, ...overrides };
  for (const [id, source] of Object.entries(selected)) {
    const adapter = { ...source };
    if (!Object.hasOwn(contracts, id)) throw Error('Unknown runner module: ' + id);
    const [contract, ...methods] = contracts[id];
    if (adapter.id !== id || adapter.contract !== contract ||
        typeof adapter.version !== 'string' || !/^\d+\.\d+\.\d+$/.test(adapter.version) ||
        methods.some(method => typeof adapter[method] !== 'function')) {
      throw Error('Invalid runner module ' + id + ' (expected ' + contract + ').');
    }
    selected[id] = Object.freeze(adapter);
  }
  return Object.freeze(selected);
}

export const modules = selectModules();
