# EVENTHUB
# EXTENSIBLE EVENT COMMERCE AND TICKET BOOKING PLATFORM
## Agent-Ready Product Requirements Document (PRD) & Software Requirements Specification (SRS)

**Version:** 3.0  
**Status:** Master Development Specification  
**Architecture:** Extensible Modular Monolith  
**Development Methodology:** Test-Driven Development  
**Primary Backend:** Node.js, TypeScript, Express  
**Database:** PostgreSQL  
**ORM:** Prisma  
**Frontend:** React, TypeScript, Vite, Tailwind CSS  
**Primary Audience:** AI Coding Agents, Software Engineers and Technical Reviewers

---

# PART 1 — PRODUCT DIRECTION AND AGENT INSTRUCTIONS

## 1.1 Product Definition

EventHub is an extensible event commerce platform that initially provides event discovery, ticket booking, inventory management and booking administration.

The long-term product is intended to support a complete event lifecycle, including event publication, ticket inventory, reservation, payment, ticket fulfilment, refunds, attendee communication, waitlists, organizer management, event discovery and analytics.

The platform must be developed incrementally, beginning with a reliable core booking system and progressively expanding into advanced capabilities.

This is not intended to be a basic CRUD application or a collection of disconnected features. It should be engineered as a cohesive product with clearly defined business domains, transactional boundaries, integration contracts and extensible data models.

The initial implementation must satisfy all mandatory requirements of the Incubyte Event Ticket Booking System assessment. However, the underlying architecture must avoid decisions that unnecessarily restrict future product capabilities.

## 1.2 Product Vision

Build a dependable and extensible event commerce platform that enables users to discover events, reserve tickets and manage their bookings while providing administrators and, eventually, event organizers with tools to manage event operations.

The platform must preserve inventory accuracy, booking integrity, payment consistency and a reliable history of customer transactions.

The system should be designed so that new capabilities can be introduced by extending or adding well-defined business modules rather than rewriting the core application.

## 1.3 Long-Term Product Goals

G-01: Provide secure user registration, authentication and role-based access.

G-02: Support event creation, publishing, discovery, search and filtering.

G-03: Provide an accurate and concurrency-safe ticket inventory system.

G-04: Support ticket reservations, booking confirmation and cancellation.

G-05: Introduce secure payment collection and payment lifecycle management.

G-06: Support refunds and reliable cancellation-related financial operations.

G-07: Enable digital ticket issuance, unique ticket identifiers and QR-based verification.

G-08: Support general admission, ticket categories and eventually individually assigned seats.

G-09: Introduce event organizers with appropriate ownership and administrative permissions.

G-10: Support waitlists and automated inventory availability workflows.

G-11: Provide automated customer communications and notifications.

G-12: Support currency-aware pricing and eventual multi-currency operations.

G-13: Support external identity providers and social login.

G-14: Provide analytics and event discovery improvements.

G-15: Maintain strong engineering quality through TDD, transactional consistency, security testing and automated CI.

## 1.4 Product Development Philosophy

The product will be developed through progressive capability delivery.

A future feature is not considered irrelevant or permanently excluded merely because it is not part of the initial release.

Instead, every planned feature must have an explicitly documented implementation stage, architectural dependencies and acceptance criteria.

The initial engineering work must establish reusable foundations for future features without implementing unnecessary placeholders, incomplete integrations or speculative infrastructure.

For example, the initial application must implement a genuine booking service and inventory abstraction. It does not need a payment gateway immediately, but the booking design must not assume that every future reservation is instantly paid and permanently confirmed.

Similarly, the initial application must support event-level general admission inventory. The inventory boundary should make it possible to add assigned-seat inventory later without moving inventory rules into frontend components or rewriting booking controllers.

## 1.5 Requirement Priority

**P0 — Assessment Core**

Mandatory functionality required for the initial Incubyte submission.

**P1 — Core Engineering Reliability**

Concurrency protection, transactional consistency, idempotency, security, database constraints, time abstraction, logging, integration testing and architecture readiness.

**P2 — Platform Expansion**

Payments, refunds, digital tickets, notifications, waitlists, organizer accounts, advanced inventory, social login, multi-currency and analytics.

**P3 — Advanced Optimization**

Recommendations, advanced monitoring, performance optimization, additional integration providers, scaling strategies and advanced operational automation.

A P2 or P3 feature shall not be implemented ahead of an incomplete P0 feature or an unresolved critical P1 correctness issue.

## 1.6 Mandatory Agent Execution Rules

You are responsible for implementing the actual product, not merely generating files that resemble the required architecture.

Before modifying code, inspect the repository, existing files, package configuration, database schema, test infrastructure and current implementation.

Use the exact technology stack defined in this specification.

Do not introduce microservices, Kubernetes, Kafka or distributed infrastructure simply to make the architecture appear advanced.

