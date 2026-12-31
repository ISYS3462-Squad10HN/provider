# Provider Property

Catalogue REST and Kafka listing queries for local CP–PP integration. The property service owns its catalogue database shards. Booking owns reservations separately. Search and room details are observations; booking must coordinate atomic inventory allocation before accepting paid orders.

## Run

Use Java 25 and Maven 3.9. Run `mvn test` for service tests and `mvn package` for the executable jar.

Copy `.env.example` to `.env` and set database credentials and Kafka bootstrap servers. Supply the broker's SCRAM credentials through `KAFKA_SASL_JAAS_CONFIG`. Shared Kafka uses `SASL_SSL` and hostname verification. Mount the broker CA truststore into the container when required and set `KAFKA_SSL_TRUSTSTORE_LOCATION` to its container path. Use `KAFKA_SECURITY_PROTOCOL=PLAINTEXT` only with a local test broker.

Run `docker compose config --quiet` and `docker compose up --build`. Compose starts the directory, JP and KR databases and the service. The broker must be reachable from the container. Provision request, reply and dead letter topics with three partitions and seven-day retention before starting. Grant only the necessary topic permissions.

For a local JVM, configure the three JDBC URLs and credentials in `application.yaml` through environment variables. Set Kafka environment variables explicitly. Default database ports are 5436, 5437 and 5438. Compose keeps databases on its internal network.

To be found by the [gateway](../gateway/README.md), set `EUREKA_ENABLED=true` and `EUREKA_PASSWORD`, see the [registry](../discovery/README.md).

Set `PROPERTY_ACCOUNT_URL` to the Account service URL reachable from Property. REST forwards the bearer token to Account's `/api/providers/me` and requires the provider receptionist role. Account outages fail closed. Set `PROPERTY_FRONTEND_ORIGIN` to the web app origin and `PROPERTY_PUBLIC_URL` to the externally reachable Property URL for uploaded images. Configure positive `PROPERTY_JPY_PER_USD` and `PROPERTY_KRW_PER_USD` rates for CP replies. Missing or nonpositive rates stop startup. Rates are deployment configuration and must be maintained by the operator.

## Data

Startup creates the directory and shard tables. Startup seeds `market` from `markets.tsv`. Catalogue setup registers each provider's country in `provider_route`. For imported data, reconcile the shard and directory before activation. Retain existing owner IDs. New catalogue records use UUIDv7. Remove stale directory entries only after reconciling the shard.

Dated queries require inventory rows for every occupied night, excluding checkout. Missing days use the listed quantity. Undated queries use listed quantity. Room prices are stored in branch currency. Existing USD prices remain USD until explicitly edited. CP replies convert prices to USD per night using the configured rates, rounded half up to cents. Policy references are scoped to the provider.

## Catalogue REST

Send `Authorization: Bearer <access token>` to all catalogue routes. The authenticated provider owns every returned or modified record. Use `JP` or `KR` for `{country}`. The first write initializes the provider from Account. Set the category in Account with `PUT /api/providers/me` before creating catalogue records. The country-specific provider endpoint also accepts `{"category":"HOTEL"}`. Provider name and logo come from Account.

| Method | Route under `/api/catalogue/{country}` | Purpose |
| --- | --- | --- |
| PUT | `/provider` | Set country-specific category |
| GET | `/markets` | List supported cities and time zones |
| GET, POST | `/branches` | List or create branches |
| GET, PUT, DELETE | `/branches/{id}` | Read, update or archive a branch |
| GET, POST | `/branches/{id}/rooms` | List or create rooms |
| GET | `/rooms/archived` | List archived rooms |
| GET, PUT, DELETE | `/rooms/{id}` | Read, update or archive a room |
| GET, PUT | `/rooms/{id}/inventory` | Read inclusive `from` and `to` ISO dates or upsert a JSON array of `{"date":"2026-12-24","availableQuantity":2}` |
| POST, PUT | `/rooms/{id}/images` | Upload multipart `file` and optional `caption`, or replace image order with an array of `{"imageId":"...","caption":"..."}` |
| DELETE | `/rooms/{id}/images/{imageId}` | Remove an image |
| GET, POST | `/policies` | List or create discount packages |
| GET, PUT | `/policies/{id}` | Read or update a package, setting `active` to false to cancel |
| PUT | `/policies/{id}/rooms` | Set the rooms that use a package with `{"roomIds":["..."]}`. Rooms left out lose it, a listed room leaves the package it had. All or nothing, returns 204 |

