# Deployment

The whole Provider Portal on one computer: web app, gateway, registry, account, property, booking, their databases, Kafka and HTTPS. Splitting it over the squad's machines (DEP-U01 to DEP-U05) comes next (#114).

The Customer Portal isn't part of it. So no bookings arrive apart from the sample ones, and ratings and comments show as unavailable.

## Start

You need Docker with Compose 2.24 or newer, 4 GB of memory for it, and Node.js 24. In this folder:

```sh
node setup.mjs                          # once: writes .env with new passwords
docker compose up -d --build --wait     # the first time takes several minutes
docker compose run --rm seed            # adds the sample data
node seed-bookings.mjs                  # adds the sample bookings
```

On a computer with little memory, build one image at a time first: `docker compose build account`, then `property`, `booking`, `gateway`, `discovery` and `web`.

| Address | What |
| --- | --- |
| <https://localhost:8443> | The web app |
| <http://localhost:8026> | Test mailbox: activation emails arrive here instead of being sent. Their link needs the web app's activation page, which comes with #133. Until then it opens a not-found page |
| <http://localhost:8761> | Registry page. User `roomscanner`, password `EUREKA_PASSWORD` from `.env` |

The browser warns about the certificate, because it comes from our own authority. Continue anyway, or trust that authority once: `docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt .`, then add the file to your browser's or system's trusted authorities.

## Sample accounts

The password of all of them is `SEED_PASSWORD` in `.env`.

| Email | What it shows |
| --- | --- |
| `reception@sakurastay.example` | A hotel with branches in Japan and South Korea, rooms, photos and packages. Account database `shard-0` |
| `hello@haneulhouse.example` | A homestay in Busan. Account database `shard-1` |
| `desk@asakusabunks.example` | A hostel with two branches in Tokyo and one in Fukuoka |
| `stay@northwoods.example` | A resort in Sapporo and Nara |
| `front@hangangstay.example` | A hotel in Seoul, Incheon, Daegu and Jeju |
| `welcome@fujihostel.example` | A new provider with nothing added yet |
| `office@jejuresort.example` | Signed up but not activated, so it can't sign in |

The data is in [`seed/data.mjs`](seed/data.mjs). The script adds it through the gateway, so it follows the same rules as the web app. It takes a minute or two, because it waits when it reaches the gateway's limit on sign-ups. Running it again adds only what is missing.

- **Every main city** of the Customer Portal (six in Japan, five in South Korea) has rooms, with the city codes both teams use. Every property category, room type and amenity is there too.
- **Some rooms are nearly or fully taken** on days in the next three weeks, counted from the day the script runs. Packages are running, ended, about to end and not started yet.
- **Provider IDs are new in every installation.** The script prints them, for data on the Customer Portal's side that has to match, such as reviews.
- **Google accounts** can't be added this way: sign up once with a real one.
- **Subscriptions and ratings** follow with their services.

### Sample bookings

Only the Customer Portal can make a booking. So [`seed-bookings.mjs`](seed-bookings.mjs) sends the Kafka messages the Customer Portal would send, and approves or cancels through the web app's address. The bookings are at the end of [`seed/data.mjs`](seed/data.mjs).

- **Every state is there:** waiting for approval, approved, cancelled by the guest or by the provider, and archived. `reception@sakurastay.example` has all of them.
- **So is every payment state:** held, paid out, refunded, refund on its way and refund failed. No real money or payment service is involved.
- **Running it again** adds what is missing and leaves alone what somebody has approved, cancelled or archived since.
- **Your own approvals and cancellations** keep saying that the payment is pending, because the Customer Portal isn't there to report the result.
- **Don't run it on a Kafka shared with the Customer Portal,** which would receive decisions on orders it doesn't know.

## Check

```sh
node check.mjs              # HTTPS, both shards, session cookie, photos, booking, room search and price quotes over Kafka
node check.mjs --failover   # also stops one web container and booking for a moment
node check.mjs --messages   # also prints the Kafka messages of the room lookups and price quotes
```

Run it after the sample data is in. The sold-out nights in that data end 16 days after it was added; then add it again first. CI runs the same on every change here or in a service ([`deploy.yml`](../.github/workflows/deploy.yml)).

## Everyday commands

| To | Run |
| --- | --- |
| See what runs | `docker compose ps` |
| Read a service's log | `docker compose logs -f account` |
| Restart one service | `docker compose restart property` |
| Update to the latest code | `git pull`, then `docker compose up -d --build --wait` |
| Go back to an earlier version | `git checkout <commit>`, then `docker compose up -d --build --wait` |
| Stop, keep the data | `docker compose down` |
| Stop and **delete all data** | `docker compose down -v` |

Going back doesn't undo changes that a newer version made to the databases.

## Settings

They are in `.env`, with a comment for each in [`.env.example`](.env.example). `.env` is never committed.

- **Another address:** change `PUBLIC_URL`, `SITE_NAME` and `HTTPS_PORT` together. The services refuse requests from any address but `PUBLIC_URL`. For other computers to reach it, also set `BIND_ADDRESS=0.0.0.0`.
- **Google sign-in** needs a real `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Without them only the Google button fails. Account reads Google's settings when it starts, so it needs an internet connection either way.
- **Database passwords** are used when a database is first created. Changing them later in `.env` alone locks the service out.
- **A port is taken:** change `HTTPS_PORT` (and `PUBLIC_URL`), `MAILBOX_PORT` or `REGISTRY_PORT`.

## How it fits together

```
browser ──HTTPS──▶ caddy ──▶ web (two) ──▶ gateway ──▶ account ──▶ directory, shard-0, shard-1
                                              │    └──▶ property ─▶ directory, Japan, South Korea
                                              │    │            └──▶ kafka
                                              │    └──▶ booking-edge ──▶ booking, or its standby ──▶ booking-db, kafka
                                              └──▶ redis (shared with account), discovery
```

- **Only caddy is open to the browser.** The databases have no port on the computer, and only their own service can reach them.
- **Two web containers:** caddy skips one that has stopped.
- **Two booking containers** (PP-BOOK-U01): `booking-edge` sends requests to `booking`, and to `booking-standby` when it doesn't answer. Both use the same database and read Kafka in one group, so the one left takes over the messages of the Customer Portal too.
- **Property and booking** also call each other: property asks before it archives a room, booking takes and releases rooms. Both go by `BOOKING_INTERNAL_KEY`.
- **Services register under their name** (`account`, `property`), not their address, because each is in two Docker networks.
- **Kafka has no login here**, since it can only be reached inside this setup. The shared broker needs one (#99).
- **All clients can look like one address** in Docker Desktop, so they share the gateway's limit of 20 sign-ins a minute.

## Add a service

1. Copy the `property` block in [`compose.yaml`](compose.yaml), with its databases, and give them their own network.
2. Add its topics to `kafka-topics`.
3. Add its passwords to `.env.example` with an empty value. `setup.mjs` fills them in for a new `.env`; add them by hand to an existing one, each with a new random value.
4. Add its route to the [gateway](../services/gateway/README.md#routes) and its sample data to `seed/`.
