# qarjy. · Қаржылық сауаттылық

Qarjy жеке қаржыны есепке алуға, қаржылық сауаттылықты үйренуге және виртуалды нарықта тәжірибе жасауға арналған. Қазақ, орыс және ағылшын тілдері қолжетімді. Тіркелген пайдаланушы оқу, қаржы және симулятор бөлімдерін бірден аша алады. Әкімші жарияланымдарды, тапсырмаларды және келісім берілген портфельдерді басқарады.

## Нөлден бастап іске қосу

1. Node.js 24, npm және PostgreSQL орнатыңыз. Жергілікті PostgreSQL немесе жеке Neon тармағын таңдаңыз.
2. `npm ci` орындаңыз. `.env.example` үлгісінен `.env.local` жасаңыз және төмендегі атауларды толтырыңыз. Өзіңізге тиесілі жеке дерекқорды таңдаңыз.
3. `npm run db:generate`, `npm run db:migrate`, `npm run seed:content`, `npm run seed:market` орындаңыз.
4. Қорғаныс үлгілері үшін `npm run seed:demo`, әкімші үшін `npm run admin:create -- <username>` орындаңыз. Әкімшіге қатысты тапсырмалар әкімші бар кезде seed арқылы жасалады.
5. `npm run dev` орындап, жергілікті браузерде `http://127.0.0.1:3000` ашыңыз. Қорғаныс дерекқорын дайындау тәртібі жеке нұсқаулықта берілген. [Neon seed нұсқаулығы](docs/RUNBOOK-NEON-SEED.md)

## Орта айнымалылары

| Атау | Қолданысы |
| --- | --- |
| `DATABASE_URL` | Қолданба мен seed командаларының PostgreSQL қосылымы. Neon үшін pooled |
| `DATABASE_URL_UNPOOLED` | Prisma CLI және backup үшін direct қосылым |
| `DIRECT_URL` | Direct қосылымның бұрынғы балама атауы. Prisma CLI реті: `DATABASE_URL_UNPOOLED` → `DIRECT_URL` → `DATABASE_URL` |
| `QARJY_ORIGIN` | Қолданбаның толық origin-і. Vercel-де `https://` схемасымен бірге |
| `ALLOW_DEMO_SEED` | Production режиміндегі демо seed үшін `true` |
| `KASE_LIVE_CATALOG` | Рұқсаты нақтыланған соң ғана `true`; әдепкіде жинақтағы офлайн іріктеме |
| `TEST_DATABASE_URL`, `TEST_APP_ORIGIN` | Оқшауланған жергілікті сынақ ортасы |
| `TEST_BROWSER_EXECUTABLE` | Playwright үшін қосымша Chromium жолы |
| `QARJY_BACKUP_DIR` | Git жұмыс ағашынан тыс, кіру рұқсаты шектелген бұрыннан бар архив қалтасы |
| `LOCAL_RESTORE_DATABASE_URL` | Бос жергілікті мақсат дерекқоры. Хост `127.0.0.1` немесе `::1` |
| `NEON_BRANCH`, `NEON_BRANCH_ID`, `NEON_FUNCTION_HOST_SUFFIX` | Neon интеграциясының метадерегі. Қолданба бұл атауларды оқымайды |
| `NEXT_TELEMETRY_DISABLED` | Қажет кезде Next.js телеметриясын өшіреді |

`.env.local`, дерекқор архивтері және пайдаланушы деректері репозиторийден тыс сақталады.

## Командалар

| Команда | Қызметі |
| --- | --- |
| `npm run dev`, `npm run build`, `npm start` | Әзірлеу, жинақтау, дайын жинақты іске қосу |
| `npm run lint`, `npm run typecheck`, `npm test`, `npm run check` | Линт, TypeScript, unit жиыны, сонымен бірге build |
| `npm run test:db`, `npm run test:api`, `npm run test:e2e` | PostgreSQL, HTTP және Playwright |
| `npm run test:db:up`, `npm run test:db:down` | Docker арқылы жеке сынақ PostgreSQL |
| `npm run db:generate`, `npm run db:migrate` | Prisma Client генерациясы және миграция |
| `npm run seed:content`, `npm run seed:market`, `npm run seed:demo` | Академия, виртуалды нарық, оқу үлгілері мен жалған профильдер |
| `npm run admin:create -- <username>` | Әкімші жасау, пароль терминалда сұралады |
| `npm run db:inspect -- --user <username>`, `npm run db:verify` | READ ONLY есеп, жиынтықтар және байланыстар |
| `npm run db:dump`, `npm run db:restore:local -- <archive>` | Neon-нан логикалық архив және бос локал дерекқорға қалпына келтіру |

