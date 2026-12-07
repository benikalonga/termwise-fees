# Termwise

**Offline-first school fee management.** The bursar's office bills every student once per term, with
tuition by grade, mandatory levies and optional services. **Sibling discounts** are worked out per
family, **bursaries** reduce tuition, and parents choose a **payment plan** (pay in full early, three
instalments or monthly). Cashiers issue **gapless numbered receipts**, late fees are applied after a
grace period, and teachers get an **exam clearance** list. Receipts can be taken offline during the
start-of-term rush and get their number when they sync.

![stack](https://img.shields.io/badge/stack-TypeScript%20·%20React%20·%20Node.js%20·%20MariaDB-1f3a5f)
![offline](https://img.shields.io/badge/offline--first-PWA-c9a227)
![license](https://img.shields.io/badge/license-MIT-blue)

## Features

### Students
* Students by grade with family code, optional services, bursary, current-term balance and clearance.
* Accountants set **optional services** (transport, lunch, boarding, after-school) for the next billing;
  bursars award a **bursary %** of tuition with a reason (merit, need, staff child, sports).

### Term billing
* **Bill a term** once per student (idempotent): tuition by grade, the sibling discount (the most
  expensive child pays in full, the next −10 %, further children −15 %), then the bursary on what is
  left, mandatory levies (exam, ICT, activities) and optional services.
* **Late fees**: one fee per instalment unpaid 7 days after its due date.
* Billed, collected and late-fee counters.

### Invoice
* Lines, plan and instalments. Plans: **FULL** (−3 %, due at term start, only before the term starts),
  **THREE** (40 / 30 / 30 every 30 days) or **MONTHLY** (4 × every 28 days); the plan is fixed after the
  first payment.
* Receive cash, bank or mobile-money payments: oldest instalment first (late fee included), with a
  preview; overpayments are refused.

### Receipts and clearance
* Receipt numbers `SCH_01-2026-00042`, gapless per school and year, issued by the server.
* Cash-up totals per method for today; exam clearance list per grade.

### Reports (online)
* `GET /api/reports/collections?term=2026-T1`: billed, collected, overdue and not-cleared counts per grade.

## Roles and scope

| Role | Can |
| --- | --- |
| `ACCOUNTANT` | set optional services, bill terms, apply late fees |
| `BURSAR` | award bursaries |
| `CASHIER` | choose plans, receive payments |

The device **sync scope** is the school code (`SCH_01`). Students (`STU_0001`) and families (`FAM_001`)
are codes: **no names, parents' contacts, addresses or bank details** are stored.

## Domain commands

| Command | Rules enforced server-side |
| --- | --- |
| `options.set` | `ACCOUNTANT`, known services only |
| `bursary.award` | `BURSAR`, 0-100 %, reason |
| `term.bill` | `ACCOUNTANT`, once per student and term, sibling discounts by family |
| `plan.choose` | `CASHIER`, no payment yet, FULL only before the term starts |
| `payment.receive` | `CASHIER`, not in the future, no overpayment, gapless receipt number |
| `latefees.run` | `ACCOUNTANT`, once per instalment after the grace period |

## Data model (MariaDB)

| Table | Purpose |
| --- | --- |
| `students` | student code, family, grade, optional services, bursary |
| `invoices` | term lines, total, plan, early discount, instalments (JSON) |
| `receipts` | numbered receipts with allocation and cashier |
| `receipt_sequences` | last receipt number per school and year |
| `sync_mutations`, `sync_change_log` | exactly-once command log and the change feed devices pull |

## Architecture

```
apps/
  web/      React 18 + Vite PWA (TypeScript). Dexie (IndexedDB) holds every synced row and the outbox.
  server/   Node.js 20 + Express API (TypeScript). MariaDB through the official `mariadb` driver.
packages/
  shared/   Domain rules, validation schemas (zod) and money helpers used by both sides, with unit tests.
```

### Offline-first sync

1. **Every write is a command.** The app never edits server rows directly. It writes an optimistic
   local row (flagged *pending sync*) and appends a command with a client-generated `mutationId` to an
   IndexedDB **outbox**, in the same local transaction.
2. **Push.** When the device is online the outbox is sent in order to `POST /api/sync/push`. Each
   command runs in its own MariaDB transaction and is recorded in `sync_mutations`, so a replayed
   command returns its first result: commands are applied **exactly once**.
3. **Validate on the server.** Business rules are enforced against authoritative data. A broken rule
   rejects the command; the device shows it under *Sync issues* where it can be retried or discarded
   (discarding also removes the optimistic row).
4. **Pull.** Applied commands append row snapshots to `sync_change_log`. Devices pull them incrementally
   by sequence number (`GET /api/sync/pull?since=`), filtered by the device's **sync scope**.
5. **Background loop.** Sync runs on start, when the network returns, when the app becomes visible and
   every 15 seconds, with exponential back-off on failure. The service worker caches the app shell only;
   API data never goes through the HTTP cache.

Reports marked *online* in the app are computed by the server and need a connection; every other
screen reads IndexedDB and works offline.

## Getting started

Requirements: **Node.js 20.11+** and **MariaDB 10.6+** running locally or on your network. No Docker needed.

```bash
npm install
cp apps/server/.env.example apps/server/.env   # then replace every CAPITALISED placeholder
npm run db:migrate                              # creates the database and applies migrations/
npm run db:seed                                 # optional demo reference data (codes only)
npm run dev                                     # API on :4000, PWA on :5173 (proxied /api)
```

Open `http://localhost:5173`, then use **Settings** to choose the operator code, roles and sync scope
of this device. Install the app from the browser menu to use it as a standalone PWA.

| Script | What it does |
| --- | --- |
| `npm run dev` | API (tsx watch) and web (Vite) together |
| `npm run build` | Production build of the API (`apps/server/dist`) and the PWA (`apps/web/dist`) |
| `npm run typecheck` | Strict TypeScript check of every workspace |
| `npm test` | Unit tests of the shared domain rules (Vitest) |
| `npm run db:migrate` / `db:seed` | Apply SQL migrations / load demo reference data |

## Configuration

All configuration lives in `apps/server/.env` (see `.env.example`). Every value in the example is a
`CAPITALISED_PLACEHOLDER`; nothing real is committed.

| Variable | Meaning |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MariaDB connection |
| `CORS_ORIGIN` | Comma separated list of allowed browser origins |
| `ORG_NAME`, `ORG_CONTACT` | Placeholders printed on documents |

## Security and privacy

* **No personal data.** People, sites and counterparties are identified by opaque codes
  (`USER_001`, `SITE_001`…). Names, addresses, phone numbers and e-mails are deliberately not modelled;
  labels in the seed are `CAPITALISED_PLACEHOLDERS`.
* **No passwords or API keys.** The API expects an identity-aware proxy (OIDC, mTLS…) in front of it
  that injects verified `X-Actor-Id`, `X-Actor-Roles` and `X-Sync-Scope` headers. The headers set by the
  Settings screen are for local development only. Never expose the API directly.
* Every command is validated with zod and by server-side rules, runs in a transaction, and is
  audit-logged with actor, device and result in `sync_mutations`.

## License

[MIT](LICENSE): free to use, modify and distribute.
