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

---

### Prompt 14 — Short Booking References (`#EH-XXXXXX`) & M12 Tiers, Assigned Seats & Waitlists
> Implement M12 (Ticket Categories, Assigned Seat Maps, FIFO Waitlists) and hide all internal UUIDs from user-facing UI, email/SMS notification copy, and error banners in favor of short `#EH-XXXXXX` booking references:
> - Enforce atomic tier capacity updates (`ticket_categories`), `booking_seats` unique seat locking (`(event_id, seat_id)`), and FIFO `waitlist_entries` promotion when cancellations release seats.
> - Surface category tier pickers, interactive seat selection grids, and Waitlist join/leave actions in `EventsPage` and `BookingsPage`.

---

### Prompt 15 — M14 Multi-Currency Display & External Identity + M15 Analytics & Recommendations
> Follow strict Red → Green → Refactor TDD to deliver M14 & M15:
> - **M14 Multi-Currency:** Implement `CurrencyService` (`INR`, `USD`, `EUR`, `GBP`, `JPY`) and `GET /api/currencies`, preserve canonical settlement minor units on bookings, persist user `preferredCurrency` via `PATCH /api/users/me/preferences`, and enrich `/api/events` with `displayPriceMinor`/`displayCurrencyCode`.
> - **M14 External Identity:** Add `external_identities` (`GOOGLE`, `GITHUB`), make `User.passwordHash` nullable for passwordless social accounts, verify HMAC-signed demo OAuth tokens via `ExternalAuthAdapter`, block silent merging on mutable email collisions (`409 ACCOUNT_LINK_REQUIRED`), and prevent unlinking the last sign-in method (`409 LAST_AUTH_METHOD`).
> - **M15 Analytics & Recommendations:** Track views/impressions/searches (`POST /api/analytics/track`) and subscribe to `booking.confirmed`/`booking.cancelled` non-fatally, expose admin funnel & category breakdown (`GET /api/analytics/summary`), and rank upcoming events via `GET /api/events/recommendations`.
> - Add UI controls (`Continue with Google` / `GitHub`, **Display currency** switcher, **Picked for You** section, and Admin **Insights & Conversion** panel), verify all backend (`31` files, `88` tests) & frontend (`10` files, `18` tests) suites, rebuild Docker, verify live in Playwright, and push `main`.