## Сынақ жүргізу

- Бөлек PostgreSQL 17 сынақ кластерін іске қосыңыз. `docker-compose.test.yml` немесе сыртқы уақытша қалтадағы жеке кластер жарайды.
- `TEST_DATABASE_URL`, `DATABASE_URL` және `DATABASE_URL_UNPOOLED` бір жергілікті базаға бағытталсын. Сынақ базасының атауында `test` немесе `ci` бөлігі, хостында `127.0.0.1` болуы қажет.
- Сол ортада `npm run db:migrate`, `npm run seed:content`, `npm run seed:market`, `npm run check` және `npm run test:db` орындаңыз.
- `npm exec -- playwright install chromium` арқылы браузерді дайындаңыз. `TEST_APP_ORIGIN` және `QARJY_ORIGIN` мәндерін дайын жергілікті сервердің origin-іне қойып, `npm start -- --hostname 127.0.0.1` іске қосыңыз. `/api/health` 200 берген соң `test:api` және `test:e2e` жүргізіңіз. Офлайн KASE сценарийі үшін `KASE_LIVE_CATALOG=false` қойыңыз.
- GitHub Actions PostgreSQL қызметін көтеріп, schema diff пен тексеру командаларын сол жерде орындайды.

## Дерек пен нарық

Дерекқор сомалары бүтін тиынмен сақталады. Жинақ жарнасы шоттың қалдығын өзгертеді, мақсаты `goalId` арқылы байланысады және айлық шығыс есебінен алынып тасталады. Шотаралық аударымның екі жазбасы бір өзгеріс ретінде сақталады. Сабақтар, тесттер мен прогресс PostgreSQL академиясында жүргізіледі.

Виртуалды нарықта төрт ойдан шығарылған құрал және KASE каталогының 10 акция мен 1 облигациядан тұратын офлайн іріктемесі бар. `AIRA` және `ABK024_330` іріктемеге кіреді. Бағалар модельден есептеледі және әр KASE бағасы, графигі мен тапсырысы оқу белгісімен көрсетіледі. Нақты ақша мен брокерлік қосылым қолданылмайды. [KASE каталогы](https://kase.kz/kz/investors/instruments/all)

## Vercel, Neon және офлайн қорғаныс

Vercel-де Git репозиторийін Next.js жобасы ретінде байланыстырып, қорғаныс ортасында `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `QARJY_ORIGIN` атауларын толтырыңыз. Ортаны өзгерткеннен кейін жаңа deployment жасаңыз. Миграцияны қорғаныс тармағына қолмен іске қосыңыз. [Vercel орта айнымалылары](https://vercel.com/docs/environment-variables) · [Neon seed нұсқаулығы](docs/RUNBOOK-NEON-SEED.md)

Офлайн көшірме үшін PostgreSQL-дің `pg_dump` және `pg_restore` құралдары PATH-та болуы керек. `QARJY_BACKUP_DIR` орнатып, `npm run db:dump` орындаңыз. Скрипт direct Neon endpoint пен негізгі нұсқаларды тексереді. Интернетсіз қорғау үшін сол архивті жаңа бос жергілікті PostgreSQL-ге `npm run db:restore:local -- <archive>` арқылы ашыңыз. Архив тұтастығын `npm run db:verify` арқылы тексеріңіз. Қолданба параметрлерін жергілікті базаға ауыстырып, `npm start` іске қосыңыз. [PostgreSQL логикалық архиві](https://www.postgresql.org/docs/current/app-pgdump.html)

## Жоба құрылымы

- `app/` App Router беттері және API.
- `components/` UI және қаржы, оқу, әкімшілік компоненттері.
- `lib/` есептер, валидация, құқықтар, нарық моделі мен аудармалар.
- `prisma/` PostgreSQL моделі және реттелген миграциялар.
- `scripts/`, `tests/` seed, әкімші, диагностика және автоматты сынақтар.
- `docs/` [Жоба күйі](docs/PROJECT-STATUS.md), [аудит](docs/AUDIT.md), [Neon нұсқаулығы](docs/NEON-GUIDE.md) және [қорғауға дайындық](docs/defense/09-demo-script.md).
