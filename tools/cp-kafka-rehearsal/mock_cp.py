import argparse
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from time import monotonic
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from confluent_kafka import Consumer, KafkaException, Producer


RATING_REQUEST = "rs.pp.cp.rating-statistics.request"
RATING_REPLY = "rs.cp.pp.rating-statistics.reply"
COMMENTS_REQUEST = "rs.pp.cp.public-reviews.request"
COMMENTS_REPLY = "rs.cp.pp.public-reviews.reply"
SMOKE = "pp-rehearsal.smoke"
OPERATIONS = ("room-search", "provider-rooms", "booking-quote", "booking-create",
              "booking-status", "booking-cancel")


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def now():
    return datetime.now(timezone.utc).isoformat()


def ratings_fixture(provider_ids):
    return [{"providerId": provider_id, "overallRating": 4.5, "overallRatingCount": 42,
             "subcategories": [{"category": "SERVICE", "averageScore": 4.8, "ratingCount": 40,
                               "presetOptions": [{"starGroup": "4_5_STARS", "optionCode": "FOOD",
                                                  "label": "Delicious food", "selectionCount": 21,
                                                  "percentage": 52.5}]},
                               {"category": "FRIENDLINESS", "averageScore": 4.6, "ratingCount": 38,
                                "presetOptions": []},
                               {"category": "ROOM", "averageScore": 4.4, "ratingCount": 36,
                                "presetOptions": [{"starGroup": "4_5_STARS", "optionCode": "CLEAN_ROOM",
                                                   "label": "Clean room", "selectionCount": 18,
                                                   "percentage": 50}]}]}
            for provider_id in provider_ids]


def comments_fixture(provider_id, cursor):
    next_cursor = f"{provider_id}:next"
    if cursor is None:
        return {"status": "OK", "items": [{"comment": "Quiet room and a helpful front desk.",
                                          "createdAt": "2026-12-21T09:00:00Z"}], "nextCursor": next_cursor}
    if cursor == next_cursor:
        return {"status": "OK", "items": [{"comment": "The room was clean and comfortable.",
                                          "createdAt": "2026-12-20T09:00:00Z"}], "nextCursor": None}
    return {"status": "INVALID_CURSOR"}


class Kafka:
    def __init__(self, topics):
        protocol = os.getenv("KAFKA_SECURITY_PROTOCOL", "SASL_SSL")
        config = {"bootstrap.servers": os.environ["KAFKA_BOOTSTRAP_SERVERS"],
                  "security.protocol": protocol, "allow.auto.create.topics": False}
        if protocol == "SASL_SSL":
            config.update({"sasl.mechanism": os.getenv("KAFKA_SASL_MECHANISM", "SCRAM-SHA-512"),
                           "sasl.username": os.environ["KAFKA_USERNAME"],
                           "sasl.password": os.environ["KAFKA_PASSWORD"]})
            if ca_file := os.getenv("KAFKA_CA_FILE"):
                config["ssl.ca.location"] = ca_file
        else:
            require(protocol == "PLAINTEXT" and os.getenv("ALLOW_LOCAL_PLAINTEXT") == "1",
                    "Use SASL_SSL, or explicitly enable PLAINTEXT for an isolated local broker.")
        self.producer = Producer(config | {"message.timeout.ms": 10000})
        self.consumer = Consumer(config | {"group.id": f"mock-cp-{uuid4()}",
                                           "auto.offset.reset": "latest", "enable.auto.commit": False})
        self.consumer.subscribe(topics, on_assign=self.start_at_end)
        deadline = monotonic() + 35
        while not self.consumer.assignment():
            require(monotonic() < deadline, "No Kafka assignment. Check endpoint, topics and group ACLs.")
            self.poll(0.25)

    @staticmethod
    def start_at_end(consumer, partitions):
        for partition in partitions:
            _, partition.offset = consumer.get_watermark_offsets(partition, timeout=5)
        consumer.assign(partitions)

    def poll(self, seconds):
        message = self.consumer.poll(seconds)
        if message is not None and message.error():
            raise KafkaException(message.error())
        return message

    def send(self, topic, key, body, headers=None):
        errors = []
        self.producer.produce(topic, key=key, value=json.dumps(body).encode(), headers=headers,
                              on_delivery=lambda error, _: errors.append(error) if error else None)
        require(self.producer.flush(12) == 0 and not errors, f"Publish failed on {topic}: {errors}")

    def request(self, operation, key, body, correlation=None, sent_at=None):
        correlation = correlation or str(uuid4())
        reply = f"rs.pp.cp.{operation}.reply"
        headers = {"correlationId": correlation, "idempotencyKey": correlation,
                   "sentAt": sent_at or now(), "replyTo": reply}
        self.send(f"rs.cp.pp.{operation}.request", key, body, headers)
        deadline = monotonic() + 25
        while monotonic() < deadline:
            message = self.poll(0.25)
            if (message is not None and message.topic() == reply and
                    dict(message.headers() or []).get("correlationId") == correlation.encode()):
                require(message.key() == key.encode(), f"{reply}: wrong reply key for {correlation}")
                print(f"OK {reply} key={key} correlation={correlation}")
                return json.loads(message.value())
        raise RuntimeError(f"Timed out on {reply} key={key} correlation={correlation}")