Build the modular monolith first.

Do not create empty payment, notification, organizer or waitlist modules that contain only placeholder classes. Instead, establish the necessary architectural boundaries and implement those modules when their roadmap stage begins.

Do not prematurely build future functionality. Future architectural readiness does not mean implementing incomplete or unused features.

Follow TDD for every meaningful business behavior.

For every completed feature, report:
- Requirement IDs completed.
- Files created or modified.
- Database changes.
- Tests added and executed.
- Actual verification results.
- Remaining issues.
- Next recommended task.

Never report a feature as complete merely because its source code exists.

---

# PART 2 — PRODUCT ROADMAP

# 2. DEVELOPMENT STAGES

## STAGE 1 — CORE EVENT BOOKING PLATFORM

**Objective:** Deliver the complete, reliable functionality required by the Incubyte assessment.

Capabilities:

1. User registration and login.
2. JWT authentication.
3. USER and ADMIN authorization.
4. Event creation and management.
5. Event listing and searching.
6. Event filtering and pagination.
7. General admission inventory.
8. Transaction-safe ticket booking.
9. Historical booking prices.
10. Booking history.
11. Booking cancellation.
12. Inventory restoration.
13. Idempotency protection.
14. Responsive React frontend.
15. Administrative dashboard.

Exit condition:

Every mandatory business rule must pass its relevant tests. Concurrent booking must not cause overselling. Cancellation must restore inventory exactly once. Failed transactions must not leave partial state.

## STAGE 2 — PAYMENTS, RESERVATIONS AND FINANCIAL OPERATIONS

**Objective:** Convert the reservation platform into a ticket commerce system capable of collecting and managing payments.

Planned capabilities:

- Payment gateway integration.
- Reservation and payment-pending lifecycle.
- Payment attempt tracking.
- Payment confirmation.
- Payment failure handling.
- Webhook processing.
- Duplicate webhook protection.
- Reservation expiry.
- Automated inventory release after expiration.
- Refund processing.
- Partial refund support where appropriate.
- Payment transaction history.
- Financial reconciliation.

Architecture dependencies:

- Reliable booking identifiers.
- Booking state-transition service.
- Idempotency.
- Currency-aware money representation.
- Transaction boundaries.
- Background job execution.
- Payment provider adapter contract.
- Reliable handling of asynchronous provider events.

The payment provider must never become the authority for ticket inventory. Inventory allocation remains controlled by the application and PostgreSQL.

## STAGE 3 — DIGITAL TICKETS AND ATTENDEE ENGAGEMENT

**Objective:** Provide attendees with digital ticket delivery and operational communication.

Planned capabilities:

- Individual ticket generation.
- Unique ticket codes.
- QR-code generation.
- Ticket verification.
- Ticket cancellation and invalidation.
- Ticket transfer policies where approved.
- Email notifications.
- SMS notifications.
- Booking confirmations.
- Payment status notifications.
- Event reminders.
- Cancellation and refund notifications.
- Notification delivery tracking.
- Retry handling.

Architecture dependencies:

- Booking-to-ticket relationship.
- Notification provider adapters.
- Domain events.
- Transactional outbox.
- Background jobs.
- Ticket lifecycle management.

A booking quantity of three should eventually be capable of generating three individually identifiable tickets rather than relying only on a single booking record.

## STAGE 4 — ADVANCED INVENTORY AND DISCOVERY

**Objective:** Expand beyond basic general admission and introduce more flexible inventory management.

Planned capabilities:

- Multiple ticket categories.
- Ticket tiers.
- Individually assigned seats.
- Seat maps.
- Temporary seat holds.
- Reservation expiry.
- Waitlists.
- Automatic waitlist promotion.
- Early-bird pricing.
- Ticket sales windows.
- Inventory availability updates.
- Event discovery analytics.

Architecture dependencies:

- Inventory service abstraction.
- Reservation lifecycle.
- Inventory allocation records.
- Background job system.
- Event and booking domain events.
- Additional inventory constraints.

Seat allocation must be implemented as a separate inventory capability. Do not assume that a single seatsAvailable counter can represent every future seating arrangement.

## STAGE 5 — ORGANIZER AND MULTI-TENANT PLATFORM

**Objective:** Allow multiple independent event organizers to operate through the platform.

Planned capabilities:

- Organizer registration and onboarding.
- Organizer profiles.
- Organization accounts.
- Multiple users per organization.
- Organization-level roles.
- Event ownership.
- Organizer-specific dashboards.
- Organizer analytics.
- Event publishing permissions.
- Organizer-specific financial reporting.
- Platform administrator oversight.

Architecture dependencies:

- Authorization policies.
- Event creator tracking.
- Organization ownership model.
- Resource-level authorization.
- Tenant-aware database queries.
- Audit logging.