`GET /api/catalogue-media/{country}/{imageId}` serves public room images without a token. Use the URLs returned in room responses. All catalogue routes require a provider token. POST creation returns 201 and successful deletes and inventory writes return 204.

Branch input:

```json
{"name":"Tokyo East","address":"1 Example Street","cityCode":"JP-TYO"}
```

Room input (use `JPY` for JP or `KRW` for KR, in whole currency units):

```json
{"name":"Double","roomType":"DOUBLE_BED","description":"Courtyard view","sharedOnPartnerSites":false,"listedQuantity":3,"maxGuests":2,"nightlyPrice":12000,"currency":"JPY","amenities":["FREE_WIFI"],"policyId":null}
```

Policy input:

```json
{"packageName":"Premium saver","description":"Member rate","discountPercentage":10,"startsOn":null,"endsOn":null,"active":true}
```

Running packages of a provider have different names in each country, ignoring case; a name already in use returns 409 with `errors[0].field` `packageName`. A package that has ended, or is past `endsOn`, can't be changed or started again (409).

Use the returned IDs for subsequent requests. A new room-policy assignment requires an enabled policy belonging to the same provider and country whose end date has not passed in that market. Scheduled policies can be assigned before they start. An existing assignment can be retained or removed when editing a room after its package ends. Room photo uploads accept PNG, JPEG and WebP up to 5 MiB each, with up to 10 photos per room. An upload beyond the limit returns 409. Provider logos are managed by Account and accept PNG and JPEG only. Returned image URLs remain public after archival. Image ordering requires every current image exactly once. Invalid input returns 400, unavailable policies or conflicting image orders return 409, missing or unowned records return 404, and unavailable dependencies return 503.

A room has at most 10,000 of its kind and 100 guests. Numbers must be JSON whole numbers: `2.9` and `"4"` return 400, as does text with a zero character. A new package can't end before today. Photos are opened to check they are pictures. When a country's database is down, its requests return 503 after 3 seconds.

Archival moves rooms into the archive and retains identity rows for references. List archived rooms with `GET /api/catalogue/{country}/rooms/archived`. Branch archival also archives its rooms. The portal returns 409 when Booking reports a pending reservation. Archiving preserves confirmed reservations and their inventory holds. Inventory writes upsert the supplied dates and cannot exceed listed quantity. Changing a room's listed quantity moves the available quantity of every coming day by the same amount, so the rooms already taken stay taken. It returns 409 when a coming day has more rooms taken than the new quantity. Changes to daily inventory require coordination with the separate Booking service before live activation.

## Kafka

The service consumes `rs.cp.pp.room-search.request` and `rs.cp.pp.provider-rooms.request`. Replies use `rs.pp.cp.room-search.reply` and `rs.pp.cp.provider-rooms.reply` respectively. Payloads are JSON. Header values are UTF-8 strings using the AsyncAPI names `correlationId`, `idempotencyKey`, `replyTo`, `sentAt` and optional `traceparent`. Replies copy the correlation ID.

EXACT applies filters to one room before grouping and paging. Omitted mode retains legacy OR matching. Cursors bind to normalized criteria. Reusing an idempotency key with different payload bytes is rejected. Read retries can observe updated inventory. Request bindings persist in the directory; define retention before production use.

### Request and reply examples

