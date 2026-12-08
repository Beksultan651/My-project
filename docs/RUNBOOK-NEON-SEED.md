# Қорғанысқа арналған Neon тармағын дайындау

1. Neon Console ішінде жобаны ашып, **Branches → New branch** таңдаңыз. `defense` атауын қойыңыз. Қорғанысқа бастапқы дерек қажет болмаса, **Schema-only** көшірмені таңдаңыз. Алдыңғы дерек қажет болса, оның қорғаныс кезінде көрінуіне рұқсат барын тексеріңіз. [Neon тармақтау нұсқаулығы](https://neon.com/docs/introduction/branching)
2. Миграцияға дейін `defense` үшін `defense-before-seed` атты қалпына келтіру тармағын немесе Neon snapshot жасаңыз. Жеке архив қажет болса, келесі қадамнан соң `QARJY_BACKUP_DIR` арқылы репозиторийден тыс жеке қалтаны көрсетіп, `npm run db:dump` орындаңыз. Скрипт `pg_dump` негізгі нұсқасын сервер нұсқасымен салыстырады. [PostgreSQL pg_dump](https://www.postgresql.org/docs/current/app-pgdump.html)
3. `defense` тармағын таңдап, **Connect** терезесінен бір дерекқорға арналған екі қосылымды алыңыз. Жергілікті `.env.local` файлында pooled қосылымды `DATABASE_URL`, direct қосылымды `DATABASE_URL_UNPOOLED` атауымен сақтаңыз. `DIRECT_URL` тек балама атау. `.env.local` файлын Git-ке қоспаңыз. [Neon қосылымдары](https://neon.com/docs/connect/connect-from-any-app)
4. Терминалда басқа ортадан қалған `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `DIRECT_URL` айнымалылары `.env.local` параметрлерін басып кетпейтінін тексеріңіз. Prisma мен seed бір `defense` тармағына қосылатынын Console-дағы дерекқор атауы және endpoint арқылы растаңыз. Содан кейін осы командаларды орындаңыз.

   ```sh
   npm ci
   npm run db:generate
   npm exec -- prisma migrate deploy
   npm run seed:content
   npm run seed:market
   ```

5. Осы терминалда бір командаға `ALLOW_DEMO_SEED=true` орнатып, `npm run seed:demo` орындаңыз. PowerShell үлгісі төменде.

   ```powershell
   $env:ALLOW_DEMO_SEED = 'true'
   npm run seed:demo
   Remove-Item Env:ALLOW_DEMO_SEED
   ```

6. `npm run admin:create -- <username>` орындаңыз. Парольді сұралғанда ғана енгізіңіз. Бірінші seed кезінде белсенді әкімші болмаған болса, 5-қадамдағы `ALLOW_DEMO_SEED=true` және `npm run seed:demo` тәртібін қайталаңыз. Бұл демо профильдерге тапсырма байланыстырады. Содан кейін `npm run db:verify` орындап, сабақ, тест, демо пайдаланушы және портфель санын, сондай-ақ жетім жазбалар санын тексеріңіз.
7. Vercel қолдансаңыз, қорғаныс орналастыру ортасында сол `DATABASE_URL` және `DATABASE_URL_UNPOOLED` атауларын орнатыңыз. `QARJY_ORIGIN` мәні сайттың толық `https://` origin-і болсын. Сайтта оқу бағыттарын, әкімші бөлімін, виртуалды нарықты және жеке қаржы бетін ашыңыз. Сынақтарды жеке жергілікті PostgreSQL-де жүргізіңіз.

Команда сәтсіз аяқталса, оның қате кодын және кезеңін жазып алыңыз. Қосылым жолын немесе құпия параметрлерді диагностикалық хабарламаға қоспаңыз.
