# Provider Portal Milestone 2 delivery evidence

Baseline checked on 27 Dec 2026 ICT at [`69faac0`](https://github.com/ISYS3462-Squad10HN/provider/commit/69faac01b2dbc5201a7651a8b9d059b726e48b54). The [Web frontend](https://github.com/ISYS3462-Squad10HN/provider/actions/runs/52053308635) and [Maven](https://github.com/ISYS3462-Squad10HN/provider/actions/runs/52053308626) workflows passed on that revision. Use this record to reconcile diagrams and contribution links under [#112](https://github.com/ISYS3462-Squad10HN/provider/issues/112) and to prepare the package check under [#115](https://github.com/ISYS3462-Squad10HN/provider/issues/115).

## Architecture changes to reconcile

| Area | Implementation at the baseline | Follow-up for the diagrams |
| --- | --- | --- |
| Frontend entry point | The web container serves the portal with nginx and forwards API traffic to the gateway. Account and Catalogue register with the service registry. [Web container #191](https://github.com/ISYS3462-Squad10HN/provider/pull/191), [Gateway and registry #194](https://github.com/ISYS3462-Squad10HN/provider/pull/194) | Show nginx, the gateway and the registry as separate containers. Draw the registry links from Account and Catalogue. Check the host assignment against the deployment record for [#114](https://github.com/ISYS3462-Squad10HN/provider/issues/114). |
| Account and Catalogue data | Account uses a directory and country-based shards. Catalogue stores provider-owned branches, rooms, inventory, photos and Premium policies. Room archival retains the room identity used by references. [Design decisions](design-decisions.md), [Account and Catalogue #172](https://github.com/ISYS3462-Squad10HN/provider/pull/172), [Inventory #183](https://github.com/ISYS3462-Squad10HN/provider/pull/183) | Match the ERD to the Account and Catalogue migrations. Recheck the room image receipt relationship if [#176](https://github.com/ISYS3462-Squad10HN/provider/pull/176) is merged before the release tag. |
| Booking | The portal has Booking UI, recovery behavior and browser contract tests exercised with fixtures. [Booking UI #125](https://github.com/ISYS3462-Squad10HN/provider/pull/125), [Booking QA #149](https://github.com/ISYS3462-Squad10HN/provider/pull/149) | Show the Booking service and Customer outcome routes as planned while [#109](https://github.com/ISYS3462-Squad10HN/provider/issues/109) is open. Attach live behavior after [#107](https://github.com/ISYS3462-Squad10HN/provider/issues/107). |
| Ratings and partner integration | The ratings fixture is tracked in [#177](https://github.com/ISYS3462-Squad10HN/provider/pull/177). Live aggregate requests and replies depend on [Provider #35](https://github.com/ISYS3462-Squad10HN/provider/issues/35) and [Customer #107](https://github.com/ISYS3462-Squad10HN/customer/issues/107). | Draw and verify the partner connection at the release revision after the team captures a correlated request and reply. |

## Contribution records

| Member | Linked project evidence |
| --- | --- |
| Gia Bao | Owns [Customer search contract #103](https://github.com/ISYS3462-Squad10HN/provider/issues/103), [atomic stay reservations #106](https://github.com/ISYS3462-Squad10HN/provider/issues/106) and [ratings transport #35](https://github.com/ISYS3462-Squad10HN/provider/issues/35). Add the accepted implementation and peer response once recorded. |
| Cong Minh | Implemented [Catalogue browser integration #182](https://github.com/ISYS3462-Squad10HN/provider/pull/182) and [gateway and registry #194](https://github.com/ISYS3462-Squad10HN/provider/pull/194). The PRs contain Thao's independent checks. Cong Minh approved the [Booking contract tests #149](https://github.com/ISYS3462-Squad10HN/provider/pull/149). |
| Minh Quang | Implemented [Account and Catalogue #172](https://github.com/ISYS3462-Squad10HN/provider/pull/172). The PR contains the change requests and approval applied to its final head. Capture the deployment record under [#114](https://github.com/ISYS3462-Squad10HN/provider/issues/114). |
| Thao Le | Implemented [Booking UI recovery #125](https://github.com/ISYS3462-Squad10HN/provider/pull/125) and [Booking contract tests #149](https://github.com/ISYS3462-Squad10HN/provider/pull/149), with approval from Cong Minh. Recorded independent checks on [Catalogue #182](https://github.com/ISYS3462-Squad10HN/provider/pull/182) and [gateway #194](https://github.com/ISYS3462-Squad10HN/provider/pull/194). |

Keep the members' own contribution declarations with the release record. Add the dated stand-up minutes and confirmed Sprint 4 closeout record when those records are available. The [Sprint 5 planning PR](https://github.com/ISYS3462-Squad10HN/provider/pull/198) records the planning meeting and backlog.

## Staging checks to capture

- **Room photos.** Use one seeded Provider room visible in both portals. Upload and reorder two images, change a caption, remove one, then reload. Confirm the caption in Provider Portal and the surviving HTTPS image and its position on the Customer list and detail pages. Record both revisions and the room ID. [Provider #131](https://github.com/ISYS3462-Squad10HN/provider/issues/131), [Customer #89](https://github.com/ISYS3462-Squad10HN/customer/issues/89)
- **Booking.** After the Booking routes and the seeded topology are available, use a test reservation to check approval, cancellation, archival and conflict recovery with the appropriate owner. Keep the request trace and the desktop and mobile results. [#109](https://github.com/ISYS3462-Squad10HN/provider/issues/109), [#114](https://github.com/ISYS3462-Squad10HN/provider/issues/114), [#107](https://github.com/ISYS3462-Squad10HN/provider/issues/107)
- **Ratings.** Capture a real request and the matching Customer reply. Check that the receptionist sees results for the requested provider, can distinguish no ratings from a failure, and can retry. [Provider #35](https://github.com/ISYS3462-Squad10HN/provider/issues/35), [Provider #36](https://github.com/ISYS3462-Squad10HN/provider/issues/36), [Customer #107](https://github.com/ISYS3462-Squad10HN/customer/issues/107)

## Submission package check

- [ ] Record the candidate tag, ZIP filename and SHA-256 checksum for the exact archive being checked.
- [ ] Verify that the archive extracts in a clean directory and contains the code, startup instructions, diagrams, contract links, deployment and demo evidence, and contribution records.
- [ ] Run both teams' seeded builds and capture the rehearsal result. Record any partner evidence that is still pending. [Provider #113](https://github.com/ISYS3462-Squad10HN/provider/issues/113), [Customer #87](https://github.com/ISYS3462-Squad10HN/customer/issues/87)
- [ ] Have the independent checker verify the same archive and links before 13 Jan 2027 at 18:00 ICT. Add the receipt link after submission. [#115](https://github.com/ISYS3462-Squad10HN/provider/issues/115)