def property_http(path, method="GET", body=None, expected=200):
    base = os.environ["PP_PROPERTY_URL"].rstrip("/")
    request = Request(base + path, method=method, data=None if body is None else json.dumps(body).encode(),
                      headers={"Authorization": f"Bearer {os.environ['PP_ACCESS_TOKEN']}",
                               "Content-Type": "application/json"})
    try:
        response = urlopen(request, timeout=18)
    except HTTPError as error:
        response = error
    with response:
        require(response.status == expected, f"{method} {path}: expected HTTP {expected}, got {response.status}")
        return json.load(response) if expected in (200, 201) else None


def seed(check_in, run_id):
    catalogue = "/api/catalogue/JP"
    provider = property_http(catalogue + "/provider", "PUT", {"category": "HOTEL"})
    branch = property_http(catalogue + "/branches", "POST",
                           {"name": f"Rehearsal {run_id}", "cityCode": "JP-TYO",
                            "address": "1 Example Street"}, 201)
    room = property_http(catalogue + f"/branches/{branch['branchId']}/rooms", "POST",
                         {"name": "Rehearsal Double", "description": "Synthetic rehearsal data",
                          "roomType": "DOUBLE_BED", "sharedOnPartnerSites": True, "listedQuantity": 3,
                          "maxGuests": 2, "nightlyPrice": 12000, "currency": "JPY",
                          "amenities": ["FREE_WIFI"], "policyId": None}, 201)
    room_id = room["roomId"]
    property_http(catalogue + f"/rooms/{room_id}/inventory", "PUT",
                  [{"date": str(check_in + timedelta(days=day)), "availableQuantity": 3} for day in range(2)], 204)
    return provider["providerId"], room_id


def ratings_test(kafka, provider_id, replies, expected_attempts):
    path = "/api/search/ratings?" + urlencode({"providerIds": provider_id})
    deadline = monotonic() + 19
    attempts = 0
    original = None
    with ThreadPoolExecutor(max_workers=1) as pool:
        result = pool.submit(property_http, path, expected=200 if replies else 503)
        while not result.done() and monotonic() < deadline:
            message = kafka.poll(0.15)
            if message is None or message.topic() != RATING_REQUEST or message.key() != provider_id.encode():
                continue
            headers = dict(message.headers() or [])
            correlation = headers["correlationId"].decode()
            UUID(correlation)
            require(headers.get("replyTo") == RATING_REPLY.encode(), "Ratings replyTo did not match the contract")
            require(json.loads(message.value()) == {"providerIds": [provider_id]}, "Unexpected Ratings request body")
            identity = (message.value(), headers)
            require(original is None or original == identity, "Ratings retry changed the original message")
            original = identity
            attempts += 1
            print(f"OK {RATING_REQUEST} key={provider_id} correlation={correlation} attempt={attempts}")
            if replies and attempts == expected_attempts:
                kafka.send(RATING_REPLY, provider_id,
                           {"status": "SUCCESS", "providers": ratings_fixture([provider_id])},
                           {"correlationId": correlation})
        response = result.result(timeout=1)
    require(attempts == expected_attempts, f"Ratings expected {expected_attempts} attempts, got {attempts}")
    if replies:
        require(response == ratings_fixture([provider_id]), f"Ratings did not match the CP fixture: {response}")
    print(f"PASS ratings: {attempts} attempt(s), HTTP {200 if replies else 503}")


def ratings_responder(kafka):
    print("Ready for PP Ratings and Comments requests. Press Ctrl+C to stop.")
    while True:
        message = kafka.poll(0.25)
        if message is None:
            continue
        request = json.loads(message.value())
        headers = dict(message.headers() or [])
        correlation = headers["correlationId"].decode()
        UUID(correlation)
        if message.topic() == COMMENTS_REQUEST:
            provider_id = request["providerId"]
            reply_topic = COMMENTS_REPLY
            reply = comments_fixture(provider_id, request.get("cursor"))
        else:
            provider_ids = request["providerIds"]
            provider_id = provider_ids[0]
            reply_topic = RATING_REPLY
            reply = {"status": "SUCCESS", "providers": ratings_fixture(provider_ids)}
        require(headers.get("replyTo") == reply_topic.encode() and
                message.key() == provider_id.encode(), "Invalid feedback reply topic or key")
        kafka.send(reply_topic, provider_id, reply, {"correlationId": correlation})
        print(f"OK {reply_topic} key={provider_id} correlation={correlation}")


