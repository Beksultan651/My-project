# Neon және Qarjy дерекқоры

Neon бұлтта PostgreSQL ұсынады. **Project** бірнеше дерекқор тармағын біріктіреді. **Branch** бір күйден басталып, жеке қосылыммен жұмыс істейді. **Database** қолданба кестелерін сақтайды. **Schema** дерекқор ішіндегі атаулар кеңістігі. Qarjy әдетте `public` схемасын қолданады. [Neon тармақтары](https://neon.com/docs/introduction/branching)

Console ішінде жоба → **Branches** → `defense` → **Connect** тармағын ашыңыз. Дұрыс database және role таңдалғанын тексеріңіз. `DATABASE_URL` үшін pooled, `DATABASE_URL_UNPOOLED` үшін direct қосылымын сақтаңыз. SQL Editor ашқанда жоғарғы жағында `defense` және тиісті database тұрғанын қайта тексеріңіз. [Қорғаныс нұсқаулығы](RUNBOOK-NEON-SEED.md)

## Негізгі кестелер

```mermaid
erDiagram
    users ||--o{ sessions : authenticates
    users ||--o| ledgers : owns
    ledgers ||--o{ accounts : contains
    ledgers ||--o{ categories : contains
    ledgers ||--o{ goals : contains
    accounts ||--o{ transactions : records
    categories ||--o{ transactions : labels
    goals o|--o{ transactions : "goalId"
    users ||--o{ LessonProgress : earns
    Track ||--o{ CourseModule : includes
    CourseModule ||--o{ Lesson : includes
    Lesson ||--o{ LessonProgress : records
    Lesson ||--o| Quiz : includes
    Quiz ||--o{ QuizQuestion : includes
    users ||--o| SimAccount : opens
    SimAccount ||--o{ SimOrder : submits
    SimAccount ||--o{ SimPosition : holds
    Instrument ||--o{ SimOrder : identifies
```

`accounts.initialBalance`, `transactions.amount`, `goals.targetAmount`, `goals.savedAmount`, `budgets.income`, `VirtualGrant.amount`, `StudySample.amount`, `SimAccount.cash`, `SimOrder.price`, `SimOrder.fee`, `SimOrder.realizedPnl`, `SimPosition.cost` және `SimPayment.amount` бүтін кіші бірлікпен сақталады. **100 теңге = 10 000 тиын.** Төмендегі `/ 100.0` тек көрсету үшін.

## Алты SELECT сұрауы

1. Пайдаланушы және демо профиль саны. `total` барлық аккаунт, `demo` демо белгісі бар аккаунт.

   ```sql
   SELECT count(*) AS total, count(*) FILTER (WHERE "isDemo") AS demo FROM public.users;
   ```

2. Әр бағыттағы жария сабақ саны. `slug` URL коды, `lessons` жария сан.

   ```sql
   SELECT t.slug, count(l.id) AS lessons
   FROM public."Track" t
   LEFT JOIN public."CourseModule" m ON m."trackId" = t.id AND m.published
   LEFT JOIN public."Lesson" l ON l."moduleId" = m.id AND l.published
   WHERE t.published GROUP BY t.slug ORDER BY t.slug;
   ```

3. Шоттың есептелген қалдығы. `balance_kzt` KZT шотының бастапқы сомасы және таңбалы операциялары.

   ```sql
   SELECT a.id, a.name, (a."initialBalance" + coalesce(sum(CASE WHEN t.type = 'income' THEN t.amount ELSE -t.amount END), 0)) / 100.0 AS balance_kzt
   FROM public.accounts a
   JOIN public.users u ON u.id = a."userId"
   LEFT JOIN public.transactions t ON t."userId" = a."userId" AND t."accountId" = a.id
   WHERE u.username = 'replace-me' AND a.currency = 'KZT'
   GROUP BY a."userId", a.id ORDER BY a.name;
   ```

4. Жинақ сомасы және таза жарналар. `saved_kzt` ағымдағы мақсат, `net_kzt` байланысты толықтыру мен алудың айырмасы.

   ```sql
   SELECT g.id, g.name, g."savedAmount" / 100.0 AS saved_kzt,
       coalesce(sum(CASE WHEN t.type = 'income' THEN -t.amount ELSE t.amount END), 0) / 100.0 AS net_kzt
   FROM public.goals g
   JOIN public.users u ON u.id = g."userId"
   LEFT JOIN public.transactions t ON t."userId" = g."userId" AND t."goalId" = g.id
   WHERE u.username = 'replace-me'
   GROUP BY g."userId", g.id ORDER BY g.name;
   ```

5. KASE құралдарының каталог метадерегі. `symbol` ішкі ID, `ticker` биржадағы код, `lastSyncedAt` метадерек күні.

   ```sql
   SELECT symbol, ticker, kind, isin, currency, "lastSyncedAt"
   FROM public."Instrument" WHERE source = 'KASE' ORDER BY ticker LIMIT 20;
   ```

6. Қолданылған мигр��циялар. `finished_at` қолдану аяқталған уақыт, `rolled_back_at` қайтару уақыты.

   ```sql
   SELECT migration_name, finished_at, rolled_back_at
   FROM public._prisma_migrations ORDER BY started_at DESC LIMIT 20;
   ```

## Толықтыруды растау және Prisma Studio

1. `/accounts` бетінен сынақ шотының қалдығын, `/goals` бетінен жинақ сомасын жазыңыз.
2. Мақсатты сол шоттан аз сомамен толықтырыңыз. 3 және 4-сұрауда шот пен мақсаттың өзгерісі тең болғанын тексеріңіз. Айлық кәдімгі шығыс толықтыруға өспейді.
3. Транзакцияны өңдеп немесе өшіріп, шот пен мақсатты қайта салыстырыңыз. Бұрын қолмен берілген бастапқы жинақ болғанда `saved_kzt` мен `net_kzt` айырмасы оның бастапқы сомасын көрсетеді.

Жергілікті ортада `npm exec -- prisma studio` орындап, браузердегі Prisma Studio кестелерін қараңыз. Өңдеу мүмкіндігі бар болғандықтан, қорғау кезінде SQL Editor-дағы жоғарыдағы SELECT сұраулары деректерді қауіпсіз көрсетуге қолайлы.
