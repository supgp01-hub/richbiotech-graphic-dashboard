# fix546 verification

Requested policy: allow up to six consecutive days off. Changed the round-leave consecutive limit from three to six. Existing combined round/vacation limit stays six; cycle and annual quotas remain in force. No employee records or permissions changed.

Behavioral test verifies four and six round-leave days are accepted, a seventh is blocked independently of quota, six mixed round/vacation days are accepted, seven mixed days are blocked, and an exhausted cycle quota still blocks.

Full regression and required browser suites are running; final results are recorded before publishing. Production saves are not used as fixtures.

Final local validation: 149/149 regression scripts passed; all 14 required browser suites passed. Audit persistence timed out once in its stale-state fixture, then passed unchanged on rerun. No application changes were needed for that timing failure.
