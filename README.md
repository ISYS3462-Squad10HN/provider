# RoomScanner — Provider Portal (PP)

[![Project Board](https://img.shields.io/badge/Task_Board-Project_Board-181717?logo=github&style=flat)](https://github.com/orgs/ISYS3462-Squad10HN/projects/1)
[![API Contract](https://img.shields.io/badge/Squad_Contract-api--contract-181717?logo=github&style=flat)](https://github.com/ISYS3462-Squad10HN/api-contract)
[![Milestone 1](https://img.shields.io/badge/Milestone_1-2026--12--04-critical?style=flat)](https://github.com/ISYS3462-Squad10HN/provider/tree/main/doc/Milestone%201)
[![Milestone 2](https://img.shields.io/badge/Milestone_2-2027--01--13-informational?style=flat)](https://github.com/ISYS3462-Squad10HN/provider/tree/main)

Provider Portal subsystem of the **RoomScanner** accommodation booking platform (Squad 10). The GitHub organization is `ISYS3462-Squad10HN`.
Course: EEET2582/ISYS3461 — System Architecture and Design.

- **Partner subsystem:** [`ISYS3462-Squad10HN/customer`](https://github.com/ISYS3462-Squad10HN/customer) (Customer Portal team)
- **Shared API contract:** [`ISYS3462-Squad10HN/api-contract`](https://github.com/ISYS3462-Squad10HN/api-contract) — separate squad repo.
- **Backend architecture target:** Ultimo microservices (BE-U01…U09) with Kafka, database per service, account and review sharding, Redis, API Gateway, service discovery, rate limiting.
- **Frontend architecture target:** Ultimo — headless components on React.
- **Integration target:** Kafka request/reply and retry for applicable Ultimo exchanges. Each team is assessed separately and selects its own stack and effort level. The squad also aims for the advanced requirement: one PMS shared with Squad 9.

Squad 10 selected **Japan and South Korea** for Milestone 2. The payment design targets the escrow bonus. The team also plans to attempt two-month favourite notification timing and full-text search.

## PMS compatibility handoff

Branch `pms-compatibility` starts from `main` at `d41c198`. Provider Property sends `pms.listing.publish.request` and `pms.listing.withdraw.request` on the squad broker, keyed by `roomId`. It records the corresponding `.response` payload or error, including the PMS listing ID, version, and state. The approved PP supply review defines these wire names and the version 1 PP-to-PMS envelope. Booking, payments, and refunds are outside this handoff.

### Enable and use it

- Set `PMS_ENABLED=true` and configure the property service's existing Kafka connection for the squad broker. Set `PMS_SQUAD_CODE` to the local squad code (default `10`). Set `PMS_PEER_SQUAD_CODE` when the peer identity is confirmed. Provision the four listing topics and both agreed rating topics with three partitions in the test topology, and confirm topic names, partitions, routing, and ACLs on the shared broker.
- The branch lacks a live subscription entitlement source. Supply expiry timestamps from a trusted operator using `SPRING_APPLICATION_JSON`. Example `{"property":{"pms":{"entitlements":{"provider-id":"2027-12-31T15:00:00Z"}}}}`. The example is midnight on January 1 in Tokyo, so PMS receives `2027-12-31` as the last valid date. Use the branch's local midnight and authorized expiry. Missing or expired entries block new publications and ratings. Withdrawal works after expiry.
- Configure `PMS_RATING_REQUEST_TOPIC` and `PMS_RATING_RESPONSE_TOPIC` with the agreed Team 19 names. The gateway must route `/api/catalogue/pms/**` to Provider Property while forwarding the provider bearer token. The Ratings screen fetches the signed-in provider's summaries per visit and distinguishes no reviews, missing sources, and unavailable ratings.
- Configure the account and property public media origins as permanent HTTPS URLs reachable by PMS. Set the room to share on partner sites, upload one to ten images, and place the cover first. Listing prices use USD minor units, following the repo PMS data model.

Use an authenticated provider request under `/api/catalogue/pms/{country}/rooms/{roomId}/requests/{requestId}`. Use a new UUID per intended operation. Reuse the same UUID and body to retry the HTTP request safely.

| Method and suffix | Body or result |
| --- | --- |
| `POST /publish` | Provider `description` and optional public `website` and `phone`. The rest of the snapshot comes from the catalogue and provider profile. |
| `POST /withdraw` | `reason`. Use this for a direct PMS withdrawal. Archiving a room or branch, or turning off partner sharing, queues withdrawal during reconciliation. |
| `GET` with no suffix | Request receipt. HTTP 202 means pending. HTTP 200 returns a PMS acknowledgement, a superseded receipt, or a local eligibility error. Check the response envelope for a broker rejection. |

### Docker verification

Run from `services/provider-property` with Java 25, Maven, and Docker Compose. The fixtures use loopback ports 5439 and 19092.

```powershell
docker compose -p pms-compatibility-test -f compose.test.yaml --profile pms up -d --wait
$env:PROPERTY_TEST_JDBC_URL='jdbc:postgresql://127.0.0.1:5439/property_test'
$env:PROPERTY_TEST_DB_USER='property'
$env:PROPERTY_TEST_DB_PASSWORD='property'
$env:PMS_TEST_KAFKA='127.0.0.1:19092'
mvn -o -B -l target/pms-maven.log test
docker compose -p pms-compatibility-test -f compose.test.yaml --profile pms down
```

The Maven run passed 11 tests, including the HTTP, PostgreSQL, and Kafka round trip with a local PMS peer fixture. It verified publication, explicit and archive-driven withdrawal, duplicate commands, expiry-date formatting, invalid and late acknowledgements, rating retries and timeout, and the existing CP room query.

From `app/web`, `npm run typecheck`, `npm run lint`, and `npm run build` passed. The Vitest suite passed 158 tests under Node 24.

After the first passing integration run, Astra 6.2 Light independently reviewed the changes. The findings led to stricter acknowledgement validation, branch-local subscription dates, permanent catalogue image URLs, automatic withdrawals, and isolation of per-room dispatch failures. The final Docker-backed run passed after those fixes, and the isolated test containers were removed.

Shared-broker interoperability is pending. Confirm the exact Team 19 topic and peer identity values, final reply schemas, shared-broker ACLs, and media reachability before activation. Replace operator-supplied entitlement dates with a live authorized source when one is available.

## Milestones

| Milestone | Due 18:00 | Scope |
|---|---|---|
| API contract, Milestone 1 (squad repo) | **2026-11-20** | endpoint, protocol, JSON request/response structures + field types, **example JSON objects for every endpoint** |
| Milestone 1 — design | **2026-12-04** | design report, complete data model, C4 diagram set (ARCH-D01…D06), Project Charter, task records, stand-up minutes, contribution declaration |
| API contract, Milestone 2 (squad repo) | **2027-01-01** | the same for every API the team supplies: REST for the web app, Kafka for the partner and the PMS (TW-S06, TW-U04) |
| Milestone 2 — implementation | **2027-01-13** | deployed subsystem, demo, API contract, deployment evidence, contribution evidence, final ZIP **on GitHub** |

Deployment stage is exempt for Milestone 1 (Common Requirements §4.1).

<a name="team-members"></a>

## Team members — name ↔ GitHub username mapping (TW-E01)

> GitHub contribution evidence is collected from these usernames at submission (repos go public ≤ 24h before the deadline, TW-E02). If your username does not contain both your first and last name, your full name **must** be stated here.

| Full name | GitHub username | Primary role |
|---|---|---|
| Luong Gia Bao | [`giabaoo420`](https://github.com/giabaoo420) | Product Owner and Back-end Developer |
| Nguyen Khuong Cong Minh | [`minhngu82`](https://github.com/minhngu82) | Tester and UI Developer |
| Nguyen Phu Minh Quang | [`Quang6574`](https://github.com/Quang6574) | Sprint Master and Back-end Developer |
| Le Quang Thao | [`Handsomeboy88888`](https://github.com/Handsomeboy88888) | Reviewer and UI Developer |


## Workflow

Project Board stages: `Product Backlog → Sprint Backlog → In progress → Review → Staging → Deployment → Done`, plus `Documentation` as a records column.

- From Sprint Backlog onward, every task carries an **assignee, deadline, effort estimate and a Definition-of-Done checklist** (TW-S03, TW-U01). Invalid Done tasks must stay < 10% (TW-U02).
- Review tasks get a **reviewer assigned alongside the owner**; feedback resolution is documented (TW-M02).
- **≥ 2 stand-ups per week**; each member's did / do / blocks; minutes on the board **within 24 h** (TW-S04).
- A merged change moves to **Staging**. It moves to **Done** only when its whole checklist is ticked, deployment included (TW-U01).
- Use GitHub continuously for all deliverable versions — up to 10 pts penalty otherwise (P1).

## Repository layout

One repository holds the web app, the backend services and the deployment files. Each service is built and deployed on its own.

```
provider/
├── .github/workflows/     ← checks that run on every push and pull request
├── app/web/               ← web app for receptionists (React, TypeScript, Vite)
├── services/              ← backend services (Spring Boot), one folder each; added when the first service is merged
└── doc/
    ├── Milestone 1/       ← submitted design: diagrams, data model, charter
    └── Milestone 2/       ← data model of the PMS shared with Squad 9
```

Each app or service has its own README with setup, settings and design notes. Start with the [web app README](app/web/README.md).

## Run it locally

The web app runs without the backend: a sample backend in the browser answers every call. You need Node.js 24.

```bash
cd app/web
npm ci
npm run dev:mock      # http://localhost:5173
```

Sign in with `reception@sakurastay.jp` / `sakura-demo` (sample data only).

To use a real gateway instead, copy `.env.example` to `.env`, set `VITE_GATEWAY_URL` and run `npm run dev`.

The checks to run before a pull request are in the [web app README](app/web/README.md#run-and-check).

The service list, ports and deployment steps will be added here as the services are merged.

## Milestone 1 design documents

One frontend and one backend container diagram, two frontend and two backend component diagrams (ARCH-D01…D06), the complete data model, and the justification of six quality attributes in the report (M1-P03).

```
doc/Milestone 1/
├── architecture/
│   ├── container_diagram/             ← ARCH-D01
│   │   ├── backend-container.drawio.svg
│   │   └── frontend-container.drawio.svg
│   ├── component_diagram/             ← ARCH-D02, D03
│   │   ├── backend-booking-component.png
│   │   ├── backend-room-search-catalogue-component.md   ← diagram with its description
│   │   ├── room-search-catalogue-component.mmd          ← source of the same diagram
│   │   ├── frontend-bookings-component.drawio.svg
│   │   └── frontend-pagedtable-component.drawio.svg
│   └── ERD/                           ← Provider Portal ERD
├── charter/                           ← Project Charter (M1-P04)
├── data_model/                        ← data model notes per domain
├── DoD_milestone1-grp20.pdf           ← Definition of Done
└── Group20_Milestone1.zip             ← submitted package
```

Diagram files are named `<frontend|backend>-<subject>-<container|component>`. Stand-up minutes are issues in the **Documentation** column of the [Project Board](https://github.com/orgs/ISYS3462-Squad10HN/projects/1).
