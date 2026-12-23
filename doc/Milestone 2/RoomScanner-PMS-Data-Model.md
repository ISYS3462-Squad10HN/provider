# RoomScanner cross-squad PMS data model and handoff

**Squad 10 review candidate for Squad 9.** This proposal defines the public listing records and private operations both squads need to browse and book each other's rooms. Japan and South Korea are our publication markets. The same interface applies in both directions, with the other squad supplying its own markets. Use this model to agree the shared Kafka contract and keep matching, versioned copies for Milestone 1.

- The **hotel-side Provider Portal (PP)** owns providers, branches, rooms, inventory, prices, discount policies, PMS subscriptions and reservations.
- The **booking-side Customer Portal (CP)** owns its customer accounts, orders and customer payment execution. Squad 10's proposed route has its PP forward partner catalogue and booking traffic. Squad 9 proposes its CP send those requests directly. Both approaches can use the same PMS operations through an authenticated origin adapter, subject to joint approval. The source CP owns ratings and reviews for its providers under the agreed rating policy.
- **Shared PMS** holds the public catalogue projection, the common market catalogue and private booking routing records. It runs on shared Machine 5 and routes messages over Kafka. The proposed deployment and open alternatives appear below. Each portal keeps its own database and authoritative records.

## Locations in Japan and South Korea

