# Provider Property

Kafka listing queries for local CP–PP integration. The property service owns its catalogue database shards. Booking owns reservations separately. Search and room details are observations; booking must coordinate atomic inventory allocation before accepting paid orders.

## Run

Use Java 25 and Maven 3.9. Run `mvn test` for service tests and `mvn package` for the executable jar.

Copy `.env.example` to `.env` and set database credentials and Kafka bootstrap servers. Supply the broker's SCRAM credentials through `KAFKA_SASL_JAAS_CONFIG`. Shared Kafka uses `SASL_SSL` and hostname verification. Mount the broker CA truststore into the container when required and set `KAFKA_SSL_TRUSTSTORE_LOCATION` to its container path. Use `KAFKA_SECURITY_PROTOCOL=PLAINTEXT` only with a local test broker.

Run `docker compose config --quiet` and `docker compose up --build`. Compose starts the directory, JP and KR databases and the service. The broker must be reachable from the container. Provision request, reply and dead letter topics with three partitions and seven-day retention before starting. Grant only the necessary topic permissions.

For a local JVM, configure the three JDBC URLs and credentials in `application.yaml` through environment variables. Set Kafka environment variables explicitly. Default database ports are 5436, 5437 and 5438. Compose keeps databases on its internal network.

## Data

Startup creates the directory and shard tables. Populate `market` with the agreed city catalogue. Place provider, branch, room, image, amenity, policy and daily inventory rows in the appropriate country shard. Register each provider's country in `provider_route` after the shard data is committed. Retain existing owner IDs. New owner records must use UUIDv7. Remove stale directory entries only after reconciling the shard.

Dated queries require inventory rows for every occupied night, excluding checkout. Missing days yield zero availability. Undated queries use listed quantity. Price values in this local CP contract are USD per night. Policy references are scoped to the provider. No CRUD HTTP routes are exposed.

## Kafka

The service consumes `rs.cp.pp.room-search.request` and `rs.cp.pp.provider-rooms.request`. Replies use `rs.pp.cp.room-search.reply` and `rs.pp.cp.provider-rooms.reply` respectively. Payloads are JSON. Header values are UTF-8 strings using the AsyncAPI names `correlationId`, `idempotencyKey`, `replyTo`, `sentAt` and optional `traceparent`. Replies copy the correlation ID.

EXACT applies filters to one room before grouping and paging. Omitted mode retains legacy OR matching. Cursors bind to normalized criteria. Reusing an idempotency key with different payload bytes is rejected. Read retries can observe updated inventory. Request bindings persist in the directory; define retention before production use.

The room request contract currently has no branch or market selector. Booking must verify the selected provider and room against the returned branch and obtain an authoritative quote. This service does not implement booking creation, payment, PMS routing or inventory reservation.

## Verification

Unit tests cover filtering, paging, location failures and provider lookup. Run the shared Kafka contract examples against the configured broker and populated shards for integration evidence. Verify reply ACLs, retry and dead letter delivery, database restart and actual cross-service traces before activation.
