# Verification fix553

Fix employee campaign-only save for an existing job whose content title has not yet been selected. Do not require title selection for this details-save action; preserve existing reference links when the title remains the placeholder. Submission validation is unchanged.

- 154/154 regression scripts passed; expanded employee unit tests cover campaign-only save, retained reference, failed save/retry, ownership.
- Employee browser fixture: own NUNE job, placeholder title, second campaign saved online and present after reload; first campaign and status preserved.
- Supervisor two-campaign browser fixture passed.
- All fourteen required browser suites passed before push.
- HTML 639567 bytes.
- No production job used as a test fixture.

