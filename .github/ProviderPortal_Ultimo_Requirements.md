# RoomScanner Provider Portal — Ultimo Backend and Frontend Requirements

## 1. Scope and filtering

### Inclusion rule

Included requirements must be implementable as Provider Portal functionality without depending functionally on:

- the Customer Portal (CP), including CP-owned workflows, CP requests/responses, CP event topics, and CP customer-facing behavior; or
- the shared Property Management System (PMS) and cross-platform access.

The common backend and frontend architecture requirements are included because they apply to the Provider Portal implementation, even though they are not PP business features.

### Excluded Ultimo functional areas

The following Provider Portal SRS areas are excluded from this filtered document:

| Feature | Excluded IDs | Reason |
|---|---|---|
| Room search | `PP-SEARCH-U01`, `PP-SEARCH-U02` | Shard-aware search includes partner rating data; the response requirement is explicitly triggered by a CP Kafka request. |
| Reservations / booking redundancy | `PP-BOOK-U01`, `PP-ROOM-U02` | Booking redundancy explicitly serves both PP and CP; `PP-ROOM-U02` is a CP Kafka request/response requirement in the source. |
| Escrow payment | `PP-MONEY-U01` | The escrow workflow is explicitly implemented with CP and depends on CP authorizing/capturing payment. |
| Provider rating statistics | `PP-RATING-U01`, `PP-RATING-U02` | These are Kafka request/response exchanges with CP, which owns the review statistics. |
| PMS access | `PP-PMS-S02` | This is explicitly cross-platform customer/room access through the shared PMS. |
| Regional event publication | `PP-EVENT-U01`, `PP-EVENT-U02` | CP creates the Kafka topic, consumes/displays the messages, and owns event/favorite behavior. |

The source states that there are no Ultimo requirements for room resources/classification or premium discount packages.

---

## 2. Provider Portal functional requirements

### 2.1 Provider account registration

#### PP-REG-U01 — SSO provider selection

Support registration using one selected SSO provider: Google, Microsoft, or Facebook. Use that same provider for SSO login.

#### PP-REG-U02 — Persist SSO account profile

Persist an SSO account profile by prompting for missing required non-password fields from the permitted registration set. SSO accounts must not gain local-password access. Email validation is not required for SSO registration.

#### PP-REG-U03 — Account sharding

Choose and justify an account shard key and save new accounts in the correct shard. Design account placement and routing consistently with Login to enable authentication of registered providers.

**Required evidence**

- SSO prompts for missing registration information and creates a persistent account without local-password access or local email validation.
- Accounts are stored in the intended shards.
- The chosen shard key supports subsequent login.

### 2.2 Provider login and session handling

#### PP-LOGIN-U01 — SSO authentication and application JWE

Authenticate through the SSO provider selected for Registration. After successful SSO authentication, the backend must issue an application JWE containing identity information obtained from that provider, together with the application user ID and role, and return the JWE to the frontend.

#### PP-LOGIN-U02 — Application access and refresh tokens

For both local and SSO application sessions, use short-lived application Access Tokens and longer-lived Refresh Tokens to refresh authentication without repeated credential entry. Access Tokens carrying user identity must use JWE.

#### PP-LOGIN-U03 — Route login to the correct account shard

Route both email and phone login to the account's correct shard before querying the account. Do not broadcast or sequentially probe unrelated account shards to discover the user.

#### PP-LOGIN-U04 — Redis email-to-shard routing

For email login, use Redis to map email to shard ID, optionally user ID; query the selected shard and then verify credentials. The routing mapping is not authentication.

#### PP-LOGIN-U06 — Login circuit breaker

Apply a circuit breaker: fast-fail calls to an unavailable Login destination while its circuit is open, probe recovery and resume requests to healthy/recovered destinations. If none is healthy, return controlled temporary unavailability. Invalid credentials shall be distinguished from service unavailability; never grant access without authentication.

**Required evidence**

- SSO returns an application JWE to the frontend.
- The decrypted JWE payload contains provider-derived identity information together with the application user ID and role.
- Application session refresh works for local and SSO accounts.
- Both local-login identifiers reach the correct shard without scans, including routing-cache misses.
- Unavailable destinations fast-fail with controlled unavailability; recovery restores calls.

### 2.3 Provider profile management

#### PP-PROFILE-U01 — Persist profile changes in the correct shard

Immediately persist accepted profile changes in the appropriate shard and return the saved account on subsequent retrieval.

#### PP-PROFILE-U02 — Migrate account when shard placement changes

If an allowed edit changes the actual shard key and destination shard, migrate the complete account record. Profile retrieval and email/phone login must still locate it correctly; otherwise update its existing shard.

**Required evidence**

- Edits persist in the correct shard.
- An allowed placement-changing edit migrates the account.
- Profile access and login continue to work after migration.

---

## 3. Common backend architecture requirements — Ultimo

Source: `CommonRequirements_v1.0.pdf`, Section 5.3, pages 10–11.

These requirements apply to the Provider Portal backend when the Ultimo microservices architecture is selected.

#### BE-U01 — Microservices and bounded contexts

Use microservices with bounded contexts for specific business capabilities or related capability groups. Internally, a service may use N-Tier layers, business-capability modules satisfying BE-M01 to BE-M06 requirements, or another suitable pattern.

