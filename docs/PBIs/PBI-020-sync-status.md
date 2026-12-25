# PBI-020 - Protect drafts during connection loss

As a caregiver, I want to tell whether a change has reached the household.

**Suggested branch** `feature/pbi-020-sync-status`

**Requires** None

## Acceptance criteria

- [ ] Show the last successful sync and distinguish pending, saved and failed writes.
- [ ] Disconnect during editing and retain the unsent draft with a pending label.
- [ ] Reconnect and check for an existing or conflicting change before retrying. Verify no duplicate records.

## Verification

Record the checks performed and their results here.