CP publishes requests and PP publishes responses using the [shared AsyncAPI contract](https://github.com/ISYS3462-Squad10HN/api-contract/blob/main/API%20contracts/customer-provider.asyncapi.yaml). Publish JSON with UTF-8 headers `correlationId` (UUID), `idempotencyKey` (16–128 characters), `replyTo` (the matching reply topic), and `sentAt` (ISO instant). Optional `traceparent` is copied to the reply. Replies use the request key and correlation ID. Requests with invalid headers, unreadable JSON, or no usable provider ID use the configured retry and dead-letter handling, as do reply publication failures.

Search request:

```json
{"matchMode":"EXACT","city":"Tokyo","country":"JP","cityCode":"JP-TYO","roomTypes":["DOUBLE_BED"],"categories":["HOTEL"],"amenities":["FREE_WIFI"],"checkInDate":"2026-12-24","checkOutDate":"2026-12-26","roomQuantity":1,"adults":2,"children":0,"limit":20}
```

`city`, `country`, `cityCode` and `limit` (1–50) are required. Send `limit`, `roomQuantity`, `adults` and `children` as JSON integers. Optional `q` filters text, and `cursor` takes the previous `nextCursor`. Supply both dates or neither, with checkout after check-in and at most 30 nights. Room types are `BUNK_BED`, `SINGLE_TWIN_BED`, `DOUBLE_BED`. Categories are `RESORT`, `HOTEL`, `MOTEL_HOSTEL`, `HOMESTAY`. Amenities are `FREE_WIFI`, `KITCHEN`, `WASHING_MACHINE`, `PETS_ALLOWED`.

Search replies contain `status`, `items`, `nextCursor`, `hasMore`, optional `matchMode` and `error`. Each item includes provider identity, location, offered room types, amenities, availability and starting USD price per night.

Search resolves the country and city in the market directory, then queries only the country's catalogue shard. A missing or mismatched market returns an error, and a storage failure returns `ERR_SOURCE_UNAVAILABLE` with no partial page. The provider availability total is capped at the largest supported 32-bit count. Ratings are requested separately from CP for the returned provider IDs.

Rooms request:

```json
{"providerId":"provider-1","roomId":"room-1","checkInDate":"2026-12-24","checkOutDate":"2026-12-26","roomQuantity":1}
```

Only `providerId` is required. Supply both stay dates or neither. Undated requests use listed quantity. Dated requests use the lowest available quantity across the nights of the stay, excluding checkout. Replies carry public provider and room fields, including the original room and branch IDs, ordered image URLs, a public branch address when available, and a nullable discount policy.

The baseline schema supports requests without a city. For the proposed [market-scoped lookup](https://github.com/ISYS3462-Squad10HN/api-contract/issues/22), PP also accepts `"cityCode":"JP-TYO"`, filters by that market before returning any room, and echoes the city on scoped replies. A room in another city yields a scoped `NOT_FOUND`. A scoped individual-room request without `roomQuantity` can return zero availability. When a minimum quantity is requested, a known listing with insufficient inventory yields an empty successful reply. Booking still verifies the selected branch and issues the authoritative quote.

For requests with a valid provider ID and reply headers, malformed fields return `ERR_INVALID_REQUEST`, a reused key with different bytes returns `ERR_IDEMPOTENCY_CONFLICT`, and temporary storage failures return `ERR_SOURCE_UNAVAILABLE`. A retry can reuse the same correlation ID, idempotency key, and request bytes. The requester can accept one matching reply.

## Ratings and reviews

For ratings and reviews, PP sends an on-demand `{"providerIds":["provider-1"]}` over `rs.pp.cp.rating-statistics.request` and reads CP's calculated figures from `rs.cp.pp.rating-statistics.reply`. A successful zero-count result has a null average. Review pages use `rs.pp.cp.public-reviews.request` and `rs.cp.pp.public-reviews.reply` for the signed-in provider, with up to ten comments per page and an optional CP cursor. See the [review feed contract](https://github.com/ISYS3462-Squad10HN/api-contract/blob/main/API%20contracts/local-review-feed.yaml).

PP waits for its reply listener to have a partition for the reply topic before sending. A read allows up to four attempts, with two seconds per attempt and backoff of 100, 200, and 400 ms plus up to 50 ms of jitter. Retries keep the same request body, correlation ID, idempotency key and timestamp. Exhaustion returns HTTP `503`. Review cursors rejected by CP return `400`, and forbidden review scopes return `403`. PP requests fresh data on each read and keeps no local ratings or review cache.

## Regional events

CP provisions `rs.cp.pp.event-suggestion.request` and `rs.pp.cp.event-suggestion.reply`. Set `PROPERTY_KAFKA_EVENTS_ENABLED=true` when the PP service has permission to consume and publish on those topics and to write its event dead-letter topic (`PROPERTY_EVENTS_DLQ`). The request and reply use the favorite ID as the Kafka key. PP echoes the correlation ID. A replay with the same correlation must keep the original payload. A new correlation can request a fresh ranking for the same favorite.

Example request:

```json
{"favoriteId":"favorite-1","eventId":"event-1","eventName":"Spring Festival","eventCity":"Seoul","eventCountry":"KR","eventCityCode":"KR-SEL","eventStartDate":"2027-04-12","eventEndDate":"2027-04-18"}
```

PP checks the single event-market shard for rooms available every night of the remaining stay. For ongoing events the stay starts on today's date in the event market. Checkout is excluded, with a one-night stay for a one-day event or a request on the last day. PP requests current ratings from CP, and returns at most two providers, with unrated providers ranked last and returned with a null overall rating. Rating ties break by provider ID. The reply includes the event and favorite IDs, event name and original dates, location, publication time, and public provider data. It uses the cheapest eligible room for the displayed nightly price and branch name. If the catalogue or rating source fails, PP lets Kafka retry the request and uses the dead-letter topic if processing still fails. A failed lookup produces no empty success reply.

CP schedules the exchange for immediate delivery for ongoing events and favorites made within two months of the start. CP schedules earlier favorites for two months before the start and checks the favorite and active Premium eligibility again before delivery. PP ranks on request and sends no customer information.

## Verification

Unit tests cover filtering, paging, location failures and provider lookup. To run the PostgreSQL integration tests locally from this directory with Java 25 and Docker Compose, run

```sh
docker compose -p property-test -f compose.test.yaml up -d --wait
PROPERTY_TEST_JDBC_URL=jdbc:postgresql://127.0.0.1:5439/property_test \
PROPERTY_TEST_DB_USER=property PROPERTY_TEST_DB_PASSWORD=property mvn test
docker compose -p property-test -f compose.test.yaml down
```

The test database is temporary and uses port 5439. The environment variables enable the PostgreSQL tests, which otherwise skip. CI supplies its own PostgreSQL service. Run the shared Kafka contract examples against the configured broker and populated shards for integration evidence. Verify reply ACLs, retry and dead letter delivery, database restart and actual cross-service traces before activation.

## Premium discount history

Packages remain in the Property database. Policy edits and cancellations create immutable revisions. Room assignments and market changes are recorded in room policy history. Cancelled packages cannot be reactivated. A room can reference a future active package.

Set `PROPERTY_INTERNAL_TOKEN` to enable authenticated internal policy lookup. With that bearer token, POST `{"country":"JP","roomId":"...","at":"2026-12-31T14:59:59Z"}` to `/internal/room-policy` for the room and policy at submission time. POST the same body to `/internal/room-policy/history` for historical policy evidence, including after room archival. The receiving service must validate the trusted submission against that evidence. Dates use the market's timezone and are inclusive. Legacy rows are seeded with their currently stored policy because earlier edits cannot be reconstructed.

For a discounted submission, the receiver can POST trusted booking evidence to `/internal/room-policy/verify`. Supply `country`, `roomId`, `providerId`, `policyId`, `revision`, `percentage`, `timeZone`, `membershipTier`, `membershipValidUntil`, `sentAt`, `subtotalMinor`, `discountMinor` and `totalMinor`. The endpoint checks historical assignment, revision, dates, membership expiry and arithmetic. Authenticate the calling service and verify submission authenticity before forwarding evidence. A missing historical policy returns 404.
