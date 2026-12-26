const e = process.env;
const publicUrl = (e.PUBLIC_URL || `http://localhost:${e.PORT || 3001}`).replace(/\/+$/, '');
const https = publicUrl.startsWith('https://');
export const config = {
  port: Number(e.PORT || 3001),
  host: e.HOST || '127.0.0.1',
  publicUrl,
  https,
  botToken: (e.BOT_TOKEN || '').trim(),
  adminIds: (e.ADMIN_IDS || '').split(/[,\s]+/).filter(Boolean).map(Number),
  // Raqami hali noma'lum adminlar (@username): botga birinchi yozganda raqami bir marta biriktiriladi.
  adminNames: (e.ADMIN_USERNAMES || '').toLowerCase().split(/[,\s]+/).map((s) => s.replace(/^@/, '')).filter(Boolean),
  botApi: e.BOT_API_ROOT || 'https://api.telegram.org',
  // Bot boshqa serverga ulangan bo'lsa, faqat 1 bo'lganda o'ziga o'tkazadi.
  takeOver: e.BOT_TAKE_OVER === '1',
  adminUser: e.ADMIN_USER || 'admin',
  adminPassword: e.ADMIN_PASSWORD || '',
  // Serverdagi PostgreSQL. Bo'sh bo'lsa, dastur ichidagi Postgres dataDir papkasida ishlaydi.
  databaseUrl: (e.DATABASE_URL || '').trim(),
  dataDir: e.DATA_DIR || 'data/pg',
  // Sinov uchun botsiz kirish: faqat lokal manzilda ishlaydi.
  devLogin: e.DEV_LOGIN === '1' && !https && e.NODE_ENV !== 'production',
};
export const isAdminId = (tgId: number | null | undefined) => !!tgId && config.adminIds.includes(tgId);
