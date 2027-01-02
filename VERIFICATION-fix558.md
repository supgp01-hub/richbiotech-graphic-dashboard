# Verification fix558

Add account groups ยังไม่ยืนยัน and ยืนยันแล้ว to the employee/category selector for Facebook accounts, including add/edit and filters even when empty. No login users or ID-verification status are created or changed.

Scope: categories in account dropdown and matching filter. Production move of the ten user-specified account IDs will be done through the signed-in UI after deployment.

Verification: regression and required fourteen browser suites pending; category dropdown and filtering behavioral tests added. No production test records.
Passed: 154/154 regression scripts and all fourteen required browser suites. The first audit-persistence run timed out on an unchanged stale-status timing assertion; rerun passed without code/test changes. Updated old exact cache-token assertion to accept a versioned followup script. HTML 639567 bytes.
Rebased onto origin/main 702d5c4 (fix557) after concurrent uploaded releases. Preserved all upstream cost/read optimizations and rules. Repeated regression: 157/157 passed. Final merged HTML 639961 bytes. Re-running all browser suites plus upstream orders-live555 and list-reads557 before deployment.
Final merged validation: fourteen mandated browser suites passed; additional upstream live-orders555 and list-reads557 browser suites passed. No production records changed during tests.