The initial platform may use USER and ADMIN roles, but authorization logic must be structured so additional roles and resource ownership policies can be introduced without rewriting every controller.

## STAGE 6 — GLOBAL ACCESS AND IDENTITY

**Objective:** Expand payment and identity capabilities.

Planned capabilities:

- Multi-currency pricing.
- Currency conversion display.
- Currency-aware transaction records.
- Regional display preferences.
- External identity providers.
- Google and other social login providers.
- External identity linking.
- Account linking and unlinking.
- Additional regional integrations.

Architecture dependencies:

- Currency-aware money model.
- External identity mapping.
- Authentication provider abstraction.
- Locale-aware formatting.
- Currency metadata registry.
- Payment provider compatibility.

## STAGE 7 — ANALYTICS AND INTELLIGENCE

**Objective:** Introduce data-driven product capabilities.

Planned capabilities:

- Event discovery analytics.
- Booking conversion tracking.
- Event popularity insights.
- Search trend analysis.
- User event preferences.
- Personalized recommendations.
- Organizer dashboards.
- Event performance reports.
- Inventory demand insights.
- Operational dashboards.

Architecture dependencies:

- Structured application events.
- Analytics event capture.
- Privacy-aware user activity handling.
- Reliable event delivery.
- Aggregation and reporting boundaries.

---

# PART 3 — ARCHITECTURAL FOUNDATION

# 3. ARCHITECTURAL APPROACH

## 3.1 Modular Monolith

Implement the initial system as a modular monolith.

All business modules shall exist within one backend application and use one PostgreSQL database.

Modules must have clear domain responsibilities and communicate through explicit service contracts and typed application events.

Do not allow one module to access another module's internal repository or modify its data arbitrarily.

The initial modules are:

- Identity and Authentication.
- Users.
- Events.
- Inventory.
- Bookings.
- Database.
- Shared Infrastructure.
- Observability.

Future modules may include:

- Payments.
- Refunds.
- Ticketing.
- Notifications.
- Organizers.
- Organizations.
- Waitlists.
- Analytics.
- External Integrations.

Add a future module only when its implementation stage begins.

## 3.2 Architectural Principles

1. Domain ownership: Each business module is responsible for its own data and business rules.

2. Separation of concerns: HTTP controllers, application services, domain rules and repositories must remain separated.

3. Transactional consistency: Related database writes must use appropriate transaction boundaries.

4. Extensibility: New capabilities must integrate through documented interfaces and events.

5. Provider independence: External services must not be tightly coupled to business logic.

6. Database authority: PostgreSQL is the final authority for persistent inventory and booking state.

7. Testability: Critical dependencies, especially time and external providers, must be injectable.

8. Progressive implementation: Architectural boundaries may be prepared in the core, but future capabilities are implemented only when their delivery stage begins.

9. No speculative complexity: Do not introduce infrastructure without a current or explicitly scheduled requirement.

# 4. TARGET MODULE BOUNDARIES

## 4.1 Identity and Authentication Module

Owns user identity, password-based authentication, token generation and authentication policies.

Future extension: external identity providers and social login.

The user account must be independent of a particular authentication provider.

When external identity integration is implemented, use a separate identity mapping containing provider name, provider subject identifier and internal user ID.

Do not use an email address alone as the external identity's permanent identifier.

## 4.2 Event Module

Owns event metadata, event creation, event updates, event search, event publishing state and event ownership information.

The event module must not independently implement ticket allocation logic.

It delegates inventory modifications to the Inventory Module.

The model should preserve the event creator for accountability and future organizer ownership.

## 4.3 Inventory Module

Owns available inventory, inventory allocation, inventory release and capacity validation.

In the initial implementation, it supports general admission through a seatsAvailable quantity.

Its public interface should support operations such as:

- Get available quantity.
- Reserve quantity.
- Release quantity.
- Increase quantity.
- Validate allocation eligibility.

The booking module must use this inventory service instead of directly implementing inventory manipulation in controllers.

Future implementations may introduce different inventory strategies:

- GeneralAdmissionInventory.
- TicketCategoryInventory.
- AssignedSeatInventory.

The initial implementation only needs GeneralAdmissionInventory.

## 4.4 Booking Module

Owns booking creation, booking ownership, booking lifecycle and cancellation.

Booking creation must coordinate with the Inventory Module.

It must not depend directly on a particular payment provider.

The initial release creates immediately confirmed bookings because payment processing is not yet active.

Future booking states shall support a reservation and payment lifecycle without requiring the event module to understand payment-provider details.

## 4.5 Future Payments Module

When Stage 2 begins, the Payments Module shall own payment attempts, provider references, payment status, provider callbacks and refund coordination.

The Booking Module shall never directly contain payment-provider SDK logic.

Define a payment provider adapter contract when the module is implemented.

The adapter must support payment initiation, payment status retrieval and provider-specific webhook verification as appropriate.

