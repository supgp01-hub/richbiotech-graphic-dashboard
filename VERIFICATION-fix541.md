# fix541 verification

Audit and employee correction evidence now retain the uploaded file bytes and MIME type instead of resampling to 960 pixels and JPEG quality 0.68. Existing small thumbnails remain; the existing full-size viewer supports 100% and zoom. Previously compressed evidence cannot regain missing detail without a new original upload. Original files can require more storage and upload time.

Original-byte regression covers PNG/JPEG metadata, mixed uploads, and unreadable-file recovery without corrupt evidence. Isolated browser evidence-original541 exercises a 2400x1400 text screenshot through the actual per-VER upload, 100% viewer, online save, and an independent Audit session, asserting exact data equality. No production job used as a fixture.

146/146 release-tree regression scripts passed. Seven pre-existing fixture failures were diagnosed: extraction included newly adjacent planner helpers; older fixtures assumed automatic modal close, synchronous ID-card background migration, fixed Facebook asset versions, and employee option positions without the new-account option. Fixtures were updated to current deployed behavior while preserving their business assertions. Manual persistence fixtures were likewise updated for current supervisor save and card retention semantics.

All 14 required browser suites passed against this release tree. HTML is 639791 bytes, below the 640000-byte cap. Production verification pending.