# EventHub — Extensible Event Commerce & Ticket Booking Platform

EventHub is a modular-monolith event discovery and ticket booking platform built with **Node.js, TypeScript, Express, PostgreSQL, Prisma, React, Vite, and Tailwind CSS** using strict **Test-Driven Development (Red → Green → Refactor)**.

Stage 1–4 & Expansion Milestones (M1–M12, M14–M15) deliver authentication, multi-provider external identity linking, event discovery & management, concurrency-safe bookings, temporary seat holds, payment lifecycles & webhooks, idempotent refunds, signed QR passes, outbox-backed notifications, ticket tiers, assigned seat selection, waitlists, multi-currency display conversion, and personalized recommendations + analytics while maintaining clean modular boundaries.

---

## Architecture Overview

### Modular Monolith Boundaries

```mermaid
flowchart TD
    UI["React + Vite + Tailwind Frontend"] -->|HTTP / Bearer JWT + Idempotency-Key| API["Express API & Middleware"]
    API --> Identity["Identity Module (Auth, JWT, Argon2id)"]
    API --> Events["Events Module (CRUD, Search, Filters)"]
    API --> Bookings["Bookings Module (Lifecycle, Idempotency)"]
    Identity --> Users["Users Module (Repository)"]
    Events --> Inventory["InventoryService (GeneralAdmission)"]
    Bookings --> Inventory
    Bookings --> Authz["Shared AuthorizationService"]
    Events --> Authz
    Bookings --> Bus["DomainEventPublisher (InMemory Bus)"]
    Events --> Bus
    Users --> DB[("PostgreSQL 16 + Prisma")]
    Events --> DB
    Inventory --> DB
    Bookings --> DB
```

### Transactional Booking & Concurrency Flow

```mermaid
sequenceDiagram
    actor User
    participant API as POST /api/bookings
    participant Auth as Auth & Policy
    participant Idem as IdempotencyRecord
    participant Inv as InventoryService
    participant DB as PostgreSQL

    User->>API: Request (eventId, tickets, Idempotency-Key)
    API->>Auth: Verify 1h JWT (Clock) & DB user + policy
    API->>DB: BEGIN TRANSACTION
    API->>Idem: Insert (userId, key, fingerprint, IN_PROGRESS)
    alt Concurrent or repeated Idempotency-Key
        DB-->>API: Unique constraint (P2002)
        API->>DB: Load existing record & verify fingerprint
        API-->>User: 200 Existing Booking (or 409 Mismatch)
    else New request
        API->>Inv: Atomic UPDATE events SET seats_available = seats_available - N WHERE starts_at > now AND seats_available >= N
        alt Insufficient seats or started
            Inv-->>API: 0 rows -> 409 InsufficientInventory / 422 EventStarted
            API->>DB: ROLLBACK
        else Reserved
            API->>DB: INSERT Booking (unitPriceMinor, totalPriceMinor, currencyCode, CONFIRMED)
            API->>Idem: Mark COMPLETED with bookingId
            API->>DB: COMMIT
            API-->>User: 201 Confirmed Booking
        end
    end
```

---

## Quick Start (Docker Compose)

1. Copy `.env.example` to `.env` if customizing values (defaults work out of the box):
   ```bash
   cp .env.example .env
   ```
2. Build and start PostgreSQL, Backend (`:4000`), and Frontend (`:5173`):
   ```bash
   docker compose up -d --build
   ```
   *(If local host port `5432` is already occupied, run with `POSTGRES_PORT=5433 docker compose up -d --build`.)*
3. Optionally seed demo accounts and sample upcoming events:
   ```bash
   cd backend
   npx prisma db seed
   ```
   Seeded demo credentials:
   - **Admin:** `admin@eventhub.local` / `Admin@12345`
   - **Attendee:** `user@eventhub.local` / `User@12345`
