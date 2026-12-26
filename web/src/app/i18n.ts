import { season } from '../notebook.tsx';
import { leftText } from '../../../shared/left.ts';
export type Lang = 'uz' | 'ru' | 'en';
const uz = {
  aloneNow: 'Hozircha raqibsiz',
  bracketAt: "Setka boshlanishidan 30 daqiqa oldin ochiladi:", ready: 'Tez orada', myData: "Ma'lumotlarim", wrongData: "Xato bormi? Tashkilotchiga yozing", myCups: 'Musobaqalarim', noCups: "Hali musobaqaga yozilmagansiz.", cupStats: "Musobaqadagi o'yinlarim", place: "o'rin", practiceTag: 'mashq', since: "Ro'yxatdan o'tgan",
  people: 'kishi',
  practice: 'Mashq qilish', practiceSub: "Musobaqagacha qo'lingizni qizdiring. Musobaqaga ta'sir qilmaydi.", online2: 'Onlayn raqib', onlineSub: "Shu payt mashq qilayotgan talaba bilan", stillN: 'kishi qoldi', youIn: 'Siz davom etyapsiz', youOut: 'Siz chiqdingiz', bracketGo: "Setkani ko'rish", startsIn: 'Boshlanishiga', myPath: "Mening yo'lim", whole: 'Butun setka', wonR: "Yutdingiz", lostR: 'Yutqazdingiz', waitR: 'Raqib kutilmoqda', soon: "Tez orada boshlanadi",
  otherDir: "Boshqa yo'nalish", ownDir: "Yo'nalishingizni yozing",
  untilA: "Ro'yxat", untilB: 'gacha ochiq.', leftB: 'qoldi', closedT: "Ro'yxat yopildi", closedS: "Ro'yxatdan o'tish muddati tugadi:", closedAsk: "Savolingiz bo'lsa, botdagi \"Savol berish\" tugmasini bosing.", closeApp: 'Botga qaytish',
  confirmT: 'Qatnashasizmi?', confirmS: "Tasdiqlamaganlar qur'aga tushmaydi.", willPlay: 'Qatnashaman', wontPlay: 'Qatnasha olmayman', confirmed: 'Qatnashishingiz tasdiqlangan', winners: "G'oliblar", e_reg_closed: "Ro'yxat yopilgan.",
  play: "O'yin", tours: 'Musobaqa', profile: 'Profil', classic: 'Klassik 3×3', classicHow: "3×3 doska. Kim birinchi 3 ta belgisini qator, ustun yoki qiya terib chiqsa, yutadi.",
  hello: 'Salom', ny: 'Yangi yilingiz muborak!', time: 'Vaqt', min: 'daq', find: 'Raqib topish', findSub: 'Hozir onlayn bo\'lgan talaba bilan',
  bot: 'Kompyuter bilan', botSub: 'Internet sekin bo\'lsa ham ishlaydi',
  online: 'onlayn', sound: 'Ovoz', someone: 'Belgilangan vaqtda raqib kutib turibdi', searching: 'Raqib qidirilmoqda', searchHint: "Topilishi bilan o'yin o'zi ochiladi.", cancel: 'Bekor qilish',
  
  level: 'Daraja', l1: 'Oson', l2: "O'rta", l3: 'Qiyin', start: 'Boshlash',
  back: 'Orqaga', continue: "O'yinga qaytish", vs: 'Raqib', yourMatch: "Musobaqadagi o'yiningiz tayyor", enter: 'Kirish',
  you: 'Siz', computer: 'Kompyuter', yourTurn: 'Sizning navbatingiz', oppTurn: 'Raqib o\'ylayapti', asX: 'Siz X siz, birinchi yurasiz', asO: 'Siz O siz',
  waiting: 'Raqib kutilmoqda', resign: 'Taslim bo\'lish', draw: 'Durang so\'rash', drawSent: 'Durang taklif qilindi', drawAsk: 'Raqib durang taklif qildi', yes: 'Roziman', no: "Yo'q",
  sureResign: 'Taslim bo\'lasizmi?', resignYes: 'Ha, taslimman', stay: "O'ynayman", won: "G'alaba!", lost: 'Mag\'lubiyat', drawn: 'Durang', ended: "O'yin tugadi", aborted: "O'yin bekor bo'ldi",
  again: 'Yana o\'ynash', home: 'Bosh sahifa', xWon: 'X yutdi', oWon: 'O yutdi', watching: 'Tomosha qilyapsiz',
  vanish: "Hal qiluvchi o'yin: har kimning faqat oxirgi 3 ta belgisi qoladi. Xira belgi navbatdagi yurishda o'chadi.", nextGame: 'Keyingi o\'yinga',
  noTours: "Hozircha musobaqa yo'q. E'lon qilinsa, bot xabar beradi.", join: 'Qatnashish', leave: 'Voz kechish', joined: 'Yozilgansiz', players: 'Ishtirokchilar', bracket: 'Setka', starts: 'Boshlanishi',
  open: 'Ochiq', running: "O'ynalmoqda", finished: 'Tugagan', cancelled: 'Bekor qilingan', winner: "G'olib", rules: 'Yutqazgan chiqib ketadi. Durangda X va O almashib qayta o\'ynaladi. Uchinchi o\'yin hal qiluvchi: har kimning faqat oxirgi 3 ta belgisi qoladi, durang bo\'lmaydi.',
  noBracket: 'Setka musobaqa boshlanganda tuziladi.', nobody: 'Hali hech kim yozilmagan. Birinchi bo\'ling!', stillIn: 'davom etmoqda', out: 'chiqdi', final: 'Final', semi: 'Yarim final', third: "3-o'rin uchun", stage: 'bosqich', bye: "Raqibsiz o'tdi", live: "O'ynalmoqda", noshow: 'Kelmadi',
  games: "O'yinlar", wins: "G'alaba", draws: 'Durang', history: "So'nggi o'yinlar", noHistory: 'Hali o\'yin o\'ynamagansiz.', language: 'Til', course: 'kurs',
  offline: 'Aloqa uzildi, qayta ulanmoqda', retry: 'Qayta urinish', loading: 'Yuklanmoqda',
  next: "Davom etish", edit: "O'zgartirish", choose: "Tanlang", fLast: "Familiya", fFirst: "Ism", fFaculty: "Fakultet", fDirection: "Yo'nalish", fGroup: "Guruh", fCourse: "Kurs", fPhone: "Telefon raqami", regName: "Ismingiz nima?", regNameSub: "Hujjatdagidek to'liq yozing, g'oliblar ro'yxatida shu ism chiqadi.", regStudy: "Qayerda o'qiysiz?", regStudySub: "Fakultet, yo'nalish, guruh va kursingizni kiriting.", regPhone: "Telefon raqamingiz", regPhoneSub: "Musobaqa bo'yicha tashkilotchi shu raqamga qo'ng'iroq qiladi.", regPhoneTg: "Telegramdagi raqamingiz yuboriladi. Uni faqat tashkilotchi ko'radi.", sharePhone: "Raqamni yuborish", phoneSlow: "Raqam hali yetib kelmadi. Qayta yuborib ko'ring.", oldTg: "Telegram eski versiyada. Botga qaytib, raqamni o'sha yerda yuboring, qolgani saqlangan.", dateLater: "Sanasi e'lon qilinadi", regCheck: "Hammasi to'g'rimi?", regCheckSub: "Tekshirib, ro'yxatdan o'tishni tugating.", regFinish: "Ro'yxatdan o'tish", regDone: "Tayyor", regIn: "Siz ishtirokchilar ro'yxatidasiz. Raqibingizni bot orqali yuboramiz.", regLater: "Musobaqa ochilishi bilan sizni o'zimiz yozamiz va bot orqali xabar beramiz.", regGo: "O'yinlarga o'tish", myCup: "Qatnashadigan musobaqam", saved: "Saqlandi", demoNew: "Yangi talaba bo'lib kirish", e_bad_name: "Ism va familiyani to'liq yozing: kamida ikki so'z, faqat harflar.", e_bad_faculty: "Fakultetni tanlang.", e_bad_direction: "Yo'nalishni tanlang.", e_bad_grp: "Guruhni yozing, masalan 941-24.", e_bad_course: "Kursingizni tanlang.", e_bad_phone: "Raqam kerak: +998 dan keyin 9 ta raqam.",
  openTg: 'Telegramda ochish', authTitle: "O'yinni bot orqali oching", authText: 'Telegram botda «O\'ynash» tugmasini bosing.', demo: 'Sinov uchun talabani tanlang',
  r_line: "Chiziq to'ldi", r_full: "Bo'sh katak qolmadi", r_time: 'Vaqt tugadi', r_resign: 'Taslim bo\'ldi', r_agreed: 'Kelishuv', r_noshow: 'Raqib kelmadi', r_aborted: "O'yin boshlanmadi", r_admin: 'Administrator qarori',
  e_no_draw: "Bu o'yinda durang bo'lmaydi.", e_already_playing: "Sizda tugallanmagan o'yin bor.", e_tour_full: "Joy qolmadi.", e_tour_closed: "Ro'yxat yopilgan.", e_offer_wait: 'Yana taklif qilish uchun bir yurish qiling.', e_too_many: 'Juda tez. Biroz kuting.', e_blocked: 'Hisobingiz bloklangan. Administratorga murojaat qiling.', e_other: "Bajarilmadi. Qayta urinib ko'ring.",
};
type T = typeof uz;
const ru: T = {
  aloneNow: 'Пока без соперника',
  bracketAt: 'Сетка откроется за 30 минут до начала:', ready: 'Скоро', myData: 'Мои данные', wrongData: 'Есть ошибка? Напишите организатору', myCups: 'Мои турниры', noCups: 'Вы пока не записаны на турнир.', cupStats: 'Мои турнирные партии', place: 'место', practiceTag: 'тренировка', since: 'Регистрация',
  people: 'уч.',
  practice: 'Тренировка', practiceSub: 'Разыграйтесь перед турниром. На турнир это не влияет.', online2: 'Соперник онлайн', onlineSub: 'Со студентом, который тоже тренируется', stillN: 'осталось', youIn: 'Вы в игре', youOut: 'Вы выбыли', bracketGo: 'Открыть сетку', startsIn: 'До начала', myPath: 'Мой путь', whole: 'Вся сетка', wonR: 'Победа', lostR: 'Поражение', waitR: 'Ждём соперника', soon: 'Скоро начнётся',
  otherDir: 'Другое направление', ownDir: 'Напишите направление',
  untilA: 'Регистрация открыта до', untilB: '', leftB: 'осталось', closedT: 'Регистрация закрыта', closedS: 'Срок регистрации истёк:', closedAsk: 'Если есть вопрос, нажмите в боте «Задать вопрос».', closeApp: 'Вернуться в бот',
  confirmT: 'Вы участвуете?', confirmS: 'Кто не подтвердит, не попадёт в жеребьёвку.', willPlay: 'Участвую', wontPlay: 'Не смогу', confirmed: 'Участие подтверждено', winners: 'Победители', e_reg_closed: 'Регистрация закрыта.',
  play: 'Игра', tours: 'Турниры', profile: 'Профиль', classic: 'Классика 3×3', classicHow: 'Поле 3×3. Побеждает тот, кто первым выстроит 3 своих знака по горизонтали, вертикали или диагонали.',
  hello: 'Привет', ny: 'С Новым годом!', time: 'Время', min: 'мин', find: 'Найти соперника', findSub: 'Со студентом, который сейчас онлайн',
  bot: 'С компьютером', botSub: 'Работает и при слабом интернете',
  online: 'онлайн', sound: 'Звук', someone: 'На отмеченном времени уже ждёт соперник', searching: 'Ищем соперника', searchHint: 'Игра откроется сама, как только он найдётся.', cancel: 'Отменить',
  
  level: 'Уровень', l1: 'Лёгкий', l2: 'Средний', l3: 'Сложный', start: 'Начать',
  back: 'Назад', continue: 'Вернуться в игру', vs: 'Соперник', yourMatch: 'Ваша турнирная партия готова', enter: 'Войти',
  you: 'Вы', computer: 'Компьютер', yourTurn: 'Ваш ход', oppTurn: 'Соперник думает', asX: 'Вы играете за X и ходите первым', asO: 'Вы играете за O',
  waiting: 'Ждём соперника', resign: 'Сдаться', draw: 'Предложить ничью', drawSent: 'Ничья предложена', drawAsk: 'Соперник предлагает ничью', yes: 'Согласен', no: 'Нет',
  sureResign: 'Сдаётесь?', resignYes: 'Да, сдаюсь', stay: 'Играю дальше', won: 'Победа!', lost: 'Поражение', drawn: 'Ничья', ended: 'Игра окончена', aborted: 'Игра отменена',
  again: 'Сыграть ещё', home: 'На главную', xWon: 'X победил', oWon: 'O победил', watching: 'Вы смотрите игру',
  vanish: 'Решающая партия: у каждого остаются только 3 последних знака. Бледный знак исчезнет при следующем ходе.', nextGame: 'К следующей партии',
  noTours: 'Турниров пока нет. Бот сообщит, когда появится новый.', join: 'Участвовать', leave: 'Отказаться', joined: 'Вы записаны', players: 'Участники', bracket: 'Сетка', starts: 'Начало',
  open: 'Открыт', running: 'Идёт', finished: 'Завершён', cancelled: 'Отменён', winner: 'Победитель', rules: 'Проигравший выбывает. При ничьей переигровка со сменой X и O. Третья партия решающая: у каждого остаются только 3 последних знака, ничьей не бывает.',
  noBracket: 'Сетка появится, когда турнир начнётся.', nobody: 'Пока никто не записался. Будьте первым!', stillIn: 'играет', out: 'выбыл', final: 'Финал', semi: 'Полуфинал', third: 'За 3-е место', stage: 'этап', bye: 'Прошёл без игры', live: 'Играют', noshow: 'Неявка',
  games: 'Игры', wins: 'Победы', draws: 'Ничьи', history: 'Последние игры', noHistory: 'Вы ещё не играли.', language: 'Язык', course: 'курс',
  offline: 'Связь прервалась, подключаемся', retry: 'Повторить', loading: 'Загрузка',
  next: "Продолжить", edit: "Изменить", choose: "Выберите", fLast: "Фамилия", fFirst: "Имя", fFaculty: "Факультет", fDirection: "Направление", fGroup: "Группа", fCourse: "Курс", fPhone: "Номер телефона", regName: "Как вас зовут?", regNameSub: "Напишите полностью, как в документе. Это имя будет в списке победителей.", regStudy: "Где вы учитесь?", regStudySub: "Укажите факультет, направление, группу и курс.", regPhone: "Ваш номер телефона", regPhoneSub: "По нему организатор свяжется с вами насчёт турнира.", regPhoneTg: "Отправится ваш номер из Telegram. Его видит только организатор.", sharePhone: "Отправить номер", phoneSlow: "Номер пока не пришёл. Отправьте ещё раз.", oldTg: "У вас старая версия Telegram. Вернитесь в бот и отправьте номер там, остальное сохранено.", dateLater: "Дату объявим", regCheck: "Всё верно?", regCheckSub: "Проверьте и завершите регистрацию.", regFinish: "Зарегистрироваться", regDone: "Готово", regIn: "Вы в списке участников. Соперника пришлём через бот.", regLater: "Когда турнир откроется, мы запишем вас и сообщим через бот.", regGo: "Перейти к играм", myCup: "Мой турнир", saved: "Сохранено", demoNew: "Войти как новый студент", e_bad_name: "Напишите имя и фамилию: минимум два слова, только буквы.", e_bad_faculty: "Укажите факультет.", e_bad_direction: "Укажите направление.", e_bad_grp: "Напишите группу, например 941-24.", e_bad_course: "Выберите курс.", e_bad_phone: "Нужен номер: 9 цифр после +998.",
  openTg: 'Открыть в Telegram', authTitle: 'Откройте игру через бот', authText: 'Нажмите в боте кнопку «Играть».', demo: 'Выберите студента для проверки',
  r_line: 'Собран ряд', r_full: 'Свободных клеток нет', r_time: 'Время вышло', r_resign: 'Сдача', r_agreed: 'По соглашению', r_noshow: 'Соперник не пришёл', r_aborted: 'Игра не началась', r_admin: 'Решение администратора',
  e_no_draw: 'В этой партии ничьей не бывает.', e_already_playing: 'У вас есть незаконченная игра.', e_tour_full: 'Мест больше нет.', e_tour_closed: 'Запись закрыта.', e_offer_wait: 'Сделайте ход, чтобы предложить снова.', e_too_many: 'Слишком часто. Подождите немного.', e_blocked: 'Аккаунт заблокирован. Обратитесь к администратору.', e_other: 'Не получилось. Попробуйте ещё раз.',
};
const en: T = {
  aloneNow: 'No opponent yet',
  bracketAt: 'The bracket opens 30 minutes before the start:', ready: 'Soon', myData: 'My details', wrongData: 'Something wrong? Write to the organiser', myCups: 'My tournaments', noCups: 'You have not joined a tournament yet.', cupStats: 'My tournament games', place: 'place', practiceTag: 'practice', since: 'Registered',
  people: 'players',
  practice: 'Practice', practiceSub: 'Warm up before the tournament. It does not affect the tournament.', online2: 'Online opponent', onlineSub: 'With a student who is practising now', stillN: 'players left', youIn: 'You are still in', youOut: 'You are out', bracketGo: 'View bracket', startsIn: 'Starts in', myPath: 'My path', whole: 'Full bracket', wonR: 'You won', lostR: 'You lost', waitR: 'Waiting for opponent', soon: 'Starting soon',
  otherDir: 'Another field', ownDir: 'Type your field of study',
  untilA: 'Registration is open until', untilB: '', leftB: 'left', closedT: 'Registration is closed', closedS: 'The deadline has passed:', closedAsk: 'If you have a question, press “Ask a question” in the bot.', closeApp: 'Back to the bot',
  confirmT: 'Will you play?', confirmS: 'Only players who confirm are included in the draw.', willPlay: 'I will play', wontPlay: 'I can’t play', confirmed: 'You are confirmed', winners: 'Winners', e_reg_closed: 'Registration is closed.',
  play: 'Play', tours: 'Tournaments', profile: 'Profile', classic: 'Classic 3×3', classicHow: 'A 3×3 board. The first to line up 3 marks across, down or diagonally wins.',
  hello: 'Hello', ny: 'Happy New Year!', time: 'Time', min: 'min', find: 'Find an opponent', findSub: 'With a student who is online now',
  bot: 'Play the computer', botSub: 'Works on a slow connection too',
  online: 'online', sound: 'Sound', someone: 'An opponent is waiting at the marked time', searching: 'Looking for an opponent', searchHint: 'The game opens by itself when one is found.', cancel: 'Cancel',
  
  level: 'Level', l1: 'Easy', l2: 'Medium', l3: 'Hard', start: 'Start',
  back: 'Back', continue: 'Return to game', vs: 'Opponent', yourMatch: 'Your tournament game is ready', enter: 'Enter',
  you: 'You', computer: 'Computer', yourTurn: 'Your turn', oppTurn: 'Opponent is thinking', asX: 'You are X and go first', asO: 'You are O',
  waiting: 'Waiting for opponent', resign: 'Resign', draw: 'Offer a draw', drawSent: 'Draw offered', drawAsk: 'Your opponent offers a draw', yes: 'Accept', no: 'Decline',
  sureResign: 'Resign this game?', resignYes: 'Yes, resign', stay: 'Keep playing', won: 'You won!', lost: 'You lost', drawn: 'Draw', ended: 'Game over', aborted: 'Game cancelled',
  again: 'Play again', home: 'Home', xWon: 'X won', oWon: 'O won', watching: 'You are watching',
  vanish: 'Deciding game: each player keeps only their last 3 marks. The faded mark disappears on the next move.', nextGame: 'Next game',
  noTours: 'No tournaments yet. The bot will tell you when one is announced.', join: 'Take part', leave: 'Withdraw', joined: 'You are in', players: 'Players', bracket: 'Bracket', starts: 'Starts',
  open: 'Open', running: 'In progress', finished: 'Finished', cancelled: 'Cancelled', winner: 'Winner', rules: 'Lose and you are out. A draw is replayed with X and O swapped. The third game decides: each player keeps only their last 3 marks, so it cannot be drawn.',
  noBracket: 'The bracket is drawn when the tournament starts.', nobody: 'Nobody has joined yet. Be the first!', stillIn: 'still in', out: 'out', final: 'Final', semi: 'Semi-final', third: 'For third place', stage: 'round', bye: 'Free pass', live: 'Playing', noshow: 'No-show',
  games: 'Games', wins: 'Wins', draws: 'Draws', history: 'Recent games', noHistory: 'You have not played yet.', language: 'Language', course: 'year',
  offline: 'Connection lost, reconnecting', retry: 'Try again', loading: 'Loading',
  next: "Continue", edit: "Edit", choose: "Choose", fLast: "Surname", fFirst: "First name", fFaculty: "Faculty", fDirection: "Field of study", fGroup: "Group", fCourse: "Year", fPhone: "Phone number", regName: "What is your name?", regNameSub: "Write it in full, as in your documents. It will appear on the winners list.", regStudy: "Where do you study?", regStudySub: "Enter your faculty, field, group and year.", regPhone: "Your phone number", regPhoneSub: "The organiser will call this number about the tournament.", regPhoneTg: "Your Telegram number will be shared. Only the organiser sees it.", sharePhone: "Share my number", phoneSlow: "Your number has not arrived yet. Send it again.", oldTg: "Your Telegram is out of date. Go back to the bot and share the number there; the rest is saved.", dateLater: "Date to be announced", regCheck: "Is everything correct?", regCheckSub: "Check it and finish registering.", regFinish: "Register", regDone: "All set", regIn: "You are on the players list. The bot will send you your opponent.", regLater: "When the tournament opens, we will add you and tell you through the bot.", regGo: "Go to the games", myCup: "My tournaments", saved: "Saved", demoNew: "Enter as a new student", e_bad_name: "Write your first and last name: at least two words, letters only.", e_bad_faculty: "Enter your faculty.", e_bad_direction: "Enter your field of study.", e_bad_grp: "Enter your group, for example 941-24.", e_bad_course: "Choose your year.", e_bad_phone: "A phone number is needed: 9 digits after +998.",
  openTg: 'Open in Telegram', authTitle: 'Open the game from the bot', authText: 'Press “Play” in the Telegram bot.', demo: 'Choose a test student',
  r_line: 'Completed a line', r_full: 'The board is full', r_time: 'Out of time', r_resign: 'Resignation', r_agreed: 'By agreement', r_noshow: 'Opponent did not show up', r_aborted: 'The game did not start', r_admin: 'Administrator decision',
  e_no_draw: 'This game cannot be drawn.', e_already_playing: 'You have an unfinished game.', e_tour_full: 'No places left.', e_tour_closed: 'Registration is closed.', e_offer_wait: 'Make a move before offering again.', e_too_many: 'Too fast. Wait a moment.', e_blocked: 'Your account is blocked. Contact the administrator.', e_other: 'That did not work. Try again.',
};
const dict = { uz, ru, en };
export type Key = keyof T;
let cur: Lang = 'uz';
export const setLang = (l: Lang) => { cur = l; document.documentElement.lang = l; };
export const lang = () => cur;
export const t = (k: Key) => dict[cur][k];
export const reason = (r: string | null) => (r ? dict[cur][`r_${r}` as Key] ?? '' : '');
export const errText = (c: string) => dict[cur][`e_${c}` as Key] ?? t('e_other');
export const roundLabel = (round: number, count: number) => (count === 1 ? t('final') : count === 2 ? t('semi') : `${round}-${t('stage')}`);
export const date = (ms: number) => new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(ms);
/** "Yangi yilga 5 kun qoldi" yoki tabrik. */
export function greeting(): string {
  const { left } = season();
  if (left <= 0) return t('ny');
  const h = Math.ceil(left / 3600_000), d = Math.ceil(h / 24);
  if (cur === 'ru') return h > 24 ? `До Нового года: ${d} дн.` : `До Нового года: ${h} ч`;
  if (cur === 'en') return h > 24 ? `${d} days to New Year` : `${h} h to New Year`;
  return h > 24 ? `Yangi yilga ${d} kun qoldi` : `Yangi yilga ${h} soat qoldi`;
}
export const left = (ms: number) => leftText(ms, cur);
/** "Ro'yxat 28.12, 23:59 gacha ochiq. 2 kun 4 soat qoldi" */
export const untilText = (at: number, now: number) => [t('untilA'), date(at - 60_000), t('untilB')].filter(Boolean).join(' ').replace(/\.?$/, '.') + ' ' + (cur === 'ru' ? `${t('leftB')[0].toUpperCase()}${t('leftB').slice(1)} ${left(at - now)}` : `${left(at - now)} ${t('leftB')}`);