## 4.6 Future Ticketing Module

The Ticketing Module will own individual ticket issuance, ticket identification, QR payloads, validation and ticket lifecycle.

A booking may eventually contain multiple individual tickets.

Do not duplicate booking records just to represent individual tickets.

## 4.7 Future Notification Module

The Notification Module will own message templates, notification preferences, delivery attempts, provider adapters and delivery status.

Notification delivery must not run as an unprotected side effect inside a database transaction.

The reliable event-delivery mechanism must be introduced before asynchronous notification integrations are activated.

## 4.8 Future Organization Module

The Organization Module will support event organizers, organization members, roles, permissions and resource ownership.

The current Admin role shall remain platform-level administrative access.

Future organizer permissions must be based on ownership and organizational membership, not merely the presence of an ADMIN or ORGANIZER role in a frontend token.

# 5. REQUIRED BACKEND STRUCTURE

backend/

src/
- app.ts
- server.ts
- config/
- middleware/
- modules/
  - identity/
  - users/
  - events/
  - inventory/
  - bookings/
- shared/
  - errors/
  - clock/
  - money/
  - validation/
  - authorization/
  - events/
  - logging/
- database/
- observability/

prisma/
- schema.prisma
- migrations/
- seed.ts

test/
- unit/
- integration/
- concurrency/

The future modules shall be introduced in the modules directory when their implementation stages begin.

Do not create unused future business modules with placeholder implementations.

# 6. FUTURE INTEGRATION SEAMS

The following boundaries must be considered in the initial design.

## 6.1 Provider Adapter Boundary

External providers must be accessed through dedicated interfaces and adapters.

Payment gateway details, email provider details and social identity provider details must remain outside the business domain logic.

The business services should depend on abstractions rather than importing provider-specific SDKs.

## 6.2 Application Event Boundary

Important completed operations should be representable as typed business events.

Initial event examples:

- event.created.
- event.updated.
- inventory.increased.
- booking.confirmed.
- booking.cancelled.

Events must contain identifiers and necessary domain metadata, not unnecessary sensitive personal information.

For the initial application, domain event publication can be handled through an internal application-event abstraction.

Before asynchronous external integrations are activated, implement a transactional outbox so that database commits and event publication cannot silently diverge.

## 6.3 Background Job Boundary

The application shall be designed to allow background operations without introducing a scheduler prematurely.

Future jobs include:

- Expiring unpaid reservations.
- Sending event reminders.
- Retrying notifications.
- Processing waitlist promotions.
- Reconciliation of payment status.

Introduce a job runner and persistent scheduling strategy when the relevant stage begins.

Do not use unreliable process-local timers for business-critical expiry operations.

## 6.4 Authorization Boundary

Create centralized authorization policies.

The initial roles are USER and ADMIN.

Policies should evaluate the subject, action and resource.

Examples:

- USER can book an event.
- USER can view their own booking.
- USER can cancel their own eligible booking.
- ADMIN can manage all events.
- Future ORGANIZER can manage events belonging to their organization.

Do not duplicate authorization logic across controllers.

## 6.5 Inventory Boundary

All inventory changes must flow through the Inventory Module.

Booking services may request allocation or release, but they must not manipulate inventory arbitrarily.

The initial general-admission implementation must use atomic conditional updates and transactions.

Future assigned seating and ticket categories must be introduced through additional inventory strategies.

---

# PART 4 — DOMAIN MODEL AND DATA REQUIREMENTS

# 7. CORE DATABASE MODEL

## 7.1 User

Fields:

- id: UUID.
- name: String.
- email: Normalized unique string.
- passwordHash: String.
- role: USER or ADMIN.
- createdAt: Timestamp.
- updatedAt: Timestamp.

Public registration creates USER accounts only.

External identity providers shall later map provider identities to this internal user account through an additional identity mapping entity.

## 7.2 Event

Fields:

- id: UUID.
- code: Unique string.
- name: String.
- venue: String.
- category: String or validated enum.
- startsAt: UTC timestamp.
- priceMinor: Integer minor currency units.
- currencyCode: ISO currency code, initially INR.
- seatsAvailable: Nonnegative integer.
- createdByUserId: UUID referencing the creator.
- createdAt: Timestamp.
- updatedAt: Timestamp.
- archivedAt: Nullable timestamp where archival is implemented.

Initial implementation uses INR for all events.

The currency field must be persisted rather than hardcoding currency assumptions throughout the application.

The money abstraction shall determine how amounts are represented and formatted for the configured currency.

Event capacity changes must go through the Inventory Module.

## 7.3 Booking

Fields:

- id: UUID.
- userId: UUID.
- eventId: UUID.
- tickets: Positive integer.
- unitPriceMinor: Integer.
- totalPriceMinor: Integer.
- currencyCode: ISO currency code.
- bookedAt: UTC timestamp.
- status: Booking lifecycle status.
- cancelledAt: Nullable UTC timestamp.
- expiresAt: Nullable timestamp reserved for future reservation expiry.

