# Qarjy security and engineering audit

## Baseline

Worktree branch `audit/hardening`, starting at `751869e`. Node v24.22.0. The Git scan checked 202 historical text blobs and 124 working paths for common credential formats, without printing candidate values. No matches in those patterns. Ignored environment files were excluded. PostgreSQL tests used fresh loopback databases.

## Findings

Severity reflects the impact in a managed deployment. Line numbers refer to the starting revision.

| ID | Severity | Starting location | Evidence and proposed fix |
| --- | --- | --- | --- |
| A01 | High | `app/api/learning-tasks/route.ts:83` | Admin task assignment checked user existence but did not require that user's active grant. Check active consent in reads and lock it in all writes. Keep demo profiles private to their creators. |
| A02 | High | `app/api/supervision/route.ts:173`, `components/supervision-workspace.tsx:201` | CSV authorization and generation used different snapshots. Query scoped amounts and generate CSV on the server while holding the active consent lock. |
| A03 | High | `lib/finance-http.ts:13` | Public HTTPS behind a proxy could fall back to the request-derived origin and issue a cookie without Secure. Require a configured trusted HTTPS origin for non-loopback production requests. |
| A04 | Medium | `lib/finance-http.ts:106`, `lib/finance-postgres.ts:84` | Rotation was separate from creation and expired sessions accumulated. Rotate in one transaction and prune the signing-in user's expired sessions. |
| A05 | Medium | `components/supervision-workspace.tsx:60` | Report escaping checked only the literal first character, which misses whitespace-prefixed formulas. Reuse one CSV encoder with string escaping and exact numeric cells. |
| A06 | Medium | `lib/server-finance.ts:8` | Legacy file was read without a size limit. Use a bounded read, require a regular file and retain the one-time claim. |
| A07 | Medium | `next.config.ts:3` | No response hardening headers. Add framing, referrer, content type and permissions policies. Keep nonce CSP as a deployment decision because it changes caching behavior. |
| A08 | Medium | `components/supervision-workspace.tsx:114` | Polling ran in background tabs and could overlap. Pause and cancel while hidden, refresh on focus and back off on failures. |
| A09 | Medium | `app/api/supervision/route.ts:25`, `app/api/learning-tasks/route.ts:31`, `app/api/complaints/route.ts:10` | Growing collections use unbounded list reads. Paginate resource by resource with a compatible UI. |
| A10 | Medium | `lib/finance-http.ts:37` | Rate limits are process-local. Global budget protects scrypt resources yet can affect unrelated users under load. Deployment must select a shared rate-limit store. |
| A11 | Medium | `app/api/finance/route.ts:32` | The master legacy import key remains useful until conversion. Remove the network import after the last authorized migration. |
| A12 | Medium | `app/api/complaints/route.ts:24` | Global complaint review lacked an audit event. Record it in the same transaction and make repeated review idempotent. |
| A13 | Low | `app/supervision/page.tsx:1`, `components/learning-workspace.tsx:1` | Several cabinet, simulation and admin strings are Kazakh-only. Translate and add UI coverage, beyond dictionary-parity tests. |
| A14 | Low | `app/layout.tsx:11`, `app/login/page.tsx:1` | Missing page metadata and app error boundaries. Document route protection and establish application error and indexing defaults. |
| A15 | Low | `package.json:5`, `.gitignore:33`, `README.md:1` | Stale onboarding docs, broad package-version mismatches and incomplete DB file ignores. Align toolchain and consolidate documentation. |
| A16 | Low | `lib/finance.ts:55`, `app/api/admin/accounts/route.ts:35` | Browser and database month boundaries use different host zones. Treat transaction dates as calendar values and make the reporting zone explicit. |
| A17 | Low | `lib/finance-storage.ts:79`, `app/api/admin/content/route.ts:18` | Several payload validators accept fields they do not use. Tighter versioned schemas require reviewing legacy import and API clients. |
| A18 | Medium | `prisma/schema.prisma:37` | Baseline `prisma migrate diff` reported drift in the invitation creator foreign key. Align the schema to the already migrated database. |
| A19 | Medium | `components/supervision-workspace.tsx:148` | Very large combined classroom totals can exceed a JavaScript safe integer. Compute future cohort overview totals with exact PostgreSQL aggregates, as the CSV export does. |

