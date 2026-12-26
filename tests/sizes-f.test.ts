import test from 'node:test';
import { play } from './sizes.ts';
test('ishtirokchilar soni 105-118', async () => { for (let n = 105; n <= 118; n++) await play(n); });