During the assessment core stage, supported active booking behaviors are CONFIRMED and CANCELLED.

The domain lifecycle must be centralized so additional states can be introduced when payment and reservation functionality are implemented.

Possible future booking states include:

- RESERVED.
- PENDING_PAYMENT.
- CONFIRMED.
- CANCELLED.
- EXPIRED.

The initial release does not need to use RESERVED, PENDING_PAYMENT or EXPIRED.

Do not confuse booking state with payment state. Payment status will belong to the future Payment entity.

## 7.4 IdempotencyRecord

Fields:

- id: UUID.
- key: String.
- userId: UUID.
- requestFingerprint: String.
- bookingId: Nullable UUID.
- operationStatus: String.
- createdAt: Timestamp.
- expiresAt: Nullable timestamp.

The record must prevent duplicate booking operations.

## 7.5 Future Payment Entity

Introduce during Stage 2.

Expected fields:

- id.
- bookingId.
- provider.
- providerReference.
- amountMinor.
- currencyCode.
- paymentStatus.
- idempotencyKey.
- createdAt.
- updatedAt.

A booking may eventually have multiple payment attempts, but only the valid successful payment state may satisfy the applicable booking confirmation rules.

Payment attempts must remain auditable.

## 7.6 Future Refund Entity

Introduce during Stage 2.

Expected fields:

- id.
- paymentId.
- bookingId.
- amountMinor.
- currencyCode.
- providerRefundReference.
- refundStatus.
- reason.
- createdAt.
- updatedAt.

Refunds must preserve financial history and must never be represented merely by deleting a payment.

## 7.7 Future Ticket Entity

Introduce during Stage 3.

Expected fields:

- id.
- bookingId.
- eventId.
- uniqueTicketCode.
- attendee information where required.
- ticketStatus.
- issuedAt.
- usedAt.
- qrPayloadReference.

Individual tickets must belong to an existing booking.

## 7.8 Future Organization Entity

Introduce during Stage 5.

Expected entities:

- Organization.
- OrganizationMember.
- OrganizationRole.
- OrganizationInvitation.

Events will eventually have organization ownership.

Resource-level authorization must prevent one organization from accessing another organization's event management information.

## 7.9 Future Waitlist Entity

Introduce during Stage 4.

Expected fields:

- id.
- eventId.
- userId.
- requestedQuantity.
- priority or queuePosition.
- status.
- createdAt.
- updatedAt.

Waitlist promotion must use the same reliable inventory allocation mechanism as ordinary booking.

## 7.10 Data Integrity

The database must enforce:

- Unique normalized user email.
- Unique event code.
- Nonnegative ticket prices.
- Nonnegative available inventory.
- Positive booking ticket quantities.
- Nonnegative historical booking prices.
- Valid booking states.
- Foreign-key relationships.
- Unique idempotency keys within their defined scope.

The database must remain the authoritative record of inventory.

---

# PART 5 — INITIAL FUNCTIONAL REQUIREMENTS

# 8. AUTHENTICATION

Implement password-based registration and login.

Registration requires name, email and password.

Normalize emails before persistence.

Reject duplicate emails.

Hash passwords using Argon2id or bcrypt.

Issue signed JWTs with a one-hour expiry.

Validate Bearer tokens for protected APIs.

Admin permissions must be verified against the database.

Public registration must never grant administrative access.

Authentication must be implemented behind an identity service boundary so future external providers can coexist with password authentication.

# 9. EVENT MANAGEMENT

Implement administrator-only event creation, update, eligible deletion and inventory addition.

Implement authenticated upcoming-event listing.

Implement event search by name, venue, category, date range and price range.

Support combinable filters, pagination, sorting and validated input.

Persist event creator identity.

Persist currency code alongside price.

Do not allow the general event update endpoint to modify inventory.

Do not delete historical booking relationships.

Future organizer ownership must be capable of being introduced through the authorization policy and organization model.

# 10. INVENTORY MANAGEMENT

The first inventory implementation shall support general admission.

Every event has an available ticket quantity.

Inventory operations must be centralized in InventoryService.

Required operations:

- Get availability.
- Atomically reserve quantity.
- Release quantity.
- Increase quantity.

Reservation must use a conditional database update that ensures sufficient inventory and verifies that the event has not started.

Failed inventory operations must not modify available quantity.

Future inventory strategies shall support ticket categories, assigned seats and temporary seat holds.

# 11. BOOKING MANAGEMENT

Authenticated users can book a positive whole-number ticket quantity.

The system must verify user identity from the authenticated context.

The booking operation must:

