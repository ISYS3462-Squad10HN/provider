# Project Charter — Provider Portal Team

> **RoomScanner · 4 team members · Target: Ultimo**

See the [editable Charter](Provider%20Portal%20Project%20Charter.docx) and [sprint overview](../../sprints/Provider%20Portal%20Sprint%20Plan%20and%20Review.docx).

## 1. Project Summary

RoomScanner **Provider Portal (PP)** helps accommodation providers manage accounts, properties, rooms, availability, reservations, Premium discounts, ratings, and annual PMS subscriptions. PP owns authoritative **room inventory and booking records**.

- **Sub-region:** East Asia — **Japan and South Korea**.
- **Target:** **Ultimo** architecture and applicable functional/integration requirements.
- **Shared PMS:** Cross-squad publication, discovery, booking and aggregate ratings are in scope for design review with Squad 9. Squad 10 proposal rev. 0.5 (01 Dec 2026) is an internal working draft. [Customer #31](https://github.com/ISYS3462-Squad10HN/customer/issues/31) tracks review and joint sign-off.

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
- **Local CP–PP escrow (agreed direction):** PP calculates room pricing/discounts and returns a **15-minute quote**. The third-party gateway holds the funds. PP holds the room and the receptionist decides. CP executes the gateway release on approval or the authorised refund/reversal on rejection or cancellation. Rev. 0.5 leaves the local CP–PP schemas unchanged.
- **Proposed Shared PMS route:** A modular PMS with PostgreSQL on shared Machine 5 connects privately to both squads’ Machine 4 Kafka brokers. The requesting CP reaches PMS through its own broker. Booking Relay uses the owning squad’s broker to reach its PP adapter. The owning PP controls subscription entitlement, listings, live inventory, quotes and reservations. The requesting CP collects and refunds its original charge. Use the owner’s quote expiry and currency. The settlement record and no-transfer sandbox treatment remain proposals, separate from local escrow.
- **Proposed booking and entitlement rules:** Derive the subscription cutoff at 00:00 on the day after the validity date in the branch’s time zone. Block a first durable acceptance at or after that cutoff or after the original request deadline plus five seconds. Replay stored results for already accepted owner keys. After a forwarded create, a timeout or bare owner miss stays pending. Require durable closure of the same key for a final cancel-before-create when no booking exists. An existing booking can be cancelled by the authoritative owner result. The requester CP handles its separate check-in-date cancellation cutoff. Refund only an authorised definitive outcome and deduplicate against the original capture. A late create must preserve a definitive cancellation.
- **Proposed ratings and review ownership:** The stay-verifying CP retains the review. The owning PP receives only average, count and the snapshot timestamp for the provider/partner aggregate. Quang coordinates Team 20’s owner-adapter review. Listing Publication implementation ownership, the broker owner, deployed connectivity and joint sign-off remain open.

## 5. Milestones and Deliverables

| When | Provider team deliverables |
|---|---|
| **Before M1** | Review the local CP–PP contract and integration matrix. Record PP feedback and open Shared PMS decisions in Customer #31. |
| **Weekly** | At least **2 stand-ups**, minutes uploaded within **24 hours**; sprint review/retrospective and visible GitHub activity. |
| **04 Dec 2026, 18:00 — M1** | Complete the **Project Charter**, Provider ERD/data model, **1 FE + 1 BE C4 Container**, **2 FE + 2 BE C4 Component** diagrams, technical report, API contract, presentation and contribution evidence. Record Shared PMS requirement mapping, typed examples, synthetic fixture expectations and open decisions. |
| **13 Jan 2027, 18:00 — M2** | Demonstrate the deployed Provider Portal and local CP–PP integration. Verify private Machine 5 connectivity to both brokers and access controls before a live Shared PMS demonstration. Submit contract, GitHub evidence and the squad final ZIP. |

**Immediate M1 priorities:** Align the PP ERD and updated C4/deployment view with BE-U09, DEP-U05 and PP-PMS-S01/S02. Prepare typed examples against the pinned shared drafts and two-direction synthetic browse-to-book walkthroughs. Record expiry, lost-reply, duplicate and cancellation cases as expected results until executed. Record a canonical revision and both squads’ approvals before claiming shared contract sign-off.

## 6. Workflow and Collaboration

Use GitHub **Product Backlog → Sprint Backlog → In Progress → Review → Staging → Done**; include **Deployment** for M2 development tasks and maintain **Documentation** records. From Sprint Backlog onward, tasks need an assignee, deadline, effort estimate and Definition of Done. Review PRs, record **did / do / blockers**, and document partner dependencies. Each member must be able to explain the designs they contributed to during the interview.

## 7. Quality Goals and Risks

The design report will give **2 advantages and 2 limitations** for each quality: **maintainability, extensibility, resilience, scalability, security and performance**, with concrete Provider examples (M1-P03).

| Key risk | Mitigation |
|---|---|
| Duplicate bookings / stale availability | Define hold and reservation state transitions, inventory checks and failure handling. |
| Kafka/CP–PP contract mismatch | Agree schemas and correlation/retry behavior; review PRs and run contract tests. |
| Escrow approval, release or refund inconsistency | Separate booking and payment states; preserve gateway references and expose actual outcomes. |
| Machine 5 failure, unverified access or unclear module ownership | Keep the local booking flow independently demonstrable. Assign shared module and broker owners, approve a private SCRAM/TLS route, and verify positive reachability and unauthorised-topic denial from Machine 5 in M2. |
| Missing contribution evidence or late design updates | Update issues, PRs, review records and stand-up minutes regularly. |