PMS supports listing publication and search across all 47 prefecture-level areas in Japan (`JP`) and all 17 first-tier areas in South Korea (`KR`). Every valid branch address maps to one search market, including addresses in towns, villages, counties and islands. A search market is the area covered by one shared `cityCode`. It can be a city, a rural municipality or a group of administrative areas. [Japan Statistics Bureau](https://www.stat.go.jp/english/data/handbook/pdf/2024all.pdf) · [South Korean Ministry of the Interior and Safety](https://www.laiis.go.kr/lips/mlo/wco/wholeCountryList.do)

## Address-to-market rules

| Country and address area | Search market |
| --- | --- |
| Japan, Tokyo special wards | Tokyo (`JP-TYO`) covers the 23 special wards, including Shinjuku. Other Tokyo-to municipalities have their own markets, including Hachioji City and Ogasawara Village. [Tokyo municipality list](https://www.english.metro.tokyo.lg.jp/municipalities-within-tokyo) |
| Japan, all other municipalities | Each city, town or village has its own market. Wards of a designated city map to that city. Address details such as a ward or *machi-aza* stay in the branch address. [Japan e-Stat area classifications](https://data.e-stat.go.jp/lodw/index.php/en/node/34) · [Japan address registry](https://www.digital.go.jp/en/policies/base_registry_address) |
| South Korea, Seoul and metropolitan cities | Each first-tier city has one market covering its districts and any counties within its boundary. Gangnam-gu maps to Seoul (`KR-SEL`). Gijang-gun maps to Busan. Incheon has its own market. [Local Autonomy Act, Articles 2–3](https://elaw.klri.re.kr/eng_mobile/viewer.do?hseq=62494&key=10&type=part) · [Seoul districts](https://english.seoul.go.kr/city-hall/history-of-administration/2-evolution-of-the-administrative-districts/) · [Busan districts and county](https://www.busan.go.kr/eng/autonomous-districts) |
| South Korea, provinces | Each city (*si*) or county (*gun*) has its own market. A district within a provincial city maps to its parent city. Jeju City and Seogwipo are separate markets within Jeju Special Self-Governing Province. [Local Autonomy Act, Articles 2–3](https://elaw.klri.re.kr/eng_mobile/viewer.do?hseq=62494&key=10&type=part) · [Jeju Special Act](https://elaw.klri.re.kr/eng_mobile/viewer.do?hseq=68835&key=&type=new) |
| South Korea, Sejong | Sejong has one market covering its towns, townships and neighborhoods. It is a first-tier city with no lower-tier municipality. [Sejong City Council](https://council.sejong.go.kr/upload/etcnews/20240812021224206-05433.pdf) |

The publishing Provider Portal resolves the branch against the official administrative reference for its country. It keeps the source code and parent area locally and sends the formatted public address separately from the PMS city fields. For Japan, use the Digital Agency address registry and municipality codes. For South Korea, use the Ministry of the Interior and Safety road-name address data and its administrative identifiers. [Japan address registry](https://www.digital.go.jp/en/policies/base_registry_address) · [South Korea address data and schema](https://business.juso.go.kr/jst/jstAddressDownload)

## Shared location fields

| Field | Type | Rule |
| --- | --- | --- |
| `countryCode` | string | ISO 3166-1 alpha-2. The branch country is `JP` or `KR` for these listings. |
| `cityCode` | string | Stable PMS market identifier using the `PM12` pattern `^[A-Z]{2}-[A-Z]{3}$`. The prefix matches `countryCode`. |
| `name` | string | Catalogue display name for the market. |
| `timeZone` | string | IANA time zone. The catalogue assigns `Asia/Tokyo` for Japan and `Asia/Seoul` for South Korea. |

The shared catalogue assigns one code to each market. Its coverage is complete when each address-bearing area in the official references resolves to exactly one market. Keep the code when its display name changes. If a boundary change moves a branch to another market, resolve its address again and update its listing. Retain retired codes in the catalogue's history so they cannot be reassigned. [Shared PMS proposal, PM12](https://github.com/8Knights-Squad-System-Architecture/pms-master/pull/3/files) · [IANA time zone database](https://www.iana.org/time-zones)

Example city records

```json
[
  {"cityCode": "JP-TYO", "name": "Tokyo", "countryCode": "JP", "timeZone": "Asia/Tokyo"},
  {"cityCode": "KR-SEL", "name": "Seoul", "countryCode": "KR", "timeZone": "Asia/Seoul"}
]
```

### Branch data customers see

| Field | Type | Rule |
| --- | --- | --- |
| `branchId` | opaque string, required | Stable source PP branch identity. A branch belongs to one provider and may list multiple rooms. |
| `countryCode`, `cityCode` | strings, required | The source PP publishes the registered pair. PMS validates it against the catalogue. A valid market with no matches returns an empty result. An unknown or mismatched pair returns a typed validation error. |
| City `name` and `timeZone` | strings, required | Include both in the published city object with `countryCode` and `cityCode` to match proposed PM12. PMS validates the code pair and uses the catalogue values for reads. Show a broader area in the selector when names repeat. |
| `branchAddress` | display string, required | Full public address of the property, including its ward or district and postcode where applicable. Confirmations use the address of the selected branch. |
| `districtName` | optional string | Verified ward, district or equivalent administrative label when applicable. A town or village needs no district placeholder. |
| `areaName` | optional string | Recognizable neighbourhood or locality when the source PP can verify it. Show this on the room card, with `districtName` and then the city name as fallbacks. |

PMS searches by the selected `countryCode` and `cityCode`. For example, Tokyo includes Shinjuku without requiring the traveller to choose a ward. The formatted address can also participate in agreed full-text search. Resolve ambiguous addresses before publication. Keep official source identifiers and detailed address components with the source PP. Booking requests carry stable room and order references. The hotel PP resolves the room's branch and market and validates any accompanying identifiers against that record.

Stay dates use `YYYY-MM-DD` in the hotel's time zone, with checkout excluded from nightly inventory. A property check-in time, if supplied, is displayed in hotel local time. Quote expiry, subscription expiry, payment timestamps and any exact cancellation cutoff use UTC date-time instants. A confirmation may render a cutoff in the hotel's local time. Retain the booked branch address, stay dates and time zone with the order or reservation so later catalogue edits do not change what the traveller was shown.

## Shared records

| Record | Key and relationship | Fields and constraints |
| --- | --- | --- |
| **Market** | `(countryCode, cityCode)` | Display name, parent label where needed, IANA `timeZone`, lifecycle and stable code history. A branch resolves to exactly one market. |
| **Published room** | `(sourceSquadId, roomId)` | `providerId`, `branchId`, branch location, public provider name/category/logo, room name/type/description, image URLs, amenity codes, base nightly price and currency, listed capacity, source `listingVersion` and `subscriptionExpiresAt`. The source PP guarantees that `roomId` is unique within its squad. Multiple branches under one provider are allowed. |
| **Live availability reply** | Provider scope, stay dates and room IDs | Hotel PP returns observed `availableQuantity` per room for the requested stay and an `asOf` timestamp via the proposed dated room-read path. The catalogue stores listed capacity. Live inventory stays with the hotel PP, which matches the stay dates and requested party/quantity. |
| **Booking route** | `(originSquadId, orderId)` | Immutable `hotelSquadId` copied from the selected listing's `sourceSquadId`, plus `providerId`, `roomId`, optional `reservationId` once allocated, route state and latest hotel-side revision. PMS saves the route before forwarding create and uses it for follow-up. Keep the route for a terminal rejection even if a reservation was never allocated. |
| **Reservation outcome** | `(originSquadId, orderId, revision)` | Hotel decision, optional reservation ID, stay and provider evidence, and any payment action, action ID and settlement state. CP applies newer revisions and uses the stay evidence for customer order views and review eligibility. |
| **Payment settlement** | `(originSquadId, orderId, paymentActionId, settlementRevision)` | Hotel squad, action, amount/currency, verified result or safe failure code and safe sandbox reference. Refund reports carry customer refund and provider recovery separately. |
| **Rating and review reads** | `(sourceSquadId, providerId)` | Overall rating and count, category statistics where supported, and freshness. Public reviews are paged and use a jointly approved field allowlist. The review owner, cross-platform aggregation and update rules need agreement. Source CP supplies authoritative values on demand. |

Use opaque strings for squad, order, provider, branch, room, quote and reservation IDs. Map the local `squadCode` envelope to the canonical source or origin identity for that operation. `sourceSquadId` is the listing owner, `originSquadId` is the seller and `hotelSquadId` is the listing owner on an order. Revisions and counts are integers. Shared prices and payments use non-negative integer minor units and a declared three-letter currency. A quote binds price, currency, room, dates, room quantity, party and applicable membership snapshot. Use USD in the examples to match the partner draft and the current squad display contract. The squad adapter maps legacy USD decimals to USD minor units. Future JPY or KRW amounts require agreed currency handling. Keep price presentation separate from payment execution.

## Catalogue and room list

1. **Publish and withdraw.** The hotel-side PP publishes rooms for providers with an active PMS subscription. PMS checks the subscription's authoritative expiry at request time. A cleanup job may remove expired rows. Updates carry a newer complete snapshot. Archives and withdrawals leave a version marker so a duplicate or older publication cannot restore a room. Before quoting and reserving, the hotel-side PP rechecks entitlement. The provider's annual PMS subscription is distinct from the customer's Premium membership.
2. **Find providers.** `pms.search.providers` uses the market plus agreed keyword and structured filters. Group summaries by `(sourceSquadId, providerId)`. Include public name, logo, category, offered room types, amenities, indicative starting price and authorised ratings. The market and entitlement gates apply independently of the squad's OR rule for text and structured filters. If the live availability filter is active, include a provider only when at least one of its rooms is observed to match the dates, party and quantity. An unreachable hotel PP makes availability unknown. Mark the response partial if potential matches could not be verified.
3. **List or open rooms.** `pms.search.rooms` uses the source squad and provider IDs, with optional branch or room scope. Carry the selected market and travel dates from the search page when supplied. Return each room's public name, type, description, amenities, images, indicative nightly price, full branch location and booking references. Validate ownership of a selected branch or room and return a typed error for a mismatch. Use an opaque, query-bound cursor and a stable sort order for both searches.
4. **Check availability.** Squad 9's PM6 uses a static catalogue and the hotel PP for the live quote. Our local room-list contract and PP-SEARCH-S03 call for available quantity on the room list. To satisfy both, propose that `pms.search.rooms` requests a bounded live availability read from the hotel PP for the visible page when dates are supplied. The hotel PP returns the quantity available across every night in the stay. The squads must agree the internal request/reply operation. On timeout, return the room as browseable with availability marked unknown and fetch a fresh quote before payment. Static room capacity conveys how many units the property lists. Keep the dated room-list probe on the acceptance checklist until both squads agree and demonstrate it.

The current squad AsyncAPI uses room types `BUNK_BED`, `SINGLE_TWIN_BED` and `DOUBLE_BED`, categories `RESORT`, `HOTEL`, `MOTEL_HOSTEL` and `HOMESTAY`, and amenities `FREE_WIFI`, `KITCHEN`, `WASHING_MACHINE` and `PETS_ALLOWED`. Our later squad proposal also lists `PRIVATE_BATHROOM`, `AIR_CONDITIONING` and `DISABLED_GUEST_FACILITIES`. Confirm partner mappings and the effective union before either squad accepts extra codes.

## Kafka exchanges and booking lifecycle

The following names follow Squad 9's proposed logical operations where they exist. Confirm the physical topic names, producers, consumers, ACLs, schema versions and error codes jointly. Squad 9 uses `.request` and `.response` for pairs on each Machine 4 broker. The earlier Squad 10 proposal uses squad- and role-scoped routes on a shared broker. Map between names only in the agreed adapter. A request and reply share the same correlation ID. A forwarded hop gets its own message ID and links to its cause. Resends keep the hop's message ID and the original operation key. Apply one request deadline across the hops.

| Exchange | Request or event | Reply or effect |
| --- | --- | --- |
| `pms.listing.publish` / `pms.listing.withdraw` | Hotel PP → PMS. Room snapshot or source squad, room ID and revision. | Update the public projection or retain its withdrawal marker. |
| `pms.search.providers` / `pms.search.rooms` | Origin adapter → PMS. Market search or provider-scoped room query, with stay and page criteria when relevant. | Paged provider summaries or room rows. Validate source/provider/branch scope. A dated hotel-side availability query is proposed. |
| `pms.booking.quote` / `pms.reservation.quote` | Origin adapter → PMS → hotel PP. Origin/hotel squads, order and room references, dates, party/quantity and pricing eligibility. | Quote ID, authoritative amount, currency, discount if applied, and exact expiry, or typed rejection. A quote creates no inventory hold. |
| `pms.booking.create` / `pms.reservation.create` | Origin adapter → PMS → hotel PP. Quote and matching booking inputs, stable write key, agreed minimal guest fields and verified payment evidence. | Hotel PP validates entitlement, quote, payment and all nights of live inventory, then reserves atomically or rejects the whole request. Enforce `roomQuantity ≤ adults + children`. A pending reservation holds its inventory until a decision or authorised cancellation. Return pending approval and reservation ID, or a terminal rejection with a refund action if required. |
| Proposed `pms.booking.status` / `pms.reservation.status` | Origin adapter → PMS → hotel PP. Origin squad and order ID. | Return authoritative outcome or an explicit unknown result. A timeout after capture stays pending reconciliation and uses the original order ID and operation key. |
| `pms.booking.cancel` / `pms.reservation.cancel` | Origin adapter → PMS → hotel PP. Order, authorised actor role, reason and write key. | Hotel PP decides cancellation, releases inventory where applicable and reports any required refund. Hotel-initiated decisions can come through the outcome event. |
| `pms.reservation.outcome` / `pms.booking.outcome` | Hotel PP → PMS → origin adapter. Monotonic reservation decision and stay evidence, plus the relevant payment action. | The origin adapter relays to the booking CP. CP updates the order and customer view, and executes authorised settlement. |
| Proposed settlement event or equivalent verified payment outcome | Origin adapter → PMS → hotel PP. CP's verified result against the original action, amount and currency. | Hotel PP records newer settlement revisions and publishes the next order outcome. In the proposed escrow sandbox, CP reports the customer refund and any recovery of transferred provider funds separately. |
| `pms.rating.summaries` / `pms.rating.reviews` | Requesting CP → PMS → source CP. Scoped provider IDs or provider ID and page cursor. | On-demand scores/counts and the agreed public review projection. Agree the public review fields, moderation and whether source PP needs the proposed `pms.rating.snapshot` event. |

Authenticate each squad and map it to its provisioned routes. Validate payload scope against the authenticated publisher or booking route. Write booking decisions and their outbox events in the same transaction. Deduplicate by origin squad, order and operation key, returning the original outcome for an identical retry. A changed payload under the same key returns a conflict. Use bounded retries and a dead-letter route for exhausted technical failures. Keep uncertain writes in durable reconciliation. PMS catalogue traffic and private booking, settlement and rating traffic use their agreed ACLs and consumer groups.

Both drafts rely on the booking-side payment service to verify the capture and refund its own customer on hotel rejection or cancellation. Squad 9's `PARTNER_COLLECTED` mode sends no provider payout through PMS. Our squad's proposed escrow flow authorises a release after hotel approval and tracks refunds and any transfer reversal independently. Confirm a shared payment mode before implementation. Keep the booking decision, customer refund and any provider payout or recovery as separate facts. Review eligibility travels as provider ID, stay dates and `reviewEligibleFrom` when applicable. Both squads must confirm with the lecturer whether known orders may continue to use status, cancellation and reconciliation after a provider's subscription ends. Block new quotes and reservations immediately at expiry.

## Example partner exchange

These examples use synthetic IDs and show message payloads. Kafka authenticates the caller. The envelope carries the agreed message, correlation and operation identifiers.

**Published Tokyo room**

```json
{
  "sourceSquadId": "squad-a",
  "providerId": "provider-12",
  "branchId": "branch-03",
  "roomId": "room-41",
  "providerName": "Example Hotel",
  "category": "HOTEL",
  "providerLogoUrl": "https://example.com/hotel.png",
  "city": {"countryCode": "JP", "cityCode": "JP-TYO", "name": "Tokyo", "timeZone": "Asia/Tokyo"},
  "branchAddress": "1-2-3 Nishi-Shinjuku, Shinjuku-ku, Tokyo, Japan",
  "districtName": "Shinjuku",
  "areaName": "Nishi-Shinjuku",
  "roomName": "Double Room",
  "roomDescription": "Double room at the Nishi-Shinjuku branch.",
  "roomType": "DOUBLE_BED",
  "amenities": ["FREE_WIFI"],
  "images": ["https://example.com/room-41.png"],
  "nightlyPriceMinor": 10000,
  "currency": "USD",
  "totalRoomQuantity": 8,
  "listingVersion": 7,
  "subscriptionExpiresAt": "2027-08-01T00:00:00Z"
}
```

**Partner opens the provider's room list**

```json
{
  "sourceSquadId": "squad-a",
  "providerId": "provider-12",
  "countryCode": "JP",
  "cityCode": "JP-TYO",
  "checkInDate": "2027-02-12",
  "checkOutDate": "2027-02-14",
  "roomQuantity": 1,
  "limit": 20
}
```

The reply includes room `room-41` with the branch fields above. If the dated hotel-side read succeeds, it can return available quantity **2** across the two nights. That quantity is a live observation distinct from the room's listed capacity of eight units. The equivalent Seoul listing uses `KR-SEL` and `Asia/Seoul`.

**Partner requests the live quote to start booking**

```json
{
  "originSquadId": "squad-b",
  "hotelSquadId": "squad-a",
  "orderId": "order-85",
  "providerId": "provider-12",
  "roomId": "room-41",
  "checkInDate": "2027-02-12",
  "checkOutDate": "2027-02-14",
  "roomQuantity": 1,
  "adults": 2,
  "children": 0,
  "membershipTier": "STANDARD"
}
```

**Quote reply, create request and first reservation outcome**

The examples use a proposed acknowledgement payload for a verified origin-collected capture. The final payment evidence and outcome schemas depend on the PM13 decision.

```json
{
  "quoteReply": {
    "orderId": "order-85",
    "status": "QUOTED",
    "quoteId": "quote-07",
    "amountMinor": 20000,
    "currency": "USD",
    "discountAmountMinor": 0,
    "expiresAt": "2027-02-01T02:15:00Z"
  },
  "createRequest": {
    "originSquadId": "squad-b",
    "hotelSquadId": "squad-a",
    "orderId": "order-85",
    "providerId": "provider-12",
    "roomId": "room-41",
    "quoteId": "quote-07",
    "checkInDate": "2027-02-12",
    "checkOutDate": "2027-02-14",
    "roomQuantity": 1,
    "adults": 2,
    "children": 0,
    "membershipTier": "STANDARD",
    "payment": {
      "mode": "PARTNER_COLLECTED",
      "status": "CAPTURED",
      "amountMinor": 20000,
      "currency": "USD",
      "captureReference": "capture-77",
      "capturedAt": "2027-02-01T02:07:00Z"
    }
  },
  "createReply": {
    "originSquadId": "squad-b",
    "hotelSquadId": "squad-a",
    "orderId": "order-85",
    "reservationId": "reservation-31",
    "bookingStatus": "PENDING_APPROVAL",
    "revision": 1
  }
}
```

The create request carries its stable write key in the Kafka envelope. Preserve the original quote terms, branch and stay details for the origin CP to display. A later hotel outcome supplies the approval or rejection against the same order and reservation reference.

## Squad 9 and Squad 10 decisions

| Topic | Proposed integration and open decisions |
| --- | --- |
| PM1–PM5, hosting and routing | Use Squad 9's proposed shared Machine 5 deployment with PMS and PostgreSQL, bridging the two existing Machine 4 Kafka brokers. Each squad exposes only authorised PMS topics to the authenticated Machine 5 client. Confirm hosting, network reachability, ACLs, routing, retries and reply suffixes. This changes the topology in the earlier Squad 10 shared proposal, which placed the shared broker on Machine 5. |
| PM3, team ownership | Proposed by Squad 9. Team 17 owns Booking Relay, Team 18 owns Listing Search, Team 19 owns Rating Sharing and Team 20 owns Listing Publication. Each CP and PP also maintains its own integration and contract tests. Confirm owners across all four teams. |
| PM6, room data and pricing | Publish the static room data and PM12 city object. Add provider, branch, district/area and source IDs to make the room-list navigation unambiguous. Agree the live dated room-read exchange for available quantity. The hotel PP quotes the actual price and reserves against live inventory. |
| PM7, guest fields | Squad 9 proposes full name, email, phone and country. Our shared draft proposes a display name where reception needs it, with dates and party counts in the booking. Confirm which additional guest fields are strictly required and which party may read them. Keep account IDs and payment credentials in the origin CP. |
| PM8, ratings and reviews | Deliver authorised scores, counts and public review results for partner listings. Confirm whether the CP that sold the stay or the listed provider's source CP accepts a cross-squad review and how the other CP retrieves it. Agree aggregation, moderation, attribution, field visibility and freshness before enabling that write path. |
| PM9–PM12, entitlement and markets | Each PP collects its providers' USD 200 annual fee and persists status/expiry. Enforce entitlement at publishing, discovery, quote and creation. Decide post-expiry access with the lecturer. Use the same city-code format and publish the catalogue entries and branch mappings for both squads' countries. The Japan/Korea rules specify coverage, and complete catalogue data and coverage checks still need delivery. |
| PM13, payment | Choose `PARTNER_COLLECTED` or the proposed clearing-account settlement before freezing the contract. Define what the hotel records as paid, who decides refund eligibility, who executes refunds and what outcome reaches each portal. In Squad 9's proposal, reconciliation of provider payout is outside the sandbox. |
| Provider/Customer Portal adapter changes | Our CP–PP draft uses legacy `city`/ `country`, provider-rooms requests without a source squad, USD display amounts and internal customer identity fields. Map market codes and price representation at the boundary. Carry source-squad identity through details and booking. Keep private CP identity fields local. The PP PDF §8 draft uses a simpler one-step reserve API with guest email and different topics. Agree replacements and update both wire contracts before integration. |

## Verification and sign-off

| Requirement or design source | Model coverage and acceptance evidence |
| --- | --- |
| PP-ROOM-S01 and PP-SEARCH-S01–S03, M01–M02, U01–U02 | Multiple branches, country/city validation, scoped search and paged room list with public fields. Show Tokyo and Seoul cases, different districts in the same market, multiple branches under one provider, paginated results, correct country shard and correlated Kafka responses. |
| PP-PMS-S01–S02 | Hotel PP collects its provider's annual USD 200 payment through its selected payment integration and owns entitlement and profile status. Test visible activation, publication and browse while active, withdrawal and expiry, stale upsert, and an unexpired quote attempted after entitlement expires. Agree existing-order lifecycle access explicitly. |
| PP-BOOK-S01–S02, U01 and CP-BOOK-S01–S02 | Show quote and booking in each direction, one room with two competing orders, all-night atomic reservation, pending approval, duplicate create/cancel, a lost reply and status reconciliation, verified settlement and provider instance failover. Show that similarly named rooms in different squads or branches resolve to the correct property. |
| PP-RATING-S01, U01–U02, both SRS scope sections and PP search display | Demonstrate on-demand, correctly routed ratings, counts and approved public reviews. Use authorised field allowlists and verify that unrelated private data is absent. |
| BE-U09, DEP-U05 and INT-U01–U03 | Show the shared Machine 5 Kafka path for both squads, private route ACLs, the shared catalogue store, controlled retries and failover of a portal instance. Identify shared infrastructure failure separately. |
| TW-S06, TW-M01, TW-U04 and M1 joint handoff | Publish the agreed AsyncAPI with typed request, reply and event schemas, one JSON example for every exchange, shared error and pagination conventions and matching versioned copies held by both squads. The examples here illustrate the data model for review. |

Show the end-to-end flow on real partner portals in both directions and link each of the four teams' contributions. If a partner module is late, use a contract-compatible mock and record which exchanges used it. Each squad keeps the same approved PMS contract in its repository. This proposal is the data model for review. Exact schemas, topic choices, and test evidence follow the joint decisions above.

### Sources

- [Squad 9 PMS plan, PM1–PM13, PR #3](https://github.com/8Knights-Squad-System-Architecture/pms-master/pull/3)
- [PMS requirements and lecturer guidance](https://github.com/8Knights-Squad-System-Architecture/pms-master/blob/main/assignment-requirements/pms-requirements/01-pms-requirements.md)
- Common Requirements v1.1, Customer Portal SRS v1.2, Provider Portal SRS v1.0, and Provider Portal M1 contract draft §8.

- [Squad 10 PMS proposal, revision 0.5](https://github.com/ISYS3462-Squad10HN/api-contract/blob/main/API%20contracts/pms/squad10-proposal.md)
- [Shared PMS contract, Proposed 0.1](https://github.com/ISYS3462-Squad10HN/customer/blob/3ed8ae2273953a2723142a2f24863c18f439c6f8/docs/api/pms-contract/00-index.md)
- [Squad CP–PP AsyncAPI](https://github.com/ISYS3462-Group10HN/api-contract/blob/33a8a900b74683998b40e4f7a44593baaf496880/API%20contracts/customer-provider.asyncapi.yaml)
- [Squad PMS integration work item](https://github.com/ISYS3462-Group10HN/customer/issues/31)