1. Validate the request.
2. Verify event eligibility.
3. Allocate inventory atomically.
4. Calculate the correct historical price.
5. Persist the booking.
6. Commit all related changes in one transaction.
7. Return a booking confirmation.

The system must never oversell inventory.

Failed booking operations must roll back all related inventory changes.

Idempotency keys must protect booking operations against duplicate requests.

The core implementation must create confirmed bookings directly because payments are not activated in this release.

The booking lifecycle must nevertheless be centralized so that future payment-pending and reservation states can be added without spreading lifecycle conditions across controllers and frontend components.

# 12. BOOKING HISTORY

Authenticated users may retrieve their own booking history.

Results must be sorted newest first and include event information, ticket quantity, historical unit price, total price, currency and booking status.

Users must never retrieve another user's bookings through manipulated identifiers or request parameters.

Cancelled bookings must remain visible.

# 13. BOOKING CANCELLATION

Users may cancel their own confirmed bookings before event start.

The operation must:

1. Validate booking existence.
2. Validate ownership.
3. Validate booking status.
4. Validate event start time.
5. Conditionally update status.
6. Restore inventory exactly once.
7. Record cancellation time.
8. Commit transactionally.

Future refund orchestration must be added to this lifecycle during Stage 2.

The initial cancellation implementation must not pretend that a refund was initiated because payment processing is not active.

---

# PART 6 — FUTURE CAPABILITY SPECIFICATIONS

These are planned product requirements. They are not part of the initial acceptance gate, but they are part of the intended product architecture and delivery roadmap.

# 14. PAYMENT PROCESSING

## Objective

Allow users to securely pay for their event reservations through external payment providers.

## Functional Requirements

PAY-01: Support configurable payment providers through adapters.

PAY-02: Associate every payment attempt with a booking.

PAY-03: Persist payment amount and currency.

PAY-04: Support payment initiation.

PAY-05: Support pending, successful and failed payment outcomes.

PAY-06: Verify webhook authenticity.

PAY-07: Handle repeated webhooks idempotently.

PAY-08: Reconcile provider status when callbacks are delayed or missing.

PAY-09: Prevent duplicate successful payment processing.

PAY-10: Maintain complete payment history.

PAY-11: Define behavior for payment success arriving after reservation expiry.

PAY-12: Do not trust frontend payment-success redirects as proof of payment.

The final payment result must be verified through an authenticated provider callback or provider status retrieval.

## Architecture Requirements

The Payments Module shall own provider integration.

Booking state and payment state must remain separate.

Inventory allocation must remain controlled by the Inventory Module.

Payment confirmation shall trigger the applicable booking transition only after verification.

# 15. RESERVATIONS AND EXPIRY

## Objective

Support temporary ticket reservations during payment processing.

Functional requirements:

- Create temporary reservations.
- Reserve inventory transactionally.
- Associate reservation expiry.
- Prevent expired reservations from remaining active.
- Confirm reservations after valid payment.
- Release inventory after expiry or eligible failure.
- Prevent late payment callbacks from confirming invalid reservations without reconciliation.

Reservation expiry must be processed through reliable background jobs.

Do not rely on frontend timers or process-local setTimeout for persistent reservation expiry.

# 16. REFUNDS

## Objective

Maintain reliable refund and cancellation financial workflows.

Functional requirements:

- Associate refunds with payment records.
- Preserve refund history.
- Support full refunds initially.
- Support partial refunds when the business policy allows.
- Maintain refund status and provider reference.
- Make refund requests idempotent.
- Handle failed or delayed refund responses.
- Reconcile refund status with payment providers.

Refunds must be separate financial records, not changes to historical booking price.

# 17. DIGITAL TICKETING AND QR VERIFICATION

## Objective

Generate individually identifiable digital tickets for confirmed bookings.

Functional requirements:

- Generate one ticket record per issued ticket.
- Generate a unique ticket code.
- Generate a QR code or verifiable QR payload.
- Associate tickets with bookings and events.
- Validate tickets during event entry.
- Mark redeemed tickets as USED.
- Reject invalid, cancelled or already redeemed tickets.
- Record verification timestamps.

The QR content must not expose sensitive account information or rely on an easily predictable booking ID as the sole security mechanism.

# 18. NOTIFICATIONS AND COMMUNICATION

## Objective

Provide reliable communication around important booking and event lifecycle operations.

Future notification types:

- Booking confirmation.
- Payment confirmation.
- Payment failure.
- Cancellation.
- Refund status.
- Ticket issuance.
- Event reminders.
- Event updates.
- Waitlist promotion.

Functional requirements:

- Provider-independent notification adapters.
- Template management.
- Delivery status.
- Retry policy.
- Error handling.
- Appropriate notification preferences.
- Deduplication of repeated notifications.

Introduce a transactional outbox before activating asynchronous notifications.

Notification provider failures must not roll back completed bookings or payments.

