# Provider Booking service

Booking owns local reservation workflow state and payment decisions. Property owns daily capacity and the inventory allocation ledger. The browser uses the existing booking list, approval, cancellation, and archive routes on port 8083.

## Run with Customer Portal

Start Property and Booking with the same private `BOOKING_INTERNAL_KEY`. Point `BOOKING_PROPERTY_URL` at Property and `BOOKING_URL` at the Booking edge. The edge forwards browser and internal Booking traffic to the primary, with the standby as backup. Both instances use the same database and Kafka consumer group. Keep the internal routes reachable only on the trusted service network.

Set `BOOKING_KAFKA_ENABLED=true` only with the configured Customer Portal broker and allowed squad ID. Use the partner's TLS/SCRAM configuration and topic ACLs. Broker provisioning requires the following topics and the `.dlq` companion for each request and settlement input:

| Operation | Input | Output |
|---|---|---|
| Quote | `rs.cp.pp.booking-quote.request` | `rs.pp.cp.booking-quote.reply` |
| Create | `rs.cp.pp.booking-create.request` | `rs.pp.cp.booking-create.reply` |
| Status | `rs.cp.pp.booking-status.request` | `rs.pp.cp.booking-status.reply` |
| Cancel | `rs.cp.pp.booking-cancel.request` | `rs.pp.cp.booking-cancel.reply` |
| Decision | Receptionist HTTP action or durable rejection | `rs.pp.cp.booking-outcome` |
| Settlement | `rs.cp.pp.payment-settlement` | Persisted payment status |

Contract reference is `ISYS3462-Squad10HN/api-contract` at `ed4c9951f8fface43e290078b5e51efe6af1b484`. Customer Portal verifies and captures funds in the sandbox, then reports the capture on the trusted Kafka channel. Booking authorizes release or refund and records each reported result. Retry the same order after an uncertain response. A timeout alone provides no refund authority.

For deployment acceptance, exercise quote/create replay, overlapping stays, approval, cancellation, refund settlement, and primary failover with the actual Customer Portal. A delayed inventory release stays in the outbox until Property accepts it.