def application_test(kafka):
    run_id = str(uuid4())
    check_in = datetime.now(ZoneInfo("Asia/Tokyo")).date() + timedelta(days=7)
    stay = {"checkInDate": str(check_in), "checkOutDate": str(check_in + timedelta(days=2)), "roomQuantity": 1}
    provider_id, room_id = seed(check_in, run_id)
    room_query = stay | {"providerId": provider_id, "roomId": room_id}

    def stock(dates=None):
        reply = kafka.request("provider-rooms", provider_id, room_query | (dates or {}))
        require(reply["status"] == "SUCCESS" and reply["providerId"] == provider_id, "Rooms reply failed")
        rooms = [room for room in reply["rooms"] if room["roomId"] == room_id]
        require(len(rooms) == 1 and rooms[0]["pricePerNight"] == 80, "Expected one seeded USD 80.00 room")
        return rooms[0]["availableQuantity"]

    def check_both_nights(expected):
        for day in range(2):
            start = check_in + timedelta(days=day)
            quantity = stock({"checkInDate": str(start), "checkOutDate": str(start + timedelta(days=1))})
            require(quantity == expected, f"{start}: expected sellable stock {expected}, got {quantity}")

    search = kafka.request("room-search", run_id, stay | {
        "matchMode": "EXACT", "city": "Tokyo", "country": "JP", "cityCode": "JP-TYO",
        "roomTypes": ["DOUBLE_BED"], "categories": ["HOTEL"], "amenities": ["FREE_WIFI"],
        "adults": 2, "children": 0, "limit": 50})
    require(search["status"] == "SUCCESS" and any(item["providerId"] == provider_id and
            item["cityCode"] == "JP-TYO" for item in search["items"]), "Seeded provider missing in room search")
    require(stock() == 3, "Expected initial stock of 3")
    print("PASS property: hotel found and seeded room stock = 3")

    order = {"orderId": run_id, "originSquadId": os.getenv("BOOKING_PARTNER_SQUAD", "SQUAD-10")}
    terms = order | room_query | {"adults": 2, "children": 0, "membershipTier": "STANDARD"}
    quote = kafka.request("booking-quote", run_id, terms)
    require((quote["status"], quote["amountMinor"], quote["currency"]) == ("QUOTED", 16000, "USD"),
            "Expected a USD 160.00 quote")
    create = terms | {"quoteId": quote["quoteId"], "customerId": "mock-cp-customer",
                      "payment": {"status": "CAPTURED", "paymentId": run_id, "amountMinor": 16000,
                                  "currency": "USD", "providerReference": f"mock-{run_id}", "capturedAt": now()}}
    correlation, sent_at = str(uuid4()), now()
    created = kafka.request("booking-create", run_id, create, correlation, sent_at)
    require(created["bookingStatus"] == "PENDING_APPROVAL" and created["bookingId"], "Booking was not created")
    replay = kafka.request("booking-create", run_id, create, correlation, sent_at)
    require(replay == created and stock() == 2, "Replay changed the booking or allocated extra stock")
    check_both_nights(2)
    status = kafka.request("booking-status", run_id, order)
    require(status["result"] == "FOUND" and status["reservation"]["bookingId"] == created["bookingId"],
            "Unexpected booking status lookup")
    cancelled = kafka.request("booking-cancel", run_id, order | {"bookingId": created["bookingId"],
        "customerId": create["customerId"], "cancelledBy": "CUSTOMER", "reason": "Rehearsal cleanup"})
    require(cancelled["decision"] == "ACCEPTED", "Cancellation was not accepted")
    cancelled_status = kafka.request("booking-status", run_id, order)
    require(cancelled_status["reservation"]["bookingStatus"] == "CANCELLED_BY_CUSTOMER",
            "Booking status did not reflect the cancellation")
    deadline = monotonic() + 25
    while stock() != 3:
        require(monotonic() < deadline, "Cancellation did not restore inventory")
        kafka.poll(0.5)
    check_both_nights(3)
    print(f"PASS booking: {created['bookingId']} replayed once and cancellation restored stock")

    for replies, attempts in ((True, 1), (True, 2), (False, 4)):
        ratings_test(kafka, provider_id, replies, attempts)


def smoke(kafka):
    key = str(uuid4())
    kafka.send(SMOKE, key, {"runId": key})
    deadline = monotonic() + 15
    while monotonic() < deadline:
        msg = kafka.poll(0.25)
        if msg is not None and msg.topic() == SMOKE and msg.key() == key.encode():
            require(json.loads(msg.value()) == {"runId": key}, "Smoke payload changed")
            print(f"PASS Kafka round trip key={key}")
            return
    raise RuntimeError("Kafka smoke consumer did not receive the record")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=("smoke", "test", "ratings"))
    choice = parser.parse_args().mode
    topics = {"smoke": [SMOKE], "ratings": [RATING_REQUEST, COMMENTS_REQUEST],
              "test": [RATING_REQUEST] + [f"rs.pp.cp.{op}.reply" for op in OPERATIONS]}
    modes = {"smoke": smoke, "ratings": ratings_responder, "test": application_test}
    try:
        client = Kafka(topics[choice])
        try:
            modes[choice](client)
        finally:
            client.consumer.close()
    except KeyboardInterrupt:
        sys.exit(130)
    except (RuntimeError, OSError, KafkaException, KeyError, ValueError) as error:
        sys.exit(f"FAIL: {error}")
