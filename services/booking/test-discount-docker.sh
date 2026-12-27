#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
compose() { docker compose -p booking-discount-test -f compose.test.yaml "$@"; }
compose up -d --wait
key="booking:test:premium:$(date +%s):$$"
trap 'compose exec -T redis redis-cli DEL "$key" >/dev/null' EXIT
test "$(compose exec -T redis redis-cli SET "$key" '{"policyId":"test","revision":1,"membershipTier":"PREMIUM"}' EX 30 NX)" = OK
test "$(compose exec -T redis redis-cli TTL "$key")" -gt 0
test "$(compose exec -T redis redis-cli GET "$key")" = '{"policyId":"test","revision":1,"membershipTier":"PREMIUM"}'
echo "Redis discount snapshot smoke test passed."
BOOKING_TEST_JDBC_URL=jdbc:postgresql://localhost:55439/booking_test mvn test
PROPERTY_TEST_JDBC_URL=jdbc:postgresql://localhost:55439/booking_test \
PROPERTY_TEST_DB_USER=booking PROPERTY_TEST_DB_PASSWORD=booking_test \
mvn -f ../provider-property/pom.xml test
