# Mock CP rehearsal with EC2 Kafka

Run the mock CP container on your PC. Run Kafka on the dedicated Ubuntu EC2 instance and PP on a separate app host. The local container sends Property and Booking requests and answers incoming PP Ratings requests. Use an isolated broker and test databases. Booking and Ratings use fixed contract topics, so a different consumer group alone cannot isolate mock traffic from real CP.

## 1. Check the existing Ubuntu broker

```bash
lsb_release -ds
sudo ss -ltnp
sudo docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}'
sudo systemctl list-units --type=service | grep -i kafka || true
```

If you already have a broker, check its listener, credentials, version, and users. Reuse the dedicated broker if it already has a reachable TLS/SCRAM listener and equivalent permissions. Apply the topic and ACL list in `provision-topics.sh` via its authorized admin listener. Use the fresh-broker commands below only for an unused EC2 host or a separate broker instance. The storage format command initializes a new cluster.

## 2. Prepare AWS networking and the certificate

1. Assign a stable public address to the rehearsal EC2 and create a public DNS `A` record, for example `kafka-rehearsal.example.com`.
2. In the broker security group, add inbound TCP `9094` from the PC's public egress IP as a `/32`. If PP also uses this public listener, allow the app host's actual egress IP too. Keep existing management access rules as approved. The recipe binds inter-broker and controller listeners to loopback inside Docker.
3. Obtain a public CA certificate for the DNS name using your approved CA and domain-validation process. Place the leaf certificate, issuing chain, and private key on the Kafka host. Keep the files private and plan for certificate renewal. The listener certificate must include the DNS name in its SAN and serve the complete chain.

