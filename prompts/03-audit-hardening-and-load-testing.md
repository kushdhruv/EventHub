# Phase 3: System Audit, Load Benchmarking & Security Hardening

**Commit:** `f5fae92` (plus audit report in session artifacts)

---

### Prompt 9 — Live Feature Audit & `p50` / `p90` / `p99` Load Benchmark
> Inspect the entire running Docker system and produce a comprehensive engineering audit with real load testing (`p50`, `p90`, `p99`, RPS, error rates) to surface bottlenecks, security gaps, and operational risks:
> - Benchmark `GET /api/events` search, `POST /api/auth/login`, `POST /api/bookings` under high contention, `POST /api/tickets/verify` concurrent double-scan race, and outbox draining in live Docker containers.
> - Flag every gap honestly: bcrypt CPU/cost vs Argon2id, lack of auth/webhook rate limiting, manual-only background sweeps without a scheduled `BackgroundWorkerRunner`, missing `pg_trgm` GIN indexes for `ILIKE '%...%'` search, and test suite cleanup interfering with local dev DB tables.

---

### Prompt 10 — Fix Critical Security, Indexing, Worker & Test-Isolation Gaps
> Fix every critical and high-priority gap found in the audit without breaking existing tests:
> 1. Upgrade password hashing to **Argon2id** (`Argon2PasswordHasher`) while retaining seamless transparent verification for legacy bcrypt hashes (`$2...`) and updating unit tests.
> 2. Add `Clock`-driven `createRateLimiter` middleware protecting `/api/auth` and `/api/webhooks` (`429` with `Retry-After` & clean reset behavior).
> 3. Implement `BackgroundWorkerRunner` (`worker/background-worker.ts`) wired into `server.ts` startup/graceful shutdown so expired seat holds and `outbox_events` are drained automatically every `WORKER_POLL_INTERVAL_MS`.
> 4. Add PostgreSQL `pg_trgm` GIN indexes (`20261211040000_perf_indexes`) for fast case-insensitive search on event `name`, `venue`, `code`, and `category`, plus pool sizing tuning in `docker-compose.yml`.
> 5. Isolate Vitest integration/concurrency suites onto a dedicated `eventhub_test` database (`vitest.global-setup.ts`) so running tests never wipes live Docker demo data.
> 6. Re-run the full benchmark & test suite and document before/after `p50`/`p90`/`p99` results.
