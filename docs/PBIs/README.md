# CareNet product backlog

Start with **PBI-001**. The first nine items form a hands-on Playwright course that ends with a recorded walkthrough. The remaining items come from [CareNet ideas](../../sd/carenet/www/ideas.html). Numbers identify items and stay fixed when priorities change.

## Workflow

1. Pick an open Markdown file in this folder. Check its prerequisites in `Complete/`.
2. Create its suggested branch from the latest main containing the backlog. Use an existing branch if already created.
3. Check off acceptance criteria as you verify them. Record test commands, results and any manual checks under Verification.
4. From the repository root, move the file with `git mv docs/PBIs/PBI-001-playwright-setup.md docs/PBIs/Complete/` (substitute your filename). Include the move in the implementation commit.

The file location tracks completion. Search by ID in this folder or [Complete](Complete/) to find an item.

## Playwright lessons and demos

| ID | Outcome | Requires |
| --- | --- | --- |
| PBI-001 | Set up Playwright and run a first test | None |
| PBI-002 | Record and debug a sign-in flow | PBI-001 |
| PBI-003 | Make demo runs repeatable | PBI-001 |
| PBI-004 | Test CareNet workflows by feature | PBI-002, PBI-003 |
| PBI-005 | Demonstrate two users working together | PBI-003, PBI-004 |
| PBI-006 | Build adjustable presentation controls | PBI-002, PBI-003 |
| PBI-007 | Script the full CareNet walkthrough | PBI-005, PBI-006 |
| PBI-008 | Create mobile and role-specific walkthroughs | PBI-007 |
| PBI-009 | Record silent video for later narration | PBI-007, PBI-008 |

## Household features

| ID | Outcome | Requires |
| --- | --- | --- |
| PBI-010 | Show confirmed shifts and handoff notes | None |
| PBI-011 | Repeat tasks and appointments | None |
| PBI-012 | Claim meals and supplies | None |
| PBI-013 | Coordinate visits and quiet time | None |
| PBI-014 | Plan rides and appointment preparation | None |
| PBI-015 | Pin and print key contacts | None |
| PBI-016 | Offer a large-text Today view | PBI-010 |
| PBI-017 | Track unread messages and commitments | None |
| PBI-018 | Preview an address on the map | None |
| PBI-019 | Explain reminder delivery and limits | None |
| PBI-020 | Protect drafts during connection loss | None |
| PBI-021 | Monitor storage and verify backups | None |
| PBI-022 | Limit temporary helper access | None |
