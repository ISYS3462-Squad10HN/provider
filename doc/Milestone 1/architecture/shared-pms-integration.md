# Shared PMS integration for Provider Portal

**Design status:** Squad 10 proposal v0.5, 1 December 2026. Working draft for internal review. Joint sign-off, module ownership, and deployed broker access remain open.

This design describes the cross-squad Provider Portal (PP) adapter. The intra-Squad 10 CP–PP schemas and local escrow flow remain governed by the squad contract. The [M1 review tracker](https://github.com/ISYS3462-Squad10HN/customer/issues/31) records decisions and the agreed contract copies when available.

## Architecture and ownership

- **Browse:** Requesting CP Discovery uses its own squad's Kafka broker. Shared PMS Listing Search reads its limited catalogue. Browse price and capacity are indicative. Direct links preserve the owner squad and owner-issued IDs. An empty search result and a temporarily unavailable source have distinct outcomes. The local CP–PP catalogue exchange remains a separate route.
- **Live quote, create and cancel:** Requesting CP Commerce uses its own broker to reach PMS Booking Relay. Relay uses the owning squad's broker and PP adapter to reach the owning PP. Owning PP is authoritative for live availability, the quoted amount, currency and expiry, and the reservation state. Each portal connects only to its own broker.
- **Publication:** PP owns subscription, listings and room stock. Draft Part 3 proposes authorised full-record publication with strictly increasing `listingVersion` and a stable `pmsListingId` across withdrawal and renewal. Team 20 reviews the owner-side interface. Implementation ownership for the shared Listing Publication module is open. That shared module and each portal's adapter are separate scopes. Squad 9's minimal publication mock is an M1 demo fallback.
- **Other proposed module owners:** Squad 9 Team 18 proposes Listing Search, Team 17 proposes Booking Relay, and Squad 10 Team 19 is the proposed Rating Sharing owner. Confirm these assignments and infrastructure ownership before scheduling implementation.
- **Deployment:** The proposal puts one modular PMS and PostgreSQL on shared Machine 5. PMS connects privately to both squads' Machine 4 Kafka brokers. Machine 5 is a single point of failure. Record reachability and the broker owners before calling the deployment ready. Use the existing SCRAM-SHA-512 over TLS baseline, then verify the private route, advertised host and port, CA/SAN, and a distinct least-privilege PMS identity on each broker. Agree a receiver-owned topic manifest with keys, ACLs, partitions, retention and replay ownership.

This extends the [PP backend container view](backend-container.drawio.svg) with the proposed deployment and the [Room Search component view](component_diagram/component_diagram_RoomSearch.svg) with the requester/owner routing distinction. Trace this design to `BE-U09`, `DEP-U05`, `PP-PMS-S01/S02` and `INT-U01–U03`.

## Provider adapter rules

| Area | Proposed design |
| --- | --- |
| **Entitlement** | Convert the inclusive `subscriptionValidTo` date to midnight **the following day in the owning branch's IANA timezone**. The resulting UTC instant must equal PP's `subscriptionExpiresAt`. Relay checks new quotes and the first eligible create before forwarding. Before its first durable create write for a key, PP checks live entitlement and the original `deadlineAt` plus five seconds of tolerance. No first write at or after the subscription cutoff, or after the original deadline plus tolerance. A resend extends neither guard. An already accepted key replays its stored result. Withdrawal and a stale cache cannot grant access. Existing reservations follow their own lifecycle. Post-expiry interpretation still needs lecturer confirmation. |
| **Quote** | PP provides the authoritative quote ID, amount, currency and `expiresAt`. There is no fixed shared quote duration. CP handles explicit acceptance and payment timing. The intra-squad quote TTL discrepancy is a separate decision. |
| **Durable booking identity** | Keep the requester key `(squadCode, orderId)`, Relay's opaque `pmsBookingId`, and PP's booking ID distinct. On the owner side, use the stable `pmsBookingId` for replay and closure, including when no local booking ID exists. A duplicate accepted create returns the stored result without another inventory hold. Model a durable outcome or closure record that can exist independently of a reservation. |
| **Cancel before create** | Relay may close locally only when it can prove the create was never forwarded. If already forwarded and PP finds no booking, only a durable same-key closure with `error.details.keyClosed: true` makes the rejection final in that race. A bare `BOOKING_NOT_FOUND`, timeout, or bare refusal after a forwarded create was resent remains `OUTCOME_UNKNOWN`. Team 20 has not guaranteed the closure flag. A confirmed owner `CANCELLED` for an existing booking is definitive without the flag. A definitive cancel-before-create resolves the outstanding create as `FAILED/CANCELLED`. A late create cannot reopen a cancelled order. |
| **Customer cutoff** | Team 19 proposes that requesting CP durably accept a new eligible self-service cancellation strictly before the start of the booked check-in date in the owning branch's timezone. If that zone cannot be verified, CP routes to support. An already accepted cancellation can arrive after the cutoff. Owning PP applies its reservation-state and idempotency checks without a second requester cutoff or a new wire field. Receptionist cancellation follows its separate path. Joint incorporation remains open. |
| **Payment and settlement** | Requesting CP collects and refunds its original charge. Owning PP records `PARTNER_COLLECTED`; the shared flow uses no second charge or local escrow transfer. An acknowledgement, timeout or bare owner miss does not authorise a refund. CP refunds at most once after a definitive result that authorises it. In the proposed sandbox, track settlement separately from refund and make no cross-squad transfer. Stop unpaid settlement on definitive rejection or cancellation. Adjust prior exports or payouts explicitly. Lecturer treatment of off-sandbox transfers remains open. |
| **Ratings** | Source CP keeps the canonical review. Proposed PMS-API-16 provides only the latest provider/partner average and count via `pms.rating.snapshot`, ordered by `asOf`. Ignore older snapshots. A verified zero count has a null average. Missing or unavailable data stays distinct from zero. Partner review text, customer identity and payment data are outside this aggregate path. Local CP ratings and comments are a separate exchange. |

The deployment/topic review must check recovery retention, including whether the Squad 10 broker can retain `pms.booking.outcome` for at least seven days. Requester create/cancel and outcome messages are keyed by `orderId` in the draft. Durable owner deduplication is required even when commands arrive on separate topics or out of order.

The draft requester flow allows up to four attempts on missing replies or retryable errors, with a fresh `messageId`, the same `correlationId` and business key, and an incremented `attempt`. An explicit `OK` with `OUTCOME_UNKNOWN` ends CP resends for that operation. Booking Relay reconciles through outcomes and authorised replay. The shared flow has no status-lookup operation. Use the pinned drafts below for the actual wire fields and topic directions.

## M1 design checks

These are expected results for synthetic walkthroughs. Record the draft revision and observed results separately when the cases are exercised.

| Case | Expected result |
| --- | --- |
| Publish, browse and open a fresh link in both directions | The owner IDs survive the link. A Squad 9 guest can reach a Tokyo owner quote and a Squad 10 guest can reach a Hanoi owner quote in the synthetic fixture. An unpublished result differs from a temporary PMS failure. |
| Entitlement expires after forwarding | If PP has never accepted the key, it rejects the first write at the branch-local cutoff. If PP has already accepted the key, it replays the stored result. |
| Booking reply lost | Replaying the same owner key produces one reservation and one inventory hold. |
| Cancel arrives before a forwarded create | A bare miss stays pending and does not authorise a refund. An authoritative same-key closure prevents a late inventory hold. |
| Existing booking cancelled, then an older create result arrives | The booking remains cancelled. Any authorised refund is deduplicated against the original capture. |
| Rating archive or settlement correction | An older rating snapshot cannot undo an archive. A cancelled booking does not create new payable settlement even while the customer refund is pending. |

## Review references

- [Squad 10 PMS review PR #9](https://github.com/ISYS3462-Squad10HN/api-contract/pull/9) and [Team 20 ownership discussion](https://github.com/ISYS3462-Squad10HN/api-contract/pull/9#issuecomment-7308691984).
- Draft [Search Part 1](https://github.com/RMIT-Squad-9-System-Architecture/pms-master/blob/08bdaf960564f29d61400e3c2e04d8e1535fc1a1/technical-documents/pms-contract/01-search-operations.md), [Booking Part 2](https://github.com/RMIT-Squad-9-System-Architecture/pms-master/blob/9b1248bdc49a7dce34e5c2ed9efa426e8715eb1d/technical-documents/pms-contract/02-booking-operations.md) and [Provider Part 3](https://github.com/RMIT-Squad-9-System-Architecture/pms-master/blob/c8b51d97e229ce7b3f9802aa4db662757691d588/technical-documents/pms-contract/03-provider-portal-operations.md).
- [Team 20 owner feedback](https://github.com/RMIT-Squad-9-System-Architecture/pms-master/pull/11#issuecomment-7305397926), [PP cancellation cutoff feedback](https://github.com/ISYS3462-Squad10HN/api-contract/pull/9#issuecomment-7316143661) and [Team 19's follow-up on the shared draft](https://github.com/RMIT-Squad-9-System-Architecture/pms-master/pull/6#issuecomment-7316304055).
