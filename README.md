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
- **Integration target:** Kafka request/reply and retry for applicable Ultimo exchanges. Each team is assessed separately and selects its own stack and effort level. Moreover, Squad is aiming for advanced requirement of shared PMS intergration between 2 Squad.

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
| Luong Gia Bao | [`giabaoo420`](https://github.com/giabaoo420) | Product Owner and Back-end Developer |
| Nguyen Khuong Cong Minh | [`minhngu82`](https://github.com/minhngu82) | Tester and UI Developer |
| Nguyen Phu Minh Quang | [`Quang6574`](https://github.com/Quang6574) | Sprint Master and Back-end Developer |
| Le Quang Thao | [`Handsomeboy88888`](https://github.com/Handsomeboy88888) | Reviewer and UI Developer |


## Workflow

Project Board stages: `Product Backlog → Sprint Backlog → In-Progress → Review → Staging → Deployment → Done`, plus `Documentation` as a records column.

- From Sprint Backlog onward, every task carries an **assignee, deadline, effort estimate and a Definition-of-Done checklist** (TW-S03, TW-U01). Invalid Done tasks must stay < 10% (TW-U02).
- Review tasks get a **reviewer assigned alongside the owner**; feedback resolution is documented (TW-M03).
- **≥ 2 stand-ups per week**; each member's did / do / blocks; minutes on the board **within 24 h** (TW-S03).
- Use GitHub continuously for all deliverable versions — up to 10 pts penalty otherwise (P1).

## Repository strategy

In Milestone 2, the team will use a monorepo for independently deployable services, the web application and deployment infrastructure. 

## Milestone 1 repository layout

```
doc/Milestone 1/
├── architecture/
│   ├── container_diagram/             ← one frontend and one backend container diagram (ARCH-D01)
│   │   ├── backend-container.drawio.svg
│   │   └── frontend-container.drawio.svg
│   ├── component_diagram/             ← two frontend and two backend component diagrams (ARCH-D02, D03)
│   │   ├── backend-booking-component.png
│   │   ├── frontend-bookings-component.drawio.svg
│   │   ├── frontend-pagedtable-component.drawio.svg
│   │   └── (backend Room Search and Catalogue component: PR #54)
│   └── ERD/                           ← Provider Portal ERD (complete data model)
├── charter/                           ← Project Charter (M1-P04, P4)
└── data_model/                        ← data model notes per domain
```

Diagram files are named `<frontend|backend>-<subject>-<container|component>`; folders use `snake_case`. Stand-up minutes are recorded as issues in the **Documentation** column of the [Project Board](https://github.com/orgs/ISYS3462-Squad10HN/projects/1).

## Design deliverables for M1

One backend container diagram, one frontend container diagram, **two backend component diagrams**, **two frontend component diagrams** (ARCH-D01…D06) + complete data model + six-quality-attribute justification (maintainability, extensibility, resilience, scalability, security, performance — 2 advantages and 2 limitations each, M1-P03).
