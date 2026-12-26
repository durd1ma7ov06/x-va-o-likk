import { bestMove } from '../../../shared/ai.ts';
self.onmessage = (e) => { const { history, level } = e.data; self.postMessage({ n: history.length, move: bestMove(history, level) }); };
