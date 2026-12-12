# Phase 1: Foundation & Assessment Core (M1–M8)

**Commits:** `bced396` → `c35a85e`

---

### Prompt 1 — Specification Analysis & Milestone Roadmap (`M1`)
> Read `PRD_SRS.md` completely as the single source of truth. Do not change the stack or add premature complexity.
> 1. Inspect the workspace first.
> 2. Map every functional requirement, invariant, and non-functional requirement into Milestones `M1–M16`, separating Stage 1 immediate deliverables (`M1–M8`) from future roadmap stages (`M9–M16`).
> 3. Identify concurrency risks, money precision rules, and expansion boundaries.
> 4. Begin with `M1` only: scaffold the modular-monolith TypeScript backend (`Express`, `Prisma`, `PostgreSQL`), React + Vite + Tailwind frontend, Docker Compose setup, centralized error handler, Zod env parser, `Clock` interface, `Money` minor-unit value object, and CI workflow. Verify lint, typecheck, and health tests pass.

---

### Prompt 2 — Identity, JWT & DB-Verified Access Control (`M2`)
> Using Red → Green → Refactor TDD, implement `M2` (`users` and `identity` modules):
> - Normalize email addresses consistently (`trim().toLowerCase()`) and enforce lowercase + non-empty DB constraints.
> - Hash passwords securely and force every public `/api/auth/register` caller to `USER` role.
> - Issue 1-hour JWTs using the injected `Clock` so expiry can be tested deterministically with `FixedClock`.
> - In admin authorization middleware, always re-verify `role === 'ADMIN'` from PostgreSQL rather than trusting a stale JWT claim alone.
> - Write failing integration tests for duplicate email rejection, invalid payloads, expired tokens, and role escalation attempts before writing implementation.

---

### Prompt 3 — Events Module & `InventoryService` Seam (`M3`)
> Implement `M3` (`events` and `inventory` modules) following TDD:
> - Isolate all seat quantity reads, increments, and decrements behind `InventoryService` (`GeneralAdmissionInventoryService`) so future seat maps or ticket tiers can swap implementations without rewriting booking or event logic.
> - Restrict `POST`, `PATCH`, `POST /:id/inventory`, and `DELETE` on `/api/events` strictly to DB-verified `ADMIN` callers.
> - Reject `seatsAvailable` modifications inside `PATCH /api/events/:id`—require dedicated `POST /:id/inventory`.
> - Reject deleting an event with existing booking history (`409 Conflict`).
> - Support combinable search (`q`, `category`, `venue`, price range, date range), sorting, and pagination.

---

### Prompt 4 — Transaction-Safe Booking Engine & Concurrency Acceptance (`M4–M5`)
> Implement `M4` and `M5` (`bookings` module) with strict transactional safety:
> - Never perform read-modify-write seat checks in application memory. Execute a single atomic PostgreSQL conditional `UPDATE` (`WHERE id = $1 AND archived_at IS NULL AND starts_at > $2 AND seats_available >= $3 RETURNING ...`) inside `prisma.$transaction`.
> - Store historical pricing (`unitPriceMinor`, `totalPriceMinor`, `currencyCode`) at booking time so later event price updates never mutate past receipts.
> - Implement `Idempotency-Key` backed by a PostgreSQL `(userId, key)` unique constraint + SHA-256 request fingerprint (replay `200`, reject payload mismatch `409`).
> - Implement atomic cancellation before event start (`POST /api/bookings/:id/cancel`) that restores inventory exactly once.
> - Prove correctness with a real PostgreSQL concurrency acceptance test: fire **100 overlapping 1-ticket requests** against **5 remaining seats** (`Promise.allSettled`) and verify exactly 5 succeed, 95 return `409`, and `seatsAvailable === 0`.

---

### Prompt 5 — Accessible Frontend, Hardening & Readiness Gate (`M6–M8`)
> Complete `M6–M8`:
> - Build responsive React + Vite + Tailwind screens for Auth, Events Discovery + Search/Filter/Booking dialog, Booking History + Cancellation dialog, and Admin Event Dashboard (`>= 360px` mobile-friendly, WCAG labels/dialogs), tested with Vitest + React Testing Library.
> - Run Stage 1 → Stage 2 Future Expansion Readiness review (verify centralized `BookingLifecycle`, `Clock`, `Money`, `InventoryService`, `DomainEventPublisher`, `AuthorizationService`, and >= 90% backend line coverage).
> - Verify Docker Compose end-to-end, capture real browser screenshots, and update `README.md` with architecture diagrams, API docs, and test reports.
