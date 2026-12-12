# EventHub Engineering Prompts & Phase Index

This directory documents the structured, phase-by-phase engineering prompts used to design, test, harden, benchmark, and polish **EventHub** (`c:\Incubyte`, commits `bced396` → `b5ad88b`) in compliance with **Section 29 of [`PRD_SRS.md`](../PRD_SRS.md)**.

Every milestone followed strict **Red → Green → Refactor** Test-Driven Development with PostgreSQL 16 verification, concurrency stress testing, and live Docker validation.

| Phase | Milestone / Commits | Focus | Document |
| :--- | :--- | :--- | :--- |
| **Phase 1** | M1–M8 (`d1f91d2` → `c35a85e`) | Architecture, Identity, Atomic Booking, Concurrency, Stage 1 UI & Readiness Gate | [`01-foundation-and-core-m1-m8.md`](01-foundation-and-core-m1-m8.md) |
| **Phase 2** | M9–M11 (`04b1900` → `7205502`) | Seat Holds, Payment Webhooks, Refunds, Reconciliation, QR Tickets & Outbox | [`02-stage2-3-payments-ticketing-m9-m11.md`](02-stage2-3-payments-ticketing-m9-m11.md) |
| **Phase 3** | Hardening (`f5fae92`) | System Audit, Live `p90`/`p99` Load Benchmarking, Argon2id, Rate Limiting & `pg_trgm` | [`03-audit-hardening-and-load-testing.md`](03-audit-hardening-and-load-testing.md) |
| **Phase 4** | Polish (`c55dfef` → `b5ad88b`) | UI/UX Editorial Redesign, Custom Event Artwork, Realistic Seed Data & DRY Cleanup | [`04-uiux-redesign-data-and-cleanup.md`](04-uiux-redesign-data-and-cleanup.md) |

> **Prompt Engineering Approach:** Treat `PRD_SRS.md` as a single source of truth, enforce failing integration/concurrency tests before production code, never mock away critical PostgreSQL transactions or security checks, and verify live behavior end-to-end before moving to the next milestone.
