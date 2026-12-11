# Backend context map

Use this as a menu, not a checklist. Start with the resource closest to the task, then follow links only when you need more detail. These docs are design references; check the shared contract and current requirements before relying on an integration detail.

## Pick what to read

| If the task is about... | Start here |
| --- | --- |
| A shared endpoint, payload, Kafka topic, or cross-squad change | [API contract repo](https://github.com/ISYS3462-Squad10HN/api-contract), the source of truth for agreed interfaces. |
| Provider account registration, login, profile, or common backend requirements | [Ultimo requirements](../.github/ProviderPortal_Ultimo_Requirements.md). Use the matching requirement ID and section, not the whole document. |
| Service boundaries, deployment shape, or system integrations | [Backend container diagram](../doc/Milestone%201/architecture/container_diagram/backend-container.drawio.svg). Open/render the SVG to inspect the diagram. |
| Booking service responsibilities or internal components | [Booking component diagram](../doc/Milestone%201/architecture/component_diagram/backend-booking-component.png). Preview the PNG. |
| Catalogue/search responsibilities, dependencies, or publication | [Room Search and Catalogue component notes](../doc/Milestone%201/architecture/component_diagram/backend-room-search-catalogue-component). Read the relevant section; render its embedded Mermaid diagram when the interactions matter. The standalone [Mermaid source](../doc/Milestone%201/architecture/component_diagram/room-search-catalogue-component.mmd) is useful for diagram edits or rendering. |
| Entities, relationships, IDs, or data ownership | [Provider Portal ERD notes](../doc/Milestone%201/architecture/ERD/provider-portal-erd.md). Preview the [ERD Mermaid source](../doc/Milestone%201/architecture/ERD/provider-portal-erd.mmd) when relationships are easier to inspect visually. |
| Account identity, catalogue rules, or booking/payment rules | Read only the matching [account model](../doc/Milestone%201/data_model/user_account_dm.md), [business rules](../doc/Milestone%201/data_model/business_rule_dm.md), or [payment model](../doc/Milestone%201/data_model/payment_dm.md). The [data-model README](../doc/Milestone%201/data_model/README.md) gives cross-subsystem integration context. |
| Shared PMS or Milestone 2 data model | [RoomScanner PMS data model](../doc/Milestone_2/RoomScanner-PMS-Data-Model.md). |
| Milestone acceptance or project decisions | Consult the relevant [definition of done](../doc/Milestone%201/DoD_milestone1-grp20.pdf) or [project charter](../doc/Milestone%201/charter/Project%20Charter_group20.pdf); these are not needed for routine implementation work. |

## Service code locations

- [`account/`](./account/), [`booking/`](./booking/), and [`provider-property/`](./provider-property/) are service-specific source roots. Check their `src/main/java` and `src/main/resources` before implementation; current directories may still be placeholders.
- [`template/`](./template/) contains a Spring Boot example with build, runtime, and test files. Use it as a reference only; [services README](./README.md) says not to copy its demo files into new services.

## When to visualize

Open a diagram when changing service boundaries, request/reply paths, ownership, or data relationships. For a local logic change, inspect the relevant requirement, model, and service code instead of rendering every diagram. The component notes mark some integrations as proposed or pending; do not treat them as agreed contracts without checking the API contract.
