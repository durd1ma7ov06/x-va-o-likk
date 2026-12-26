import test from 'node:test';
import { play } from './sizes.ts';
test('ishtirokchilar soni 2-50', async () => { for (let n = 2; n <= 50; n++) await play(n); });
