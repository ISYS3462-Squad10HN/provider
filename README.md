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
├── services/              ← backend services (Spring Boot), one folder each
├── deploy/                ← starts everything together with Docker Compose, with sample data
└── doc/
    ├── Milestone 1/       ← submitted design: diagrams, data model, charter
    └── Milestone 2/       ← design decisions, data model of the PMS shared with Squad 9
```

Each app or service has its own README with setup, settings and design notes. Start with the [web app README](app/web/README.md).

The rules the SRS leaves to us (shard key, account lockout, Premium discount, rate limits) are in [Design decisions](doc/Milestone%202/design-decisions.md).

## Run it locally

The web app runs without the backend: a sample backend in the browser answers every call. You need Node.js 24.

```bash
cd app/web
npm ci
npm run dev:mock      # http://localhost:5173
```

Sign in with `reception@sakurastay.jp` / `sakura-demo` (sample data only).

To use a real gateway instead, copy `.env.example` to `.env`, set `VITE_GATEWAY_URL` and run `npm run dev`.

To run everything together (web app, gateway, services and databases behind HTTPS), see [Deployment](deploy/README.md).

The checks to run before a pull request are in the [web app README](app/web/README.md#run-and-check).

### Backend services

| Service | Port | What it does | Its own databases, port on the host |
|---|---|---|---|
| [`account`](services/account/README.md) | 8081 | Registration, sign-in, sessions, provider profile | PostgreSQL: directory 5433, `shard-0` 5434, `shard-1` 5435. Redis 6379 |
| [`provider-property`](services/provider-property/README.md) | 8082 | Branches, rooms, photos, discount packages, room search for the Customer Portal | PostgreSQL: directory, Japan, South Korea (inside Docker only) |
| [`booking`](services/booking/README.md) | 8083 | Quotes and bookings of the Customer Portal, booking list, approval and cancellation | PostgreSQL (inside Docker only) |

Each README lists the settings and the commands to start the service with Docker Compose. `provider-property` also needs a Kafka broker, and asks `booking` before it archives a room.

The [`gateway`](services/gateway/README.md) (port 8080) and the [`discovery`](services/discovery/README.md) registry (port 8761) connect them.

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
