# RoomScanner — Provider Portal (PP) Integration Guide

This repository houses the **Provider Portal (PP)** subsystem of **RoomScanner**. Because our squad splits ownership vertically—with your team owning **Customer Portal (CP)** and our team owning **Provider Portal (PP)**—this guide highlights what you need to read and pay attention to for seamless cross-subsystem integration.

---

## 1. Where to Start Reading
1. **Squad API Contract Repository (Primary Source of Truth):** Check our dedicated shared contract repo first for exact endpoints, Kafka topics, typed JSON schemas, and payload examples.
2. **Provider Portal SRS — Section 3 (*Subsystem Exchange Responsibilities*):** Summarizes what PP provides to and consumes from CP across all shared workflows[ this will be done later].
3. **Architecture & Data Model Docs (`/docs`):** Review our ERD and C4 Container diagrams to see authoritative entity IDs (`providerId`, `roomId`, `bookingId`, `discountPackageId`) and communication boundaries[ this will be done later].

---

## 2. Key Integration Touchpoints to Pay Attention To

| Domain | Our Commitment Tier | What CP Needs to Know |
|---|---|---|
| **Room Search & Catalogue** | **Medium** | PP owns the authoritative room catalogue, branch inventory, images, and multi-field Full-Text Search (FTS) with OR-semantics filtering. CP queries PP and displays returned listings. |
| **Reservations & Payments** | **Simplex** (or **Ultimo** if agreed) | PP is the authoritative owner of reservations. Only the provider's receptionist can approve bookings. Enforce `roomQuantity <= adults + children` before sending requests. Pending bookings hold inventory with **no automatic expiry**. For the selected escrow flow, [PP authorizes release or refund and displays settlement status](reserve_money_dm.md). CP executes payments and recovers eligible provider transfers. |
| **Reviews & Ratings** | **Medium**| CP owns all reviews and statistical calculations. PP supplies booking eligibility (`checkInDate`) and queries CP for provider-level Overall/subcategory scores and preset feedback percentages. |
| **Premium Discounts** | **Simplex** | PP defines discount packages and assigns them to specific rooms. Supply active customer `Premium` status during booking so PP can honor the room's policy. |
| **Regional Events** | **Medium** | CP owns event creation and customer favorites. CP sends the event and city to PP, and PP returns the **top 2 highest-rated providers** in that city. |
| **Shared PMS (Cross-Squad)** | **Ultimo** | Cross-platform room/customer sync via Shared PMS is gated by the provider's active **$200/year PMS subscription**. |

---

## 3. Important Rules & Boundaries
* **No Cross-Database Foreign Keys:** Exchange plain IDs (e.g., `customerId`, `providerId`, `roomId`) via our agreed contract protocols (REST, WebSocket, or Kafka).
* **Data Privacy:** PP search responses exclude private provider account details; CP requests must exclude unrelated private customer data.
* **Sub-Region Scope:** All branches and bookings operate strictly within our squad's assigned sub-region and two selected countries.
* **Contract Changes:** Open a Pull Request in the Squad API Contract repo and tag our team before modifying any shared payload fields or topic names.
