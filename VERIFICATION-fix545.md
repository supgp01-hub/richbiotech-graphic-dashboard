# fix545 performance verification

Change: the order table filters and sorts the complete authorized dataset, then creates only the current page of 50/100/200 rows. The shared pager uses the full matching count instead of hiding pre-created rows. Filter/viewer changes reset the page; data refresh clamps removed pages; opening/editing a job preserves the current page. Other tables retain their existing pagination behavior.

Before: live production inspection showed 1,358 order rows and about 43,042 body elements despite a 50-row visible page. Isolated comparable 1,358-order fixture had 50,300 elements, 3,112 ms startup, 647 ms calendar switch, and an 824 ms maximum long task.

After: isolated fixture has 13,414 elements (73% fewer), 1,764–1,982 ms startup, 200–245 ms calendar switch, maximum long task 141–171 ms. Five-second idle sample had no task/frame gaps above 50 ms. These timings depend on hardware/network and are not a promise of zero stalls.

Focused browser coverage: real table renders at most the chosen page size; page 2 count/range; page 28 remainder; opening the correct job and preserving page; search finds a job outside the initial page; 200-row size; return to 50 rows; calendar navigation. Uses isolated mock data only, with no production record writes.

Validation: 148/148 regression scripts passed. Required browser suites are running; final results recorded below before publication. HTML remains below 640,000 bytes. No permissions or data schema changes.

Final local checks: all 14 required AGENTS.md browser suites passed, plus focused order-pagination545 browser benchmark. No production data was used as a write fixture.
