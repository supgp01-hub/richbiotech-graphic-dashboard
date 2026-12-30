# Verification fix555

Follow-up to fix554 after a local run against the real database showed `/orders` is about 75 MB and was still downloaded several times. No live rule or data was changed.

Causes found
- The planner background check downloaded all of `/orders` every minute on each supervisor's active tab.
- A new page downloaded the list before it knew whether it owned the live connection, beside the live connection itself.
- Switching windows during the first download discarded it and started again.

Scope
- All readers of the whole orders list share one copy (`snippets/orders-live-v1.js`), saved in IndexedDB. A full copy is renewed after 7 days.
- With `.indexOn: updatedAt` on `/orders`, reopening and token renewal ask only for records changed since the newest known change minus 12 hours. Without the index the page still works, with one full copy per opening and per token renewal.
- Planner background check runs every 5 minutes (was 1). Automatic dispatch can be up to 5 minutes later than scheduled.
- A save that waited offline is dated when it reaches the server.
- `database.rules.json` adds `updatedAt` to the orders index list only. IT IS NOT DEPLOYED by this change.
- `rbOrdersLive.sizes()` in the browser console lists field names and sizes, no record contents.

Results
- 1,644 generated orders, 72 MB, window switched during the first download: one copy (72 MB). Colleague edit plus planner check: 0 MB of repeated list. Reopening: under 0.1 MB with the index, 72 MB without it.
- `tests/manual/orders-live555.e2e.cjs` passed with and without the index (`RB_TEST_NO_INDEX=1`).
- 156/156 regression scripts passed. 23 of 27 required browser suites passed; mobile-navigation482, mobile-workspace481, specialist-create485 and thai-date-picker496 already failed on fix553 in this environment and were not rerun.
- index.html 639967 bytes. No production job used as a test fixture.

Unverified
- Query streams and index behaviour on the live Firebase server; whether the live rules equal this file.
- Which order field holds the bulk of the 75 MB.

Data safety follow-up
- Existing bug, also in fix553: when browser storage was full, shortening the local activity log deleted the same entries online (150 of 300 in the test). Storage relief no longer deletes shared entries. The normal 300-entry limit is unchanged.
- The saved orders copy now resumes from the last confirmed moment, so a record dated in the future cannot hide changes.