[EC2 security group rules](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-rules-reference.html) · [Kafka TLS and authentication](https://kafka.apache.org/41/security/encryption-and-authentication-using-ssl/)

If you control the DNS zone and need a certificate, Certbot can validate it with a temporary TXT record. Use the DNS name from step 1 and follow Certbot's prompts. Use `sudo certbot certificates` to confirm the resulting file paths. Repeat validation before expiry if using manual DNS. [Certbot manual DNS instructions](https://eff-certbot.readthedocs.io/en/stable/using.html#manual)

```bash
sudo apt-get update
sudo apt-get install -y certbot
KAFKA_DNS=kafka-rehearsal.example.com
sudo certbot certonly --manual --preferred-challenges dns -d "$KAFKA_DNS"
sudo certbot certificates
```

## 3. Start a fresh single-node broker when needed

On a fresh Ubuntu broker host with no container engine, install the Ubuntu Docker package. The broker commands use `sudo docker` and Bash. The separate PP app host also needs a current Compose plugin. Replace the DNS name and certificate paths before running the broker commands. [Docker Engine and Compose installation](https://docs.docker.com/engine/install/ubuntu/)

```bash
sudo apt-get update
sudo apt-get install -y docker.io openssl
sudo systemctl enable --now docker
sudo docker version
```

```bash
mkdir -p "$HOME/pp-kafka-rehearsal"
chmod 700 "$HOME/pp-kafka-rehearsal"
cd "$HOME/pp-kafka-rehearsal"
umask 077

KAFKA_DNS=kafka-rehearsal.example.com
CERT_DIR=/etc/letsencrypt/live/$KAFKA_DNS
KAFKA_IMAGE=apache/kafka:4.1.1
STORE_PASSWORD=$(openssl rand -hex 24)
MOCK_PASSWORD=$(openssl rand -hex 24)
PP_PASSWORD=$(openssl rand -hex 24)

sudo openssl pkcs12 -export -name broker \
  -inkey "$CERT_DIR/privkey.pem" -in "$CERT_DIR/cert.pem" \
  -certfile "$CERT_DIR/chain.pem" -out "$PWD/broker.p12" \
  -passout "pass:$STORE_PASSWORD"

cat > broker.properties <<EOF
process.roles=broker,controller
node.id=1
controller.quorum.voters=1@127.0.0.1:9093
listeners=INTERNAL://127.0.0.1:9092,CONTROLLER://127.0.0.1:9093,EXTERNAL://0.0.0.0:9094
advertised.listeners=INTERNAL://127.0.0.1:9092,EXTERNAL://$KAFKA_DNS:9094
listener.security.protocol.map=INTERNAL:PLAINTEXT,CONTROLLER:PLAINTEXT,EXTERNAL:SASL_SSL
inter.broker.listener.name=INTERNAL
controller.listener.names=CONTROLLER
listener.name.external.sasl.enabled.mechanisms=SCRAM-SHA-512
listener.name.external.scram-sha-512.sasl.jaas.config=org.apache.kafka.common.security.scram.ScramLoginModule required;
listener.name.external.ssl.keystore.type=PKCS12
listener.name.external.ssl.keystore.location=/run/kafka/broker.p12
listener.name.external.ssl.keystore.password=$STORE_PASSWORD
listener.name.external.ssl.key.password=$STORE_PASSWORD
log.dirs=/var/lib/kafka/data
offsets.topic.replication.factor=1
transaction.state.log.replication.factor=1
transaction.state.log.min.isr=1
group.initial.rebalance.delay.ms=0
auto.create.topics.enable=false
authorizer.class.name=org.apache.kafka.metadata.authorizer.StandardAuthorizer
super.users=User:ANONYMOUS
allow.everyone.if.no.acl.found=false
EOF

# The image runs as a non-root user. Grant that UID read access to its two mounts.
KAFKA_UID=$(sudo docker run --rm --entrypoint id "$KAFKA_IMAGE" -u)
sudo chown "$KAFKA_UID" broker.p12 broker.properties
sudo chmod 400 broker.p12 broker.properties
printf 'MOCK_PASSWORD=%s\nPP_PASSWORD=%s\n' "$MOCK_PASSWORD" "$PP_PASSWORD" > client-secrets.env

sudo docker volume create pp-rehearsal-kafka-data
sudo docker run --rm --user 0 --entrypoint chown \
  --mount type=volume,src=pp-rehearsal-kafka-data,dst=/var/lib/kafka/data \
  "$KAFKA_IMAGE" "$KAFKA_UID" /var/lib/kafka/data
CLUSTER_ID=$(sudo docker run --rm --entrypoint /opt/kafka/bin/kafka-storage.sh "$KAFKA_IMAGE" random-uuid)
sudo docker run --rm --entrypoint /opt/kafka/bin/kafka-storage.sh \
  --mount "type=bind,src=$PWD/broker.properties,dst=/run/kafka/broker.properties,readonly" \
  --mount type=volume,src=pp-rehearsal-kafka-data,dst=/var/lib/kafka/data \
  "$KAFKA_IMAGE" format -t "$CLUSTER_ID" -c /run/kafka/broker.properties \
  --add-scram "SCRAM-SHA-512=[name=mock-cp,password=$MOCK_PASSWORD]" \
  --add-scram "SCRAM-SHA-512=[name=pp-app,password=$PP_PASSWORD]"

sudo docker run -d --name pp-rehearsal-kafka --restart unless-stopped \
  --publish 9094:9094 --entrypoint /opt/kafka/bin/kafka-server-start.sh \
  --mount "type=bind,src=$PWD/broker.properties,dst=/run/kafka/broker.properties,readonly" \
  --mount "type=bind,src=$PWD/broker.p12,dst=/run/kafka/broker.p12,readonly" \
  --mount type=volume,src=pp-rehearsal-kafka-data,dst=/var/lib/kafka/data \
  "$KAFKA_IMAGE" /run/kafka/broker.properties

sudo docker logs --tail 50 pp-rehearsal-kafka
sudo docker exec pp-rehearsal-kafka /opt/kafka/bin/kafka-topics.sh --bootstrap-server localhost:9092 --list
```

Copy `provision-topics.sh` to the EC2 host using your usual deployment channel, then run it inside the broker. The loopback listener is the broker's local admin route. Treat shell access to the broker container as admin access. Keep `client-secrets.env` outside the repo. Transfer the individual credentials to PP and mock CP via your normal secret store. On renewal, rebuild `broker.p12`, preserve its file owner and password, and restart the rehearsal broker during a test window. [Kafka SCRAM configuration](https://kafka.apache.org/41/security/authentication-using-sasl/) · [Kafka authorization and ACLs](https://kafka.apache.org/41/security/authorization-and-acls/)

```bash
sed 's/\r$//' provision-topics.sh | sudo docker exec -i pp-rehearsal-kafka bash -s
```

## 4. Start PP on the separate app host

From the PP repository root, use the `integration/backend-main` images you want to check. The details below assume the existing service Compose files. Prepare `services/account/.env` using that service's example, plus `services/provider-property/.env` and `services/booking/.env` using the values below and the database variables in each service's example. Start a fresh test database set. [Account guide](../../services/account/README.md) · [Property guide](../../services/provider-property/README.md) · [Booking guide](../../services/booking/README.md)

Use a common Docker network for the three Compose projects. The example binds PP's direct endpoints to loopback. Route external test HTTPS through an authenticated test ingress. On AWS, API Gateway can use a VPC link to an internal Application Load Balancer for HTTP routing. In that layout, register an ingress or app endpoint reachable on the PP host's private address and restrict that target port to the ALB's security group. Kafka clients connect to the broker listener directly. [API Gateway private integrations](https://docs.aws.amazon.com/apigateway/latest/developerguide/http-api-develop-integrations-private.html)

```bash
docker network inspect pp-rehearsal-app >/dev/null 2>&1 || docker network create pp-rehearsal-app
cat > /tmp/pp-rehearsal-account.yaml <<'EOF'
services:
  account-directory: {ports: !reset []}
  account-shard-0: {ports: !reset []}
  account-shard-1: {ports: !reset []}
  account:
    ports: !override ['127.0.0.1:8081:8081']
networks:
  default: {external: true, name: pp-rehearsal-app}
EOF
cat > /tmp/pp-rehearsal-property.yaml <<'EOF'
services:
  property:
    ports: !override ['127.0.0.1:8082:8082']
networks:
  default: {external: true, name: pp-rehearsal-app}
EOF
cat > /tmp/pp-rehearsal-booking.yaml <<'EOF'
services:
  booking-edge:
    ports: !override ['127.0.0.1:8083:8083']
networks:
  default: {external: true, name: pp-rehearsal-app}
EOF
```

Set these values in **both** Property and Booking `.env` files. Use the real `pp-app` credential supplied through your secret store and a new shared internal key. The public CA is normally trusted by the JVM. If the image requires an explicit truststore path, use its Java `cacerts` file or mount an approved truststore and set `KAFKA_SSL_TRUSTSTORE_LOCATION` and `KAFKA_SSL_TRUSTSTORE_PASSWORD` for both services.

```dotenv
KAFKA_BOOTSTRAP_SERVERS=kafka-rehearsal.example.com:9094
KAFKA_SECURITY_PROTOCOL=SASL_SSL
KAFKA_SASL_JAAS_CONFIG='org.apache.kafka.common.security.scram.ScramLoginModule required username="pp-app" password="REPLACE_FROM_SECRET_STORE";'
BOOKING_INTERNAL_KEY=REPLACE_WITH_SAME_TEST_KEY_ON_BOTH
```

Add to Property `.env`:

```dotenv
PROPERTY_ACCOUNT_URL=http://account:8081
BOOKING_URL=http://booking-edge:8083
PROPERTY_JPY_PER_USD=150
PROPERTY_KRW_PER_USD=1400
PROPERTY_KAFKA_EVENTS_ENABLED=false
```

Add to Booking `.env`:

```dotenv
BOOKING_ACCOUNT_URL=http://account:8081
BOOKING_PROPERTY_URL=http://property:8082
BOOKING_KAFKA_ENABLED=true
BOOKING_KAFKA_GROUP=pp-booking
BOOKING_PARTNER_SQUAD=SQUAD-10
BOOKING_DRAFTS_ENABLED=false
```

Validate and start from the repository root with a current Compose plugin:

```bash
for service in account provider-property booking; do
  override=$service
  if [ "$service" = provider-property ]; then override=property; fi
  docker compose -p "pp-rehearsal-$service" --env-file "services/$service/.env" \
    -f "services/$service/compose.yaml" -f "/tmp/pp-rehearsal-$override.yaml" config --quiet || break
  docker compose -p "pp-rehearsal-$service" --env-file "services/$service/.env" \
    -f "services/$service/compose.yaml" -f "/tmp/pp-rehearsal-$override.yaml" up -d --build --wait || break
done
```

Sign in as a dedicated test provider receptionist and use its short-lived access token. Point the mock at the PP Property HTTPS endpoint for `/api/catalogue/JP/...` and `/api/search/ratings`. If the app host is reachable only via SSH, an approved local tunnel to PP's loopback Property port can carry the HTTP calls inside the SSH session. Keep Account and Booking internal service routes private.

## 5. Run the mock CP container on the PC

Open PowerShell in this directory:

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
docker compose build
docker compose run --rm mock-cp smoke
docker compose run --rm mock-cp test
```

Set `KAFKA_BOOTSTRAP_SERVERS` to the public broker hostname and port. Set `KAFKA_USERNAME=mock-cp` and set its separate password. Fill `PP_PROPERTY_URL` and `PP_ACCESS_TOKEN` for `test`. Keep `.env` private. The `smoke` case only needs Kafka settings and verifies TLS, SCRAM, advertised DNS, and an authenticated Kafka round trip. A timeout before assignment usually means DNS, the security group, advertised listener, or topic or group permissions. A certificate error should be fixed at the server or CA trust chain while keeping hostname validation enabled.

The full test creates a branch and double room with JPY 12,000 per night and future Tokyo dates. It checks the catalogue reply and inventory, the USD 160.00 Booking quote, one allocation after exact replay, status, and cancellation with restored stock. It then checks a normal Ratings response, recovery after one lost reply, and four unanswered requests ending in HTTP 503. The test uses synthetic payment evidence and checks PP's Ratings HTTP values.

For a separate UI check, run `docker compose run --rm mock-cp ratings` and wait for `Ready`. Open Ratings in the PP web app. Check the 4.5 overall rating, count of 42, and Service, Friendliness and Room categories. Open the second page of sample comments with **Show more comments**, then stop the responder with Ctrl+C. For an existing rehearsal broker, apply the updated topic and ACL script before running this mode. Keep the responder stopped during `test` so it cannot answer the deliberate timeout cases.

Save the terminal output as evidence for the tested PP revision. Archive the test branch or discard the isolated test databases after the rehearsal. Remove the temporary broker security-group rule when finished. Confirm the real CP network route, topic permissions, and Stripe sandbox settlement separately before the joint test.
