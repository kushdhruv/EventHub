# Phase 2: Stage 2 & Stage 3 Expansion (M9–M11)

**Commits:** `04b1900` → `7205502`

---

### Prompt 6 — Temporary Seat Holds, Expiry Sweeps & Payment Initiation (`M9`)
> Verify the Stage 1 → Stage 2 Readiness Gate passes first, then implement `M9`:
> - Introduce temporary `RESERVED` booking holds (`POST /api/bookings/reserve`) with `expiresAt` (`RESERVATION_TTL_SECONDS`) computed via injected `Clock`.
> - Add `Payment` schema/model (`PENDING`, `SUCCEEDED`, `FAILED`, `CANCELLED`), `PaymentProviderAdapter` interface, and `SimulatedGatewayAdapter` so `BookingsService` stays decoupled from payment gateway SDKs.
> - Implement `ReservationExpiryService` (database-backed persistent expiry sweep — no in-memory `setTimeout`) to release seats atomically when holds expire without overlapping confirmed or cancelled states.
> - Verify via PostgreSQL integration tests: expired holds reject payment initiation, failed payments allow safe retries within the window, and concurrent expiry sweeps release inventory at most once.

---

### Prompt 7 — Webhooks, Partial/Full Refunds, Reconciliation & Concurrency Fix (`M10`)
> Implement `M10` (`refunds`, `webhooks`, and admin `reconcile` endpoints) and stress-test under concurrency:
> - Verify provider HMAC-SHA256 webhook signatures using `rawBody` (`crypto.timingSafeEqual`) before parsing `payment.*` and `refund.*` events, deduplicating replayed deliveries safely.
> - Support idempotent partial and full refunds (`POST /api/bookings/:id/refunds`) without altering historical booking totals, blocking over-refunds against remaining refundable balance.
> - **Concurrency Hardening (`6c8c344`):** Run a 120-request mixed instant/reserve load test, concurrent duplicate payment initiation stress test, concurrent partial-refund race test, and concurrent webhook + expiry sweep test. Fix race windows by locking the booking/payment row inside the transaction (`SELECT ... FOR UPDATE`) before computing refundable balance or checking idempotency keys, eliminating any `500` errors under contention.

---

### Prompt 8 — Digital QR Passes, Atomic Gate Scan & Transactional Outbox (`M11`)
> Implement `M11` (`ticketing`, `notifications`, and transactional `outbox_events`):
> - Issue `N` individual tickets (`uniqueTicketCode` + compact HMAC-signed `qrPayloadToken` containing no user PII) atomically when a booking confirms (via instant booking or payment webhook) and invalidate `ISSUED` tickets when a booking cancels.
> - Implement `POST /api/tickets/verify` (`ADMIN`) with an atomic conditional PostgreSQL update (`WHERE id = $1 AND ticket_status = 'ISSUED'`) so concurrent gate scans at the venue allow only **1** redemption (`200`) and reject duplicates (`409`).
> - Implement the **Transactional Outbox** (`outbox_events` + `OutboxWorkerService`) and deduplicated `Notification` tracking (`NotificationProviderAdapter`) so booking/ticket state is committed atomically with pending notifications and retries never roll back confirmed bookings.