# 19. ADVANCED INVENTORY AND SEAT SELECTION

## Objective

Support different event inventory structures.

Future inventory modes:

1. General admission.
2. Ticket categories.
3. Individually assigned seats.
4. Temporary seat reservations.

Functional requirements:

- Define ticket categories and price tiers.
- Allocate inventory to categories.
- Retrieve seat availability.
- Reserve individual seats.
- Release expired holds.
- Prevent double allocation.
- Track ticket category sales.
- Maintain consistent inventory across all strategies.

Assigned-seat reservation must enforce uniqueness at the database level so that two users cannot reserve the same seat successfully.

# 20. WAITLISTS

## Objective

Allow users to register interest when an event or ticket category is sold out.

Functional requirements:

- Join a waitlist.
- Record requested quantity.
- Track queue order and status.
- Prevent duplicate active entries where appropriate.
- Detect available inventory.
- Promote eligible users according to documented policy.
- Send notifications.
- Give promoted users a defined reservation window.
- Release allocation when the offer expires.

Waitlist promotion must use the Inventory Module rather than maintaining a separate, inconsistent inventory count.

# 21. ORGANIZERS AND MULTI-TENANCY

## Objective

Allow multiple event organizers to manage their own events through the platform.

Functional requirements:

- Create organizations.
- Invite members.
- Manage membership.
- Assign organization-specific roles.
- Associate events with organizations.
- Restrict organizer access to owned resources.
- Provide organizer dashboards.
- Maintain audit trails for administrative operations.

The platform administrator must retain platform-wide control.

A future organizer must not automatically gain global ADMIN permissions.

Authorization must consider both the user's role and ownership or membership of the target resource.

# 22. MULTI-CURRENCY AND GLOBAL IDENTITY

## Objective

Support users and event transactions across different currencies and authentication providers.

Currency requirements:

- Store the transaction currency with every price.
- Store amounts in exact minor currency units.
- Use currency metadata to determine decimal precision and formatting.
- Avoid hardcoding INR formatting throughout business logic.
- Preserve the original transaction currency.
- Distinguish event display currency from actual payment currency where conversion is introduced.

Identity requirements:

- Support external provider identities.
- Map provider subjects to internal users.
- Prevent accidental account linking.
- Verify external authentication responses.
- Maintain account linking and unlinking policies.
- Do not use a mutable email address as the sole external identity key.

# 23. ANALYTICS AND RECOMMENDATIONS

## Objective

Provide organizers and platform operators with insights while improving event discovery.

Future metrics include:

- Event impressions.
- Event detail views.
- Search activity.
- Booking conversion.
- Ticket demand.
- Cancellation trends.
- Event category popularity.
- Inventory utilization.

Future recommendations may use aggregated interaction data and user preferences.

Analytics collection must follow appropriate privacy and retention rules.

Recommendation systems must not become dependencies of booking correctness or inventory management.

---

# PART 7 — QUALITY AND SECURITY

# 24. NON-FUNCTIONAL REQUIREMENTS

NFR-01: Zero overselling under validated concurrent booking scenarios.

NFR-02: Available inventory must never become negative.

NFR-03: Booking and cancellation writes must be atomic.

NFR-04: Historical booking prices must remain accurate.

NFR-05: Administrative authorization must be enforced by the backend.

NFR-06: User-owned resources must have ownership checks.

NFR-07: All input must be validated using Zod.

NFR-08: Passwords must be hashed.

NFR-09: JWT credentials must be handled securely.

NFR-10: All critical time decisions must use an injectable Clock abstraction.

NFR-11: Money must use exact integer minor-unit representation.

NFR-12: Business modules must remain separated.

NFR-13: Backend service line coverage target must be at least 90%.

NFR-14: Integration tests must use PostgreSQL.

NFR-15: Concurrency tests must exercise overlapping database operations.

NFR-16: Structured logs must contain request identifiers.

NFR-17: Sensitive information must never be logged.

NFR-18: Frontend must support responsive widths from 360 px.

NFR-19: User-facing forms and dialogs must be accessible.

NFR-20: The system must support reproducible Docker Compose startup.

NFR-21: Environment variables must be validated at startup.

NFR-22: External provider failures must not cause uncontrolled partial state.

NFR-23: Future asynchronous integrations must use reliable persistence and delivery mechanisms.

---

# PART 8 — TESTING AND IMPLEMENTATION CONTROL

# 25. TDD STRATEGY

Every business behavior must begin with a failing test.

Follow Red-Green-Refactor.

Required test layers:

1. Unit tests.
2. PostgreSQL integration tests.
3. Concurrency tests.
4. Frontend component tests.
5. End-to-end tests as a later enhancement.

Critical initial tests:

