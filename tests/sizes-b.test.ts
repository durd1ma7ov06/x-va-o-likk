import test from 'node:test';
import { play } from './sizes.ts';
test('ishtirokchilar soni 51-72', async () => { for (let n = 51; n <= 72; n++) await play(n); });