4. Open [http://localhost:5173](http://localhost:5173) and verify backend health at [http://localhost:4000/health](http://localhost:4000/health).

---

## Local Development & Verification

### Backend
```bash
cd backend
npm ci
npx prisma generate
npx prisma migrate deploy
npm run lint
npm run typecheck
npm run test:coverage
npm run build
```

### Frontend
```bash
cd frontend
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

---

## API Reference

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Database & clock readiness check |
| `POST` | `/api/auth/register` | Public | Register `USER` account (normalized email, Argon2id hash, 1h JWT) |
| `POST` | `/api/auth/login` | Public | Authenticate user & issue 1h JWT |
| `GET` | `/api/auth/me` | Bearer JWT | Return authenticated user profile |
| `GET` | `/api/events` | Bearer JWT | Search/filter/sort/paginate upcoming events |
| `GET` | `/api/events/:id` | Bearer JWT | Retrieve event details |
| `POST` | `/api/events` | `ADMIN` (DB-verified) | Create event (`code` unique, `currencyCode`, `createdByUserId`) |
| `PATCH` | `/api/events/:id` | `ADMIN` (DB-verified) | Update metadata (strictly rejects `seatsAvailable`) |
| `POST` | `/api/events/:id/inventory` | `ADMIN` (DB-verified) | Add ticket inventory via `InventoryService` |
| `DELETE` | `/api/events/:id` | `ADMIN` (DB-verified) | Delete event only if zero historical bookings exist |
| `POST` | `/api/bookings` | Bearer JWT | Atomically reserve inventory & create `CONFIRMED` booking (`Idempotency-Key` supported) |
| `POST` | `/api/bookings/reserve` | Bearer JWT | Create temporary `RESERVED` booking with `expiresAt` (`Idempotency-Key` supported) |
| `GET` | `/api/bookings` | Bearer JWT | List caller's bookings sorted newest first (including `CANCELLED` & `EXPIRED`) |
| `GET` | `/api/bookings/:id` | Bearer JWT + Owner/Admin | View single booking with ownership check |
| `POST` | `/api/bookings/:id/cancel` | Bearer JWT + Owner/Admin | Atomically cancel before event start & restore inventory once |
| `POST` | `/api/bookings/:id/payments` | Bearer JWT + Owner/Admin | Initiate idempotent payment attempt via `PaymentProviderAdapter` |
| `GET` | `/api/bookings/:id/payments` | Bearer JWT + Owner/Admin | List payment attempts for booking |
| `POST` | `/api/bookings/:id/refunds` | Bearer JWT + Owner/Admin | Request idempotent partial or full refund on succeeded payment |
| `GET` | `/api/bookings/:id/refunds` | Bearer JWT + Owner/Admin | List refund records for booking |
| `POST` | `/api/webhooks/payments/:provider` | HMAC Signature | Process signed `payment.*` / `refund.*` webhooks with duplicate protection |
| `POST` | `/api/admin/payments/reconcile` | `ADMIN` (DB-verified) | Reconcile pending payments and refunds against provider status |
| `POST` | `/api/admin/jobs/run` | `ADMIN` (DB-verified) | Manually trigger immediate reservation expiry and outbox sweep |
| `GET` | `/api/bookings/:id/tickets` | Bearer JWT + Owner/Admin | List individually issued tickets (`uniqueTicketCode`, signed QR token) |
| `POST` | `/api/tickets/verify` | `ADMIN` (DB-verified) | Verify HMAC QR payload and atomically mark ticket `USED` |
| `GET` | `/api/notifications` | Bearer JWT | List caller's email/SMS notification delivery history |
| `GET` | `/api/events/:id/options` | Bearer JWT | List event ticket categories (price tiers) & assigned seat map |
| `POST` | `/api/events/:id/categories` | `ADMIN` (DB-verified) | Create ticket tier with capacity & price |
| `POST` | `/api/events/:id/seats/generate` | `ADMIN` (DB-verified) | Generate numbered assigned seats for an event |
| `POST` | `/api/events/:id/waitlist` | Bearer JWT | Join sold-out event waitlist (`409` if seats open or duplicate) |
| `GET` | `/api/waitlist` | Bearer JWT | List caller's waitlist entries and queue positions |
| `DELETE` | `/api/waitlist/:id` | Bearer JWT + Owner | Leave an active waitlist queue |
| `GET` | `/api/currencies` | Public | List supported currencies and display conversion rates (M14) |
| `PATCH` | `/api/users/me/preferences` | Bearer JWT | Persist user's `preferredCurrency` setting (M14) |
| `POST` | `/api/auth/external/demo-token` | Public | Issue signed demo OAuth token (`GOOGLE` / `GITHUB`) (M14) |
| `POST` | `/api/auth/external` | Public | Sign in by immutable `(provider, subject)`; rejects unlinked email collisions with `409` (M14) |
| `GET` | `/api/auth/external` | Bearer JWT | List linked external identities for caller (M14) |
| `POST` | `/api/auth/external/link` | Bearer JWT | Explicitly link an external provider to authenticated account (M14) |
| `DELETE` | `/api/auth/external/:provider` | Bearer JWT | Unlink external identity (blocks removing sole passwordless auth method) (M14) |
| `GET` | `/api/events/recommendations` | Bearer JWT | Personalized upcoming event picks based on category affinity, popularity & scarcity (M15) |
| `POST` | `/api/analytics/track` | Bearer JWT | Record privacy-safe interaction analytics (`EVENT_IMPRESSION`, `EVENT_VIEW`, `SEARCH_QUERY`) (M15) |
| `GET` | `/api/analytics/summary` | `ADMIN` (DB-verified) | Admin funnel conversion metrics and category revenue breakdown (M15) |

---

## Screenshots

| Sign In / Registration | Upcoming Events Discovery |
| :---: | :---: |
| ![Login](docs/screenshots/01-login.png) | ![Events](docs/screenshots/02-events.png) |

| Booking History | Admin Dashboard |
| :---: | :---: |
| ![Bookings](docs/screenshots/03-bookings.png) | ![Admin](docs/screenshots/04-admin.png) |

---

## Verified Test & Coverage Report

- **Backend (`vitest run` against isolated `eventhub_test` PostgreSQL 16 DB):**
  - **31 test files passed, 88 tests passed** (Stage 1 M1–M8 + Stage 2 M9–M10 + Stage 3 M11 + M12 Tiers/Seats/Waitlists + M14 Multi-Currency & External Identity + M15 Analytics & Recommendations + Hardening Unit, Integration, Load/Concurrency suites).
  - **Stage 1–4 Measured Line/Statement Coverage:** **91.62%** (target: ≥ 90%), **Branch:** **81.25%**, **Function:** **97.07%**.
    - `bookings` module: `97.25%` (`booking-payment-coordinator.ts`: `100%`)
    - `ticketing` module: `95.5%`
    - `shared/events` (domain events & outbox): `96.09%`
    - `events.service.ts`: `95.76%`
    - `identity` module (Argon2id + bcrypt compatibility): `93.33%`
    - `inventory.service.ts`: `98.93%`
    - `notifications` module: `88.94%`
    - `payments` module: `88.65%`
    - `refunds` module: `82.4%`
  - **Concurrency Acceptance Test:** 100 overlapping 1-ticket `POST /api/bookings` requests against 5 available seats resulted in **5 confirmed bookings**, **95 rejected (409)**, and **`seatsAvailable === 0`**.
  - **Concurrent Cancellation & Idempotency Tests:** 10 concurrent cancellation requests restored inventory **once**; 10 concurrent duplicate `Idempotency-Key` requests produced **1 booking**; 15 concurrent duplicate payment initiations and 10 duplicate refund requests each produced **1** record with zero `500` errors.
- **Frontend (`vitest run` + `vite build`):**
  - **10 test files passed, 18 tests passed** (Vitest + React Testing Library + jsdom).
- **Live Docker Load Benchmark (`p50` / `p90` / `p99` after Argon2id, `pg_trgm`, pool tuning, background worker):**
  - `GET /api/events` (`c=25`, `n=200`): **234.17 RPS**, p50 `90.67 ms`, p90 `155.92 ms`, p99 `225.42 ms` (`200/200` `200 OK`)
  - `POST /api/auth/login` (`c=10`, `n=40`): **86.84 RPS**, p50 `97.53 ms`, p90 `137.37 ms`, p99 `171.73 ms` (`40/40` `200 OK`)
  - `POST /api/bookings` (`c=50`, `n=150`, 20 seats): **155.55 RPS**, p50 `188.42 ms`, p90 `628.75 ms`, p99 `887.96 ms` (`20` `201`, `130` `409`, `0` seats left)
  - `POST /api/tickets/verify` (`c=30`, `n=30`, 10 QRs × 3 race): **221.01 RPS**, p50 `98.58 ms`, p90 `117.52 ms`, p99 `121.71 ms` (`10` `200`, `20` `409`)
  - Background worker drained **120/120 `outbox_events`** to `PUBLISHED` and **120/120 `notifications`** to `SENT`.

---

## Future Expansion Readiness Gate (Stage 1 → Stage 2)

1. **Centralized booking lifecycle:** Handled in `BookingLifecycle` (`booking-lifecycle.ts`).
2. **Inventory abstraction:** All seat allocations/releases flow through `InventoryService` (`GeneralAdmissionInventoryService`).
3. **Payment provider independence:** Zero payment gateway SDK dependencies inside `BookingsService`.
4. **Currency-aware money abstraction:** Exact integer minor-unit `Money` class and currency metadata registry (`shared/money/money.ts`).
5. **Centralized authorization:** Evaluated in `AuthorizationService` (`shared/authorization/policy.ts`) with DB-verified admin checks.
6. **Typed domain events:** `DomainEventPublisher` (`shared/events/domain-event.ts`) emits `event.created`, `event.updated`, `inventory.increased`, `booking.confirmed`, `booking.cancelled`.
7. **Clear transaction boundaries:** `BookingsService` wraps idempotency, inventory reservation/release, and booking writes inside `prisma.$transaction`.
8. **Idempotency:** PostgreSQL-backed `IdempotencyRecord` with `(userId, key)` unique constraint and payload fingerprinting.
9. **Injectable Clock:** `Clock` interface (`SystemClock`, `FixedClock`) governs event start cutoffs, booking timestamps, and JWT expiry.
10. **No process-local expiry timers:** Deferred cleanly to Stage 2 persistent job runner.
11. **Regression suite:** 60 backend tests + 7 frontend tests guard all Stage 1 invariants.
12. **Non-destructive schema:** Historical `Booking` records retain `unitPriceMinor`, `totalPriceMinor`, `currencyCode`, and `ON DELETE RESTRICT`.

---

## My AI Usage

- **AI Assistant Used:** Antigravity (Google DeepMind coding agent) operating in `c:\Incubyte`.
- **Methodology:** Every milestone (M1–M8) was executed incrementally following **Red → Green → Refactor** TDD:
  1. Failing unit/integration/concurrency tests were written and executed first (`RED`).
  2. Minimal modular-monolith production code was implemented (`GREEN`) and verified against real PostgreSQL 16 and Vitest/RTL.
  3. Edge cases, Docker builds, `.dockerignore`, controlled input UX bugs caught by tests, and coverage gaps were refined (`REFACTOR`).
- **Verification & Oversight:**
  - All critical claims were verified directly by executing `eslint`, `tsc --noEmit`, `vitest run --coverage`, `vite build`, `docker compose up -d --build`, and live browser checks via Playwright MCP.
  - Concurrency safety (`UPDATE ... WHERE seats_available >= qty RETURNING ...`), PostgreSQL `CHECK` constraints, JWT `Clock` testing, and DB-backed `ADMIN` verification were explicitly reviewed and tested rather than mocked.
- **Prompt & Session Exports:** Stored under [`prompts/`](prompts/README.md).