## Fixed

See verification and commits below.

## Remaining

See the per-finding status at the end of this report. Existing authenticated finance reads and writes are scoped to the session owner. Composite foreign keys bind transaction accounts and categories to the same ledger. Snapshot replacement applies the ledger revision and all child records in one transaction.

### Defense branch addendum

| ID | Severity | File | Finding and fix |
| --- | --- | --- | --- |
| D01 | Medium | `app/api/finance/route.ts:32`, `app/api/complaints/route.ts:22` | Unexpected envelope fields were ignored. Strict keys for these operations and isolated API regression assertions now enforce the contracts. |

The defense branch preserves the size-limited one-time legacy import. Pagination and stricter validation of the remaining older endpoints are still tracked as A09 and A17.

## Questions for the owner

- Should account-lifecycle management and complaint review be split into separate staff roles? These global workflows currently use the active administrator role. Financial data and real-user learning tasks use user-granted supervision.
- Which license should the project use and should the `lab08_test_files` directory remain?
- Confirm the personal data export/deletion policy, legal retention and treatment of audit records before enabling self-service deletion.
- Approve one product improvement from the roadmap before implementation.

## Verification

- Baseline `node -v` reported v24.22.0. Two attempts at baseline `npm ci` stalled and were stopped. The remaining baseline checks used the existing installed dependency tree in the isolated worktree.
- Baseline generation, lint, typecheck, and production build passed. `npm test` first passed 32/33 with the integration server origin inherited by a unit test. With that override removed, 33/33 passed.
- All six migrations applied to two fresh PostgreSQL 17.9 databases. `npm run test:db` passed 2/2, including SQLite import and replay rejection. Initial schema diff reported the invitation creator foreign key. After A18, Prisma reported no difference.
- Two new regression tests failed against the baseline. They passed against the hardened build. The API suite includes role checks, same-origin enforcement, ledger isolation, session expiration and logout, invitation use, consent removal, report generation and learning task ownership.
- The secret scan is pattern-based. It did not inspect ignored local configuration, arbitrary secret formats or Git objects larger than 6 MB. There were no candidate matches to report from the scanned material.
- `npm audit --audit-level=high` returned zero reported vulnerabilities after the dependency changes. GitHub-hosted jobs have to run on the repository after publication.

## Finding status

- **Fixed** · A01–A06, A08, A12 and A18 in `97d4a19`. A14–A16 are covered by `c932af1`, which also adds account security, browser testing and references for the current lesson set.
- **Partial** · A07 enables frame, base URI, object and form restrictions plus transport and browser headers. A strict nonce-based script and style CSP still needs a Next.js caching decision. A11 adds a strict file bound and uses the existing atomic claim. Remove the HTTP key path after the last legacy import. A13 localizes new UI and keeps the existing key-parity tests. Earlier admin and learning-task strings still require translation.
- **Open** · A09 add cursor pagination and scope limits to long-lived lists. A10 share rate-limit state across instances before a public release. A17 tighten request manifests field by field while preserving legacy compatibility. A19 keep overview totals in minor-unit BigInts for large cohorts.

## Additional engineering decisions

- Finance, learning tasks and admin reports are scoped server-side. Account lifecycle, invitations, shared content, and complaint handling use the administrator role and have no financial grant dependency. The user-facing consent history is bounded to the most recent 50 grant or revoke events.
- Password changes revoke other sessions and rotate the current session. A session list returns up to 100 active entries with expiration and current-session status, without device fingerprints.
- The in-memory throttle had positive and negative tests. Its limit is enforced per username and process. A production store such as Postgres requires a follow-up deployment decision.
- Existing role handling, the consent user interface and auth APIs were exercised through the build. The complete manual light/dark, keyboard and three-language review of every page remains open.
- A full personal-data export, account deletion and legal retention workflow are pending scope and retention approval. Existing transaction CSV exports remain available. Application-wide structured server logging and rollback work on a deployment environment remain open.
- Lesson metadata points to published sources. Existing fictional exercise numbers and investment scenarios stay synthetic. Tax and pension material requires additional research before publication.

