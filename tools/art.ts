// Botdagi rasmlarni web/src/art.tsx dan yasaydi: npm run art. Kompyuterdagi Chrome kerak (CHROME bilan yo'lini berish mumkin).
import { execFile } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createServer } from 'vite';

const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const srv = await createServer({ configFile: 'vite.config.ts', server: { port: 5199, host: '127.0.0.1' }, logLevel: 'error' });
await srv.listen();
await fetch('http://127.0.0.1:5199/src/art.tsx');
const prof = mkdtempSync(join(tmpdir(), 'art-'));
try {
  for (const k of ['home', 'done', 'closed', 'winners', 'avatar']) {
    await promisify(execFile)(chrome, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', `--user-data-dir=${prof}`, `--window-size=${k === 'avatar' ? '720,720' : '1280,720'}`, '--force-device-scale-factor=2', '--virtual-time-budget=6000',
      `--screenshot=${resolve(k === 'avatar' ? 'tools' : 'web/public/bot', `${k}.jpg`)}`, `http://127.0.0.1:5199/art.html?k=${k}`], { timeout: 40_000 });
    console.log(`${k}.jpg`);
  }
} finally { await srv.close(); rmSync(prof, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); }
process.exit(0);
