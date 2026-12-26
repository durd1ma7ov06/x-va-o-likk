import test from 'node:test';
import { play } from './sizes.ts';
test('ishtirokchilar soni 90-104', async () => { for (let n = 90; n <= 104; n++) await play(n); });
