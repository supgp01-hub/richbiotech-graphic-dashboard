# Verification fix554

Reduce Firebase Realtime Database download volume. No database rule, schema or production data was changed.

Scope
- Orders: one live stream delivers the first full copy, then only changed records are applied (`snippets/orders-live-v1.js`). Edits, focus and idle time no longer download the whole `/orders` list. Falls back to full reads (60 s) when the stream is unavailable.
- Activity timeline: one new entry writes one record instead of rewriting about 300.
- Audit: unchanged sheet evidence is not read again; automatic reload runs every 5 minutes on the Audit tab, 30 minutes elsewhere, never on hidden pages.
- Shared brand/channel data: background reload every 5 minutes (was 1).

Results
- Orders volume in a real browser with a local stream server (`tests/manual/orders-live555.e2e.cjs`), full copies downloaded, fix553 -> fix554: open page 5 -> 1, 20 remote edits 20 -> 0, 10 returns to the tab 20 -> 0, 100 s idle 2 -> 0.
- New regression scripts: `orders-live555.test.cjs`, `timeline-single-write554.test.cjs` (fix553 wrote 301 records for one entry).
- 156/156 regression scripts passed. `system-health-v1` now accepts any focus throttle of at least 15 s (it is 60 s).
- 23 of 27 required browser suites passed. mobile-navigation482, mobile-workspace481, specialist-create485 and thai-date-picker496 fail the same way on untouched fix553 in the same environment.
- index.html 639811 bytes. No production job used as a test fixture.

Unverified
- Behaviour against the live Firebase server (keep-alive timing, token expiry on a long session) and the real cost reduction.
- `content_tracker_v2` is still read as a whole, and finished orders are still part of the first copy.