#### BE-U02 — Kafka inter-service communication

Communicate among microservices through the Kafka message broker. API Gateway routing does not replace this broker-based inter-service communication.

#### BE-U03 — Database ownership per microservice

Give each microservice ownership of its database or databases and a database connection string specific to that microservice.

#### BE-U04 — Rate limiting

Rate-limit requests entering the microservice system. Define the request scope, configured threshold, time window, and response when the limit is exceeded.

#### BE-U05 — API Gateway

Use an API Gateway as a controlled entry point that routes requests to appropriate backend microservices.

#### BE-U06 — Service discovery and connection credentials

Use service discovery to locate available microservice instances. Protect against untrusted services accessing service discovery by enforcing credentials on connection. The API gateway must use discovered service information when routing REST requests.

#### BE-U07 — Unavailable backend destinations

Handle unavailable backend destinations in a controlled manner through the gateway and service-discovery design, including when no suitable instance is available.

#### BE-U08 — Login circuit breaker

Apply circuit breakers to fail fast for unavailable login service, probe service status, and automatically resume routing to healthy or recovered services.

#### Excluded common backend requirement

- `BE-U09` — Excluded because it requires communication with other ecosystems through the PMS using a message broker.

---

## 4. Common frontend requirements applicable to Ultimo

Source: `CommonRequirements_v1.0.pdf`, Sections 5.4 and 5.7, pages 11–12.

### 4.1 Frontend layer rules applying at all levels

These are common frontend requirements, not Ultimo-only requirements. They are included because the Ultimo frontend must also comply with them.

#### FE-L01 — Identify frontend layers

Organize the frontend into identifiable UI, hook, and service layers, including within component packages where applicable.

#### FE-L02 — UI responsibilities

Use the UI layer for rendering, presentation, and user interaction. Obtain behavior and data through the hook layer; do not implement backend communication directly in UI rendering code.

#### FE-L03 — Hook responsibilities

Use the hook layer to coordinate behavior, state access, and service calls.

#### FE-L04 — Service responsibilities

Encapsulate backend API communication and request/response handling in the service layer.

#### FE-L05 — Global state management

If global state management is used, place stores, shared-state definitions, and update logic in a separate state-management layer. Hooks coordinate UI access to that layer.

### 4.2 Ultimo headless components

#### FE-U01 — Headless common and business components

Apply headless UI components to at least two common UI elements from FE-M01 and two business components from FE-M02 that share templates or actions. Allow their presentation to be customized for the page context.

#### FE-U02 — Separate reusable behavior from rendering

Separate reusable behavior from page-specific rendering while preserving UI, hook, and service boundaries, with global state in its separate layer when used.

---

## 5. Consolidated requirement checklist

### Provider Portal functional requirements

- [ ] `PP-REG-U01` — SSO provider selection for registration and login
- [ ] `PP-REG-U02` — Persist SSO account profile; no local-password access
- [ ] `PP-REG-U03` — Account shard key, placement, and routing
- [ ] `PP-LOGIN-U01` — SSO authentication and application-issued JWE
- [ ] `PP-LOGIN-U02` — Short-lived access tokens and longer-lived refresh tokens
- [ ] `PP-LOGIN-U03` — Route email and phone login to the correct shard
- [ ] `PP-LOGIN-U04` — Redis email-to-shard routing
- [ ] `PP-LOGIN-U06` — Login circuit breaker and controlled unavailability
- [ ] `PP-PROFILE-U01` — Persist profile changes in the appropriate shard
- [ ] `PP-PROFILE-U02` — Migrate account when shard placement changes

### Backend architecture requirements

- [ ] `BE-U01` — Microservices and bounded contexts
- [ ] `BE-U02` — Kafka inter-service communication
- [ ] `BE-U03` — Database ownership per microservice
- [ ] `BE-U04` — Rate limiting
- [ ] `BE-U05` — API Gateway
- [ ] `BE-U06` — Authenticated service discovery
- [ ] `BE-U07` — Controlled handling of unavailable destinations
- [ ] `BE-U08` — Login circuit breaker

### Frontend requirements

- [ ] `FE-L01` — Identifiable UI, hook, and service layers
- [ ] `FE-L02` — UI rendering and interaction only; no direct backend communication
- [ ] `FE-L03` — Hooks coordinate behavior, state, and service calls
- [ ] `FE-L04` — Services encapsulate backend communication
- [ ] `FE-L05` — Separate global state-management layer when used
- [ ] `FE-U01` — Headless common and business components
- [ ] `FE-U02` — Separate reusable behavior from page-specific rendering

---

## 6. Source documents

1. `ProviderPortalSRS_v1.0.pdf` — Sections 2.1.3, 2.2.3, and 2.3.3 (printed pages 3–6); excluded feature areas in Sections 2.5.3–2.10.3 (printed pages 8–14).
2. `CommonRequirements_v1.0.pdf` — Section 5.3, Backend Ultimo Microservices (printed pages 10–11); Sections 5.4 and 5.7, frontend layer rules and Ultimo headless components (printed pages 11–12).

## 7. Interpretation note

The functional filter is based on explicit dependencies stated in the source specifications. The generic backend and frontend architecture requirements are retained as implementation requirements for the Provider Portal. No new business behavior, API contract, data fields, thresholds, or acceptance criteria have been invented.
