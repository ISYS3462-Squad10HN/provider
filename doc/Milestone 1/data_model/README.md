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
| **Reservations & Payments** | **Simplex** (or **Ultimo** if agreed) | PP is the authoritative owner of reservations. Only the provider's receptionist can approve bookings. Enforce `roomQuantity <= adults + children` before sending requests. Pending bookings hold inventory with **no automatic expiry**. |
| **Reviews & Ratings** | **Medium**| CP owns all reviews and statistical calculations. PP supplies booking eligibility (`checkInDate`) and queries CP for provider-level Overall/subcategory scores and preset feedback percentages. |
| **Premium Discounts** | **Simplex** | PP defines discount packages and assigns them to specific rooms. Supply active customer `Premium` status during booking so PP can honor the room's policy. |
| **Regional Events** | **Medium** | CP owns event creation and customer favorites. CP sends the event and city to PP, and PP returns the **top 2 highest-rated providers** in that city. |
| **Shared PMS (Cross-Squad)** | **Ultimo design draft** | Authorised listing publication and new booking access depend on the provider's active **$200/year PMS subscription**. PMS catalogue data is indicative. The owning PP checks live stock and quote terms, and requesting CP owns the customer charge/refund. See the [owner-side design](../architecture/shared-pms-integration.md). |

---

## 3. Important Rules & Boundaries
* **No Cross-Database Foreign Keys:** Exchange plain IDs (e.g., `customerId`, `providerId`, `roomId`) via our agreed contract protocols (REST, WebSocket, or Kafka).
* **Data Privacy:** PP search responses exclude private provider account details; CP requests must exclude unrelated private customer data.
* **Sub-Region Scope:** PP owns branches and inventory in Japan and South Korea. The proposed cross-squad PMS route lets a partner CP request bookings from the owning PP.
* **Contract Changes:** Open a Pull Request in the Squad API Contract repo and tag our team before modifying any shared payload fields or topic names.

## 4. Proposed PMS data model additions

These are storage requirements for the owner adapter pending contract review. The linked ERD models the existing PP entities.

| Data | What the adapter must preserve |
| --- | --- |
| Branch and subscription | Resolve the authoritative branch IANA timezone. Derive the exclusive UTC entitlement cutoff from the branch-local inclusive subscription date. Keep it separate from quote expiry and the requester cancellation cutoff. |
| Listing identity | Persist the same `pmsListingId` after withdrawal and renewal, with a monotonically increasing `listingVersion` for each published record. |
| Booking outcome or closure | Persist the owner-side `pmsBookingId` and result, even when no PP booking exists. Keep the requesting squad and order IDs as external references. Replay durable outcomes and only indicate key closure when a late create cannot reserve stock. |
| Payment and settlement | Record `PARTNER_COLLECTED` and references for cross-squad reservations. Keep refund status independent of settlement and preserve prior exports when recording adjustments. |
| Rating summary | Store the latest provider/partner average, count and `asOf`. Represent a verified zero separately from missing or unavailable data. |

See the [Provider adapter rules and walkthroughs](../architecture/shared-pms-integration.md).
