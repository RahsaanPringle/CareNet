# PBI-003 - Make demo runs repeatable

As a presenter, I want to start from predictable fictional data without changing household records.

**Suggested branch** `test/pbi-003-demo-fixtures`

**Requires** PBI-001

## Acceptance criteria

- [ ] Start a dedicated development server with isolated JSON storage and browser contexts. Refuse a live CYD target for writes.
- [ ] Seed relative dates, mapped profiles and appointments, tasks and conversations. Use fictional credentials only.
- [ ] Run twice and confirm identical starting records, no duplicates and unchanged developer data. Document how to edit a fixture.

## Verification

Record the checks performed and their results here.