- Duplicate email rejected.
- Duplicate event code rejected.
- Invalid ticket count rejected.
- Past event booking rejected.
- Insufficient inventory rejected.
- Booking record correctly persisted.
- Historical price correctly retained.
- Failed booking transaction rolled back.
- Concurrent last-ticket requests correctly handled.
- Duplicate idempotency request handled.
- Booking ownership enforced.
- Cancellation after event start rejected.
- Concurrent cancellation cannot restore inventory twice.
- Event deletion cannot destroy booking history.

The concurrency acceptance test must begin with five available tickets and submit one hundred overlapping one-ticket booking requests.

Exactly five bookings must succeed.

The final available inventory must equal zero.

No more than five CONFIRMED bookings may have been created.

# 26. IMPLEMENTATION MILESTONES

M1: Project foundation, Docker, PostgreSQL, TypeScript, Prisma, React, test harness and CI.

M2: Authentication, user model, JWT and authorization.

M3: Event management, search, pagination and validation.

M4: Inventory module and transaction-safe booking engine.

M5: Booking history, cancellation, idempotency and concurrency testing.

M6: Complete React frontend and administrative UI.

M7: Reliability hardening, security review, coverage and CI verification.

M8: README, architecture diagrams, screenshots, AI usage documentation and assessment submission.

M9: Payment and reservation lifecycle design and implementation.

M10: Payment provider integration, webhook processing, refunds and reconciliation.

M11: Ticket issuance, QR verification and notification infrastructure.

M12: Ticket categories, seat selection and waitlists.

M13: Organizers and multi-tenant authorization.

M14: Multi-currency, social identity providers and global expansion.

M15: Analytics and recommendation capabilities.

M16: Advanced performance optimization and operational improvements.

Each milestone must have its own acceptance criteria and test report.

Do not start a new milestone while critical correctness issues remain in the previous milestone.

# 27. CORE RELEASE ACCEPTANCE CRITERIA

The initial release is ready only when:

- Registration and login work.
- USER and ADMIN permissions work.
- Event management works.
- Event search and filters work.
- PostgreSQL persistence is reliable.
- Event codes are unique.
- Booking transactions are atomic.
- Inventory cannot be oversold.
- Historical prices are preserved.
- Idempotency works.
- Cancellation is correct and atomic.
- All ownership checks work.
- Frontend workflows work against the real backend.
- Required tests pass.
- Backend service coverage meets the defined target.
- Docker setup is reproducible.
- CI is green.
- README and screenshots are complete.
- AI usage compliance is complete.
- The new repository and submission requirements are satisfied.

# 28. FUTURE EXPANSION READINESS GATE

Before moving from Stage 1 into Stage 2, conduct an explicit architecture review.

Verify that:

1. Booking lifecycle rules are centralized.
2. Inventory is accessed through InventoryService.
3. Booking logic has no dependency on a payment provider.
4. Currency and exact money calculations are handled through shared abstractions.
5. Authorization decisions are centralized.
6. Domain events can represent important committed business operations.
7. Database transactions are clearly defined.
8. Idempotency is implemented and tested.
9. Time-dependent business rules use the Clock abstraction.
10. Background jobs can be introduced without relying on process-local timers.
11. Existing tests protect the original booking behavior.
12. Future migrations can introduce additional entities without destroying historical data.

If a foundation is missing, implement it before beginning the corresponding future feature.

Do not implement every future module merely to satisfy the readiness review.

# 29. GIT, AI USAGE AND SUBMISSION COMPLIANCE

Use a new repository. Its first commit must be dated after receiving the assessment.

Maintain a descriptive commit history showing real Red-Green-Refactor development.

Every AI-assisted commit must include the required co-author trailer.

The README must contain a detailed My AI Usage section.

The prompts/ directory must contain all original AI conversation exports or share links, unedited except for permitted redaction.

The README must include setup instructions, architecture information, screenshots, the test report and AI usage documentation.

The final submission must be a public Git repository or a verified Git bundle.

Do not copy code from other repositories or developers.

# 30. FINAL PRODUCT PRINCIPLE

EventHub must evolve through deliberate engineering rather than uncontrolled feature accumulation.

The initial application must be exceptionally reliable at event management, ticket allocation, booking, cancellation, authentication and data integrity.

The foundation must also support a progression into payments, refunds, digital tickets, notifications, advanced seating, waitlists, organizers, multiple currencies, external authentication and analytics.

Do not sacrifice core correctness in order to deliver future features early.

Do not introduce complexity without a defined capability or architectural requirement.

Do not tightly couple business logic to external providers.

Do not allow additional platform capabilities to bypass the established inventory and booking invariants.

Build the core as a dependable platform foundation, verify it thoroughly, and then expand it stage by stage.

**ULTIMATE PRODUCT GOAL: Deliver a reliable event booking core that can progressively evolve into a complete event commerce platform without requiring fundamental rewrites of its booking, inventory, identity and transaction architecture.**