package squad10.group20.booking;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashMap;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

@Component
class ReservationKafka {
    private static final String IN = "rs.cp.pp.";
    static final String SETTLEMENT = IN + "payment-settlement";
    private final Reservations reservations;
    private final KafkaTemplate<String,String> kafka;
    private final ObjectMapper json;
    private final String origin;

    ReservationKafka(Reservations reservations, KafkaTemplate<String,String> kafka, ObjectMapper json,
            @Value("${BOOKING_PARTNER_SQUAD:SQUAD-10}") String origin) {
        this.reservations = reservations;
        this.kafka = kafka;
        this.json = json;
        this.origin = origin;
    }

    @KafkaListener(topics={IN+"booking-quote.request", IN+"booking-create.request",
            IN+"booking-cancel.request", IN+"booking-status.request",SETTLEMENT},
            autoStartup="${BOOKING_KAFKA_ENABLED:false}")
    public void consume(ConsumerRecord<String,String> record) throws Exception {
        var body = json.readTree(record.value());
        var order = Reservations.order(body);
        if (!origin.equals(order.originSquadId()) || !order.orderId().equals(record.key()))
            throw new IllegalArgumentException("Unexpected booking source or partition key.");
        if (SETTLEMENT.equals(record.topic())) {
            reservations.settlement(body, settlementTime(record));
            return;
        }
        String operation = record.topic().substring(IN.length(),record.topic().length()-".request".length());
        String topic = "rs.pp.cp."+operation+".reply";
        String correlation = header(record,"correlationId");
        if (!UUID.fromString(correlation).toString().equalsIgnoreCase(correlation))
            throw new IllegalArgumentException("Invalid correlation ID.");
        String idem = header(record,"idempotencyKey");
        Instant.parse(header(record,"sentAt"));
        if (idem.length()<16 || idem.length()>128 || !topic.equals(header(record,"replyTo")))
            throw new IllegalArgumentException("Invalid request headers.");
        Object result;
        try {
            result = switch(operation) {
                case "booking-quote" -> reservations.quote(body);
                case "booking-create" -> reservations.create(body);
                case "booking-cancel" -> reservations.cancel(body);
                case "booking-status" -> reservations.status(body);
                default -> throw new IllegalArgumentException("Unknown booking operation.");
            };
        } catch (ResponseStatusException invalid) {
            if (invalid.getStatusCode().value()!=400 || !operation.equals("booking-quote") && !operation.equals("booking-cancel"))
                throw invalid;
            var rejected = new LinkedHashMap<String,Object>();
            rejected.put("orderId",order.orderId());
            if (operation.equals("booking-quote")) rejected.put("status","REJECTED");
            else {
                rejected.put("bookingId",null);
                rejected.put("decision","REJECTED");
            }
            rejected.put("error",new Reservations.Failure("ERR_INVALID_REQUEST","Request does not match the reservation contract."));
            result = rejected;
        }
        var reply = new ProducerRecord<String,String>(topic,record.key(),json.writeValueAsString(result));
        reply.headers().add("correlationId",correlation.getBytes(StandardCharsets.UTF_8));
        var trace = record.headers().lastHeader("traceparent");
        if (trace!=null) reply.headers().add(trace);
        kafka.send(reply).get(5,TimeUnit.SECONDS);
    }

    private static Instant settlementTime(ConsumerRecord<String,String> record) {
        var occurredAt = record.headers().lastHeader("occurredAt");
        if (occurredAt == null || occurredAt.value() == null) return null;
        try {
            return Instant.parse(new String(occurredAt.value(), StandardCharsets.UTF_8));
        } catch (DateTimeParseException ignored) {
            return null;
        }
    }

    private static String header(ConsumerRecord<String,String> record, String name) {
        var value = record.headers().lastHeader(name);
        if (value==null || value.value()==null) throw new IllegalArgumentException("Missing "+name);
        return new String(value.value(),StandardCharsets.UTF_8);
    }
}
