import test from 'node:test';
import { play } from './sizes.ts';
test('ishtirokchilar soni 119-130', async () => { for (let n = 119; n <= 130; n++) await play(n); });
