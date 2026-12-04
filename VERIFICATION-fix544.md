# fix544 verification

Problem: assignment validation consulted cached leave while fresh shared leave was mainly loaded in calendar/planner views. A removed JAM leave could continue to block a new deadline on another browser.

Change: assignment saves fetch the shared leave snapshot before validation, preserving pending local leave changes. The returned snapshot is used directly for validation and warning display. Changed or closed forms are not submitted by the delayed callback. Offline/timeouts keep the form open and require retry. Existing assignments with unchanged assignee/deadline retain their existing behavior.

Verification: focused isolated browser check reproduces cached JAM leave on 2026-12-05, confirms an authoritative snapshot with only DOM leave reaches the new-order confirmation, verifies real JAM leave still blocks, and verifies offline fetch retains the form without submission. No real work was created or changed for tests. All 14 AGENTS.md browser suites passed locally. Full regression report is local and excluded from Git; final result recorded after completion.

Production: not deployed. Git push has no authenticated credential. GitHub device authorization requires the owner; automatic approval review previously rejected granting the app's broad repository/workflow permissions. Source is prepared for review. No employee leave records changed.

Final validation: 148/148 regression scripts passed; focused browser case passed; all 14 required browser suites passed. HTML 638635 bytes.

Deployment follow-up: first Pages deployment succeeded. Production inspection found the persistence script query still used fix528; corrected it to fix544 so existing browsers fetch the changed file. Re-ran 148/148 regression scripts, functional smoke and focused leave browser cases successfully. Hosted regression passed; hosted browser job failed during Chromium dependency installation, before application tests. Local required browser suites passed.
