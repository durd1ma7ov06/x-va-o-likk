# X va O boti

Talabalar uchun Telegram bot, onlayn o'yin oynasi va admin panel.

## Ishga tushirish (kompyuterda)
1. `.env` faylini oching:
   - `BOT_TOKEN`: @BotFather bergan token
   - `ADMIN_IDS`: Telegram ID raqamingiz (botga `/id` yozsangiz ko'rsatadi)
   - `ADMIN_PASSWORD`: veb panel paroli (tasodifiy parol yozilgan, o'zgartirishingiz mumkin)
2. `start.bat` ni ikki marta bosing.
3. O'yin: http://localhost:3001, admin panel: http://localhost:3001/admin

Bot boshqa serverga ulangan bo'lsa, dastur uni uzmaydi va ogohlantiradi. Ataylab o'tkazish uchun `.env` da `BOT_TAKE_OVER=1` qiling.

`.env` o'zgarsa, dasturni yopib qayta oching. `.env` faylini hech kimga yubormang.

`DEV_LOGIN=1` bo'lsa, brauzerda 8 ta namunaviy talabadan biri bo'lib kirib sinash mumkin (har bir oyna alohida talaba). Namunaviy talabalarni o'chirish uchun `data` papkasidagi bazani o'chirib, noldan boshlang.

## O'yin
Klassik 3×3: 3 ta ketma-ket belgi yutadi, X birinchi yuradi. Mashq uchun kompyuterga qarshi uch daraja va onlayn raqib bor. Ro'yxatdan o'tgan har bir talaba ochiq musobaqa setkasiga o'zi tushadi.

## Musobaqa qoidalari
- Olimpiya tizimi: yutqazgan chiqib ketadi. Har bosqichda hamma qur'a bilan juftlanadi; son toq bo'lsa, bir kishi o'ynamay o'tadi (avval o'tmaganlar orasidan).
- Admin "Boshlash"ni bosganda boshlanadi (vaqti kelganda botda eslatma keladi). Panelda "o'zi boshlansin" ham tanlash mumkin.
- Kutish vaqtida (odatda 5 daqiqa) kirmagan o'yinchi yutqazadi.
- 1 va 2-o'rin finalda aniqlanadi. Yarim finalda yutqazganlar 3-o'rin uchun o'ynaydi (yutqazgan bitta bo'lsa, 3-o'rin o'yinsiz unga beriladi).
- Durang bo'lsa X va O almashib, qisqaroq vaqtda qayta o'ynaladi. Uchinchi o'yin hal qiluvchi: har kimning faqat oxirgi 3 ta belgisi qoladi (eng eskisi o'chib boradi), shuning uchun durang bo'lmaydi.

## Buyruqlar
`npm run local` yig'adi va ishga tushiradi, `npm test` testlar, `npm run check` tiplarni tekshiradi.

## Baza (PostgreSQL)
Kompyuterda alohida hech narsa o'rnatilmaydi: dastur ichidagi Postgres `data/pg` papkasida ishlaydi. Serverda `.env` ga `DATABASE_URL` yoziladi va haqiqiy PostgreSQL ishlatiladi. Tuzilishi `server/schema.ts` da, yangilanishlar ishga tushganda o'zi qo'llanadi. Bitta bazada dasturning bitta nusxasi ishlaydi.

Zaxira: kompyuterda dasturni yopib `data` papkasini nusxalang, serverda `pg_dump`.

## Muddat, tasdiq, murojaatlar
- Ro'yxat muddati bazada (`reg_close`), dastlab muddat yo'q. Admin botda "⏳ Muddat" yoki veb panelda "Sozlamalar" dan o'zgartiradi. Yopilishiga 12 va 3 soat qolganda tugatmaganlarga eslatma, yopilganda adminlarga hisobot va Excel boradi.
- Musobaqadan 3 soat va 30 daqiqa oldin "Qatnashasizmi?" so'raladi. Tasdiqlamaganlar qur'aga tushmaydi, admin xohlasa hammasi bilan boshlaydi.
- Bot rasmlari `web/public/bot` da, manbai `web/src/art.tsx`. Qayta yasash: `npm run art`.

## Server
Manzil: https://x-o-lik.ursu.uz (admin panel: `/admin`). Dastur `/opt/xo` da, `xo` xizmati bo'lib ishlaydi, sozlamalari `/opt/xo/.env` da.
- Qayta ishga tushirish: `sudo systemctl restart xo`, jurnal: `sudo journalctl -u xo -n 50`
- Baza zaxirasi: `sudo -u postgres pg_dump xo > xo.sql`
- Server IP manzili o'zgarsa, Cloudflare'dagi `x-o-lik` A yozuvini yangilang. Domen o'zgarsa, `/etc/caddy/Caddyfile` va `.env` dagi `PUBLIC_URL` ni ham yangilab, `sudo systemctl restart caddy xo` qiling.