## Product shortlist for approval

| Rank | Improvement | Estimated effort | User outcome |
| --- | --- | --- | --- |
| 1 | Monthly budgets by category | 2–4 days | Compare planned and actual spending and see when a category reaches its limit |
| 2 | URL-backed transaction searches and filters | 1–2 days | Return to the same reporting period and category after refresh |
| 3 | CSV import with preview and duplicate checks | 3–5 days | Import several records after reviewing errors and duplicates |
| 4 | Recurring transactions | 3–5 days | Track repeating payments with calendar and skip controls |
| 5 | Debt payoff and emergency-fund tools | 2–4 days | Compare repayment and savings timelines with explicit assumptions |
| 6 | Manual exchange-rate display | 2–3 days | See a combined estimate while preserving the original currency records |

## Local verification results

| Command | Result |
| --- | --- |
| `node -v` | v24.22.0 |
| `npm ci` | Baseline attempts were stopped while installing. A fresh `npm ci --ignore-scripts` with the final lockfile finished, installing 503 packages. Prisma generation was run explicitly. |
| `npm run check` | Prisma generation, ESLint, TypeScript, 38/38 tests, and production build passed |
| `npm run test:db` | 2/2 against isolated PostgreSQL 17.9 |
| `npm run test:api` | 4/4 against the isolated production build, including password rotation and global sign-out |
| `npm run test:e2e` | 1/1 in Edge. Invitation, registration, approval, login, account, transaction, dashboard, goal and logout worked. The Playwright loader and account selector were corrected after initial test failures. |
| `npm exec -- prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | No difference |
| `npm audit --audit-level=high` | 0 reported vulnerable packages |
| `npm run test:coverage` | 92.93% line coverage across the library files loaded by the unit suite |
| Workflow YAML parsing | Both workflow and Dependabot YAML loaded successfully |

The production build generated 29 static entries and 31 JavaScript or CSS files totaling 1,013,567 uncompressed bytes across all routes. This total is not a single-page download measurement. The installed ESLint 9 line has a deprecation notice. A separate upgrade should validate the Next ESLint package and plugin compatibility.
# `feat/finish` тексеруі · 2026-12-07

| Бастапқы мәселе | Деңгей | Жасалған өзгеріс және тексеру |
| --- | --- | --- |
| `cross-spawn` және `minimatch` тәуелділіктері | Critical, low | Нысаналы npm жаңартуынан кейін `npm audit --audit-level=high` 0 осалдық хабарлады |
| Ортақ кілтпен бұрынғы сервер файлын алу | Medium | Маршруттан, клиент интерфейсінен және конфигурациядан алынды. Finance API сынағы бұрынғы payload-ты 400 ретінде тексереді |
| KASE каталогының сыртқы сұрауы және модель бағасын тану | High | Сессия, бір хост, timeout, қысқа retry, TTL, сұрау шегі және офлайн іріктеме. Ағымдағы бағалар виртуалды белгімен көрсетіледі |
| Жинақ есебіндегі шығыс түрі және мақсат байланысы | High | Атомар сақтауда `purpose` және `goalId` енгізілді. PostgreSQL сынағы байланыс, өңдеу және кері қайтаруды тексереді |
| Пайдаланушының біржола жоюы | Medium | Өз аккаунты, пароль және пайдаланушы аты расталады. Қорғаныс тексерісі CSRF, сессия мен дерек жойылуына арналған |

Ашық мәселелерге барлық тізімде беттеу, бүкіл интерфейске арналған экран оқитын құрал аудиті, CSP `script-src` саясаты, қайталанатын логиндерге арналған ортақ rate-limit қоймасы және бірнеше қолданба данасымен сынақ кіреді. Нарық каталогының лимиті қолданба процесіне тиесілі. Құпиялылық пен пайдалану шарттары иесі қарайтын үлгілер.
