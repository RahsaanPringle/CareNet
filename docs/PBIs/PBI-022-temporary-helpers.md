# PBI-022 - Limit temporary helper access

As a coordinator, I want to share assigned work for a fixed period.

**Suggested branch** `feature/pbi-022-temporary-helpers`

**Requires** None

## Acceptance criteria

- [ ] Set an end time and show it to the coordinator and helper.
- [ ] Enforce assigned-only tasks and visits in server responses and writes, including direct requests for unrelated records.
- [ ] Expire active sessions at the deadline and allow early revocation. Verify access is denied after either event.

## Verification

Record the checks performed and their results here.
