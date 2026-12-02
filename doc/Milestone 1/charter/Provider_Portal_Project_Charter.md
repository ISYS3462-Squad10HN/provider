# Project Charter — Provider Portal Team

> **RoomScanner · 4 team members · Target: Ultimo**

## 1. Project Summary

RoomScanner **Provider Portal (PP)** helps accommodation providers manage accounts, properties, rooms, availability, reservations, Premium discounts, ratings, and annual PMS subscriptions. PP owns authoritative **room inventory and booking records**.

- **Sub-region:** East Asia — **Japan and South Korea**.
- **Target:** **Ultimo** architecture and applicable functional/integration requirements.
- **PMS:** Cross-squad browse, booking and rating summaries are in scope for design review with Squad 9. See the [Shared PMS Provider design](../architecture/shared-pms-integration.md).

## 2. Team and Roles

| Team Member | GitHub Username | Primary Role |
|---|---|---|
| Le Quang Thao | `Handsomeboy88888` | Reviewer and UI Developer |
| Nguyen Phu Minh Quang | `Quang6574` | Sprint Master and Back-end Developer |
| Nguyen Khuong Cong Minh | `minhngu82` | Tester and UI Developer |
| Luong Gia Bao | `giabaoo420` | Product Owner and Back-end Developer |


## 3. Provider Scope and Ownership

- **Provider services:** registration/login, provider profiles, branches, room CRUD, images, amenities, quantities, availability, and room-search results supplied to CP.
- **Reservations:** PP stores bookings, holds requested room quantities, applies booking rules, and allows **receptionist-only approval**; authorized customer/receptionist cancellation is coordinated with CP.
- **Business features:** room discount policies for eligible Premium customers, display of **CP-calculated** provider ratings, **USD 200/year** provider PMS subscriptions, and event-location accommodation recommendations.
- **System boundary:** PP determines room availability, quotes/discounts and booking decisions; CP owns customer accounts, reviews/statistics, event favorites, and gateway-facing customer payment operations.

## 4. Architecture, Integration and Payment

- **PP architecture and stack:** **Ultimo microservices** with service-owned data, API Gateway, service discovery, rate limiting, circuit breakers, booking-service redundancy, Redis and Kafka where required. Based on the latest team chat, **Spring Boot (backend)**, **React (frontend)** and **Kafka (messaging)** are the current PP implementation direction. **PP database, Java version, React build tooling and frontend architecture tier are still to be confirmed**; CP's choices should not be assumed automatically.
- **CP–PP integration:** **Kafka request/response with correlation IDs** for Ultimo workflows, following the agreed API contract. Shared identifiers use **UUIDv7**. Current Kafka parameters: **SCRAM-SHA-512 over TLS**, **3 partitions**, **7-day retention**; implementation and topic-level details remain subject to the shared contract.
- **Escrow workflow (agreed direction):** PP calculates room pricing/discounts and returns a **15-minute quote**. CP initiates payment through a **third-party gateway, which holds the funds**; PP holds the room and the receptionist decides. On approval, CP executes the gateway release/transfer; on rejection/cancellation, **PP requests the return and CP executes the gateway refund/reversal**, reporting the actual outcome. CP does **not** hold customer funds itself.
- **Shared PMS:** The working proposal places modular PMS and PostgreSQL on shared Machine 5, connected to both squads' Kafka brokers. The owning PP controls entitlement, listings, live quotes, inventory and reservations. The requesting CP collects and refunds its own charge. Team 20 reviews the PP adapter interface. Shared Listing Publication implementation ownership, broker connectivity and joint sign-off remain open. This is a separate flow from local CP–PP escrow.

## 5. Milestones and Deliverables

| When | Provider team deliverables |
|---|---|
| **Before M1** | Project Charter; review and update the shared CP–PP API contract and integration matrix. |
| **Weekly** | At least **2 stand-ups**, minutes uploaded within **24 hours**; sprint review/retrospective and visible GitHub activity. |
| **04 Dec 2026, 18:00 — M1** | Complete **Provider ERD/data model**, **1 FE + 1 BE C4 Container**, **2 FE + 2 BE C4 Component** diagrams, technical report, API contract, presentation and contribution evidence. |
| **13 Jan 2027, 18:00 — M2** | Implemented and deployed Provider Portal, CP–PP/PMS integration demonstrations, API contract, GitHub evidence and squad final ZIP. |

**Immediate M1 priorities:** publish PP data model; reconcile API contract/PR; update C4 diagrams for microservices, Spring Boot, React, Kafka and the planned PMS boundary; complete technical report, charter, contribution declaration and integration matrix. Implement and test the core Ultimo flows before advanced PMS implementation.

## 6. Workflow and Collaboration

Use GitHub **Product Backlog → Sprint Backlog → In Progress → Review → Staging → Done**; include **Deployment** for M2 development tasks and maintain **Documentation** records. From Sprint Backlog onward, tasks need an assignee, deadline, effort estimate and Definition of Done. Review PRs, record **did / do / blockers**, and document partner dependencies. Each member must be able to explain the designs they contributed to during the interview.

## 7. Quality Goals and Risks

The design report will give **2 advantages and 2 limitations** for each quality: **maintainability, extensibility, resilience, scalability, security and performance**, with concrete Provider examples (M1-P03).

| Key risk | Mitigation |
|---|---|
| Duplicate bookings / stale availability | Define hold and reservation state transitions, inventory checks and failure handling. |
| Kafka/CP–PP contract mismatch | Agree schemas and correlation/retry behavior; review PRs and run contract tests. |
| Escrow approval, release or refund inconsistency | Separate booking and payment states; preserve gateway references and expose actual outcomes. |
| Shared PMS ownership and connectivity open | Assign shared module and broker owners, agree the owner-facing rules with Squad 9, and verify Machine 5 connectivity to both brokers before implementation sign-off. |
| Missing contribution evidence or late design updates | Update issues, PRs, review records and stand-up minutes regularly. |
