# RoomScanner — Provider Portal (PP)

[![Project Board](https://img.shields.io/badge/Task_Board-CP_Board-181717?logo=github&style=flat)]([https://github.com/orgs/ISYS3462-Group10HN/projects/4](https://github.com/orgs/ISYS3462-Group10HN/projects/1))
[![API Contract](https://img.shields.io/badge/Squad_Contract-api--contract-181717?logo=github&style=flat)](https://github.com/ISYS3462-Group10HN/api-contract)
[![Milestone 1](https://img.shields.io/badge/Milestone_1-2026--12--04-critical?style=flat)]([https://github.com/ISYS3462-Group10HN/customer/milestone/1](https://github.com/ISYS3462-Group10HN/provider/tree/main/doc/Milestone%201))
[![Milestone 2](https://img.shields.io/badge/Milestone_2-2027--01--13-informational?style=flat)]([https://github.com/ISYS3462-Group10HN/customer/milestone/2](https://github.com/ISYS3462-Group10HN/provider/tree/main))

Provider Portal subsystem of the **RoomScanner** accommodation booking platform (Squad 10). The GitHub organization is `ISYS3462-Group10HN`.
Course: EEET2582/ISYS3461 — System Architecture and Design.

- **Partner subsystem:** [`ISYS3462-Group10HN/provider`](https://github.com/ISYS3462-Group10HN/customer) (Customer Portal team)
- **Shared API contract:** [`ISYS3462-Group10HN/api-contract`](https://github.com/ISYS3462-Group10HN/api-contract) — separate squad repo.
- **Backend architecture target:** Ultimo microservices (BE-U01…U09) with Kafka, database per service, account and review sharding, Redis, API Gateway, service discovery, rate limiting.
- **Frontend architecture target:** Ultimo — headless components on React.
- **Integration target:** Kafka request/reply and retry for applicable Ultimo exchanges. For cross-squad scope, see the [Shared PMS Provider design](doc/Milestone%201/architecture/shared-pms-integration.md). The proposal with Squad 9 is under review, and ownership of the shared Listing Publication module is open.

Squad 10 selected **Japan and South Korea** for Milestone 2. The payment design targets the escrow bonus. The team also plans to attempt two-month favourite notification timing and full-text search.

## Milestones

| Milestone | Due 18:00 | Scope |
|---|---|---|
| API contract (squad repo) | **2026-11-20** | endpoint, protocol, JSON request/response structures + field types, **example JSON objects for every endpoint** |
| Milestone 1 — design | **2026-12-04** | design report, complete data model, C4 diagram set (ARCH-D01…D06), Project Charter, task records, stand-up minutes, contribution declaration |
| Milestone 2 — implementation | **2027-01-13** | deployed subsystem, demo, API contract, deployment evidence, contribution evidence, final ZIP **on GitHub** |

Deployment stage is exempt for Milestone 1 (Common Requirements §4.1).

<a name="team-members"></a>

## Team members — name ↔ GitHub username mapping (TW-E01)

> GitHub contribution evidence is collected from these usernames at submission (repos go public ≤ 24h before the deadline, TW-E02). If your username does not contain both your first and last name, your full name **must** be stated here.

| Full name | GitHub username | Primary role |
|---|---|---|
| Luong Gia Bao | [`giaobaoo042`](https://github.com/giaobaoo042) | Product Owner and Back-end Developer |
| Nguyen Khong Cong Minh | [`minhngu82`](https://github.com/minhngu82) | Tester and UI Developer |
| Nguyen Phu Minh Quang | [`Quang6574`](https://github.com/Quang6574) | Sprint Master and Back-end Developer |
| Le Quang Thao | [`Handsomeboy88888`](https://github.com/Handsomeboy88888) | Reviewer and UI Developer |


## Workflow

Project Board stages: `Product Backlog → Sprint Backlog → In-Progress → Review → Staging → Deployment → Done`, plus `Documentation` as a records column.

- From Sprint Backlog onward, every task carries an **assignee, deadline, and a Definition-of-Done checklist**. Invalid Done tasks must stay < 10%.
- Review tasks get a **reviewer assigned alongside the owner**; feedback resolution is documented.
- **≥ 1 stand-ups per week**; each member's did / do / blocks; minutes on the board **within 48 h**.
- Use GitHub continuously for all deliverable versions — up to 10 pts penalty otherwise.

## Repository strategy

In Milestone 2, the team will use a monorepo for independently deployable services, the web application and deployment infrastructure. 

## Planned Milestone 2 repository layout

The Milestone 1 design and evidence live under `docs/`. Milestone 2 shall introduces the application and infrastructure layout below.

```
customer/
├── README.md                          ← subsystem overview, milestones, name mapping
├── CONTRIBUTING.md                    ← branch, commit, PR, task-lifecycle conventions
├── docs/
│   ├── charter/                       ← Project Charter (due with M1, TW-E04/P4)
│   ├── design/                        ← design report, data model, C4 diagrams (M1)
│   ├── decisions/                     ← architecture decision records (ADR)
│   └── standups/                      ← stand-up minute records (TW-S04)
├── architecture/                      ← C4-to-code map: which folder implements each container
├── apps/web/                          ← React SPA (FE-L01…L05, FE-U01/U02)
├── services/                          ← business services (BE-U01…U03), one per ADR-002 boundary
│   ├── identity-service/              ← Identity and Profile: accounts, SSO, sessions, sharding
│   ├── discovery-service/             ← Discovery: search through PP and PMS
│   ├── commerce-service/              ← Commerce: checkout, payments, Premium
│   ├── event-service/                 ← Regional Engagement: events, favourites, notifications
│   └── review-service/                ← Reviews: reviews, archive, statistics
├── infra/                             ← gateway, Eureka, Compose, data stores (DEP-U01…U06)
│   ├── api-gateway/                   ← controlled entry point (BE-U04…U08)
│   └── service-registry/              ← Eureka with credentials (BE-U06/U07)
├── scripts/                           ← CI routing and release
├── performance/                       ← k6 profiles
└── verification/                      ← evidence rules
```

## Design deliverables for M1 (see docs/design/)

One backend container diagram, one frontend container diagram, **two backend component diagrams**, **two frontend component diagrams** (ARCH-D01…D06) + complete data model + six-quality-attribute justification (maintainability, extensibility, resilience, scalability, security, performance — 2 advantages and 2 limitations each, M1-P03).
