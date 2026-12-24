# Provider Portal Ultimo — Kafka Listing Integration

## Summary

Focus on Kafka. Reuse existing catalogue data. Ignore frontend.

## Implementation

- Check existing catalogue persistence before adding anything.
- Add only missing persistence needed to serve owned listings.
- Consume agreed CP search and room-detail Kafka requests.
- Return correlated replies on existing contract topics.
- Route queries to relevant country shards.
- Preserve provider, branch and room UUIDs.
- Apply `EXACT` same-room filters before pagination.
- Preserve legacy OR when `matchMode` is omitted.
- Return typed errors for invalid cursors, locations and unavailable sources.
- Preserve correlation on retries. Never expose private account data.
- Keep PMS routing separate.
- Use DTOs where applicable
- Include dockerfile and compose file

## Tests

- Correct request/reply correlation.
- Split-room filters exclude false matches.
- Page size one returns correct eligible results.
- Invalid cursor and city produce distinct errors.
- Duplicate requests return compatible results.
- Search → details → quote preserves owner IDs.
- Unrelated shards remain untouched.


## Assumptions

Frontend excluded. No new CRUD endpoints unless existing persistence cannot support the required Kafka behavior.

No GitHub writes without your confirmation.
