# Phase 4: Visual UI/UX Transformation, Realistic Data & Codebase Cleanup

**Commits:** `c55dfef` → `b5ad88b`

---

### Prompt 11 — Modern Editorial UI/UX Overhaul & Zero-Perceived-Latency Experience
> Redesign the frontend into a cohesive, modern, non-generic product interface with seamless perceived latency:
> - Replace default purple/indigo AI styling with an intentional warm paper (`#FAF9F6`), hairline `stone-*`, and deep pine (`#0E5A47`) palette paired with `Inter` + `JetBrains Mono` (`tabular-nums`).
> - Add an in-memory SWR query cache (`query-cache.ts`), `useDebouncedValue` search/filtering, optimistic inventory/status updates on booking and cancellation, live `1s` reservation hold countdowns (`CountdownBadge`), real scannable SVG QR passes (`QrPassCard` via `qrcode`), and accessible keyboard (`Escape`/backdrop) modals (`Dialog.tsx`).
> - Verify WCAG contrast, `360px` mobile zero-overflow responsiveness, lint, typecheck, Vitest/RTL, Docker rebuild, and Playwright live inspection.

---

### Prompt 12 — Graphic Storytelling, Custom Event Artwork & Plain-English UX
> Simplify copy and elevate visual presentation so first-time users immediately understand every action without technical jargon:
> - Generate cohesive category artwork (`hero-events.jpg`, `cat-tech.jpg`, `cat-music.jpg`, `cat-workshop.jpg`, `cat-default.jpg`) under `frontend/public/images/` and map them via `event-media.ts`.
> - Upgrade `AuthPage` with a visual pavilion showcase banner and 3 plain-English feature cards; upgrade `EventsPage` into a `16:9` photo card gallery with one-click category pills (`All Events`, `Music`, `Technology`, `Workshop`, `Art & Culture`), uncluttered filter drawer, `-`/`+` ticket stepper, and seat urgency indicators.
> - Simplify QR pass cards so the scannable QR code takes center stage with a **Copy pass code** action, hiding raw JWT strings behind a collapsible toggle.

---

### Prompt 13 — Realistic Schema Description, Multi-City Seed Data & DRY Refactoring
> 1. Add an optional `description` field to `Event` (Prisma schema, SQL migration `20261211050000_event_description`, Zod create/update schemas, `q` search matching, Event cards, and Admin forms).
> 2. Replace sparse dummy seed data with 12 realistic multi-city events (descriptions, varied price tiers, low-stock and sold-out edge cases) plus pre-seeded `CONFIRMED`, `RESERVED` (active timer), and `CANCELLED` bookings, valid HMAC QR passes, and notifications for the demo attendee.
> 3. Perform a strict codebase cleanup pass: remove unused components, export shared backend `AuthMiddleware` and `parseOptionalIdempotencyKey`, extract shared frontend `<StatusBanner />` and `completeAuth` helper, align `README.md` with Stage 1–3 telemetry, re-run all backend (`29` files, `81` tests) and frontend (`8` files, `13` tests) checks, rebuild Docker, and push.
