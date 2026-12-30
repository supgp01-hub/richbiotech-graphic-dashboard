# Verification fix557

Follow-up to fix555: shared lists other than `/orders` were still downloaded again on every opening and by timers. No live rule or data was changed.

Scope
- `snippets/conditional-read-v1.js` (new) asks the Realtime Database for a list with `If-None-Match`. An unchanged list is answered with 304 and no content, and the saved copy of that exact version is used. The server is asked on every read, so callers always get current data and its permission rules still decide.
- Covers Content Tracker, List Content texts, planner drafts, special work, deductions, timeline, leave data, manual Facebook pages and List Facebook. Other paths, filtered reads and all writes pass unchanged.
- Copies are kept per account in IndexedDB `rb_node_cache_v1`, removed after 14 days without confirmation. If the browser or network refuses this, the plain read is used.
- The Content Tracker page checks for changes every 5 seconds while visible, instead of a live connection that resent the whole list on every connection.
- Timers and intervals of the other lists are unchanged.
- fix556 was reserved for a rollback package and never released.

Results
- 157/157 regression scripts passed. `stability-v5` now asserts that tracker update checks are authenticated and no stream is opened.
- `tests/manual/list-reads557.e2e.cjs` passed. Generated lists, supervisor: open the links page 1288 KB -> 129 KB, 65 s idle 288 KB -> 0 KB, open again 2097 KB -> 0 KB. A change from another device appeared after about 1 second.
- Required browser suites: 23 of 27 passed. `mobile-navigation482`, `mobile-workspace481`, `specialist-create485` and `thai-date-picker496` fail the same way on the untouched fix553 code.
- `orders-live555.e2e.cjs` passed (needs more than 4 minutes).
- 304 answers were confirmed against a public Realtime Database, from the dashboard's own web origin. Not yet run against the production database.
