import test from 'node:test';
import { play } from './sizes.ts';
test('ishtirokchilar soni 73-89', async () => { for (let n = 73; n <= 89; n++) await play(n); });
