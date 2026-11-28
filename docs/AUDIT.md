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

## Fixed

See verification and commits below.

## Remaining

See the per-finding status at the end of this report. Existing authenticated finance reads and writes are scoped to the session owner. Composite foreign keys bind transaction accounts and categories to the same ledger. Snapshot replacement applies the ledger revision and all child records in one transaction.

## Questions for the owner

- Should account-lifecycle management and complaint review be split into separate staff roles? These global workflows currently use the active administrator role. Financial data and real-user learning tasks use user-granted supervision.
- Which license should the project use and should the `lab08_test_files` directory remain?
- Confirm the personal data export/deletion policy, legal retention and treatment of audit records before enabling self-service deletion.
- Approve one product improvement from the roadmap before implementation.
