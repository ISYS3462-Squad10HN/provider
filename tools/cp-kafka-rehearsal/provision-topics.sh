#!/usr/bin/env bash
set -euo pipefail

broker=localhost:9092
kafka=/opt/kafka/bin
property=(room-search provider-rooms)
booking=(booking-quote booking-create booking-status booking-cancel)
rating_request=rs.pp.cp.rating-statistics.request
rating_reply=rs.cp.pp.rating-statistics.reply
review_request=rs.pp.cp.public-reviews.request
review_reply=rs.cp.pp.public-reviews.reply
settlement=rs.cp.pp.payment-settlement
outcome=rs.pp.cp.booking-outcome
smoke=pp-rehearsal.smoke

topic() {
  "$kafka/kafka-topics.sh" --bootstrap-server "$broker" --create --if-not-exists \
    --partitions 3 --replication-factor 1 --config retention.ms=604800000 --topic "$1"
}

allow() {
  local principal=$1 operation=$2
  shift 2
  "$kafka/kafka-acls.sh" --bootstrap-server "$broker" --add \
    --allow-principal "User:$principal" --operation "$operation" "$@"
}

for operation in "${property[@]}" "${booking[@]}"; do
  request="rs.cp.pp.$operation.request"
  reply="rs.pp.cp.$operation.reply"
  topic "$request"
  topic "$reply"
  topic "$request.dlq"
  allow mock-cp Write --topic "$request"
  allow mock-cp Read --topic "$reply"
  allow pp-app Read --topic "$request"
  allow pp-app Write --topic "$reply" --topic "$request.dlq"
done

for name in "$rating_request" "$rating_reply" "$review_request" "$review_reply" "$settlement" "$settlement.dlq" "$outcome" "$smoke"; do
  topic "$name"
done
allow mock-cp Read --topic "$rating_request" --topic "$review_request" --topic "$smoke"
allow mock-cp Write --topic "$rating_reply" --topic "$review_reply" --topic "$smoke"
allow mock-cp Read --resource-pattern-type prefixed --group mock-cp-
allow pp-app Write --topic "$rating_request" --topic "$review_request" --topic "$settlement.dlq" --topic "$outcome"
allow pp-app Read --topic "$rating_reply" --topic "$review_reply" --topic "$settlement"
allow pp-app Read --group pp-property --group pp-booking
allow pp-app Read --resource-pattern-type prefixed --group pp-property-ratings-
