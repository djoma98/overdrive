# Proposed BlackBox catalog updates

This is a plan. The current build refreshes BlackBox when the application is built. Its existing runtime catalog check reads upstream Overdrive. Keep that feed independent of this one.

## Publisher

1. Put a catalog-only workflow on the fork's default branch so it can run on a schedule. Support manual runs too. Check every six hours, reuse HTTP validators when available and skip publication when the normalized data has not changed.
2. Read the BlackBox repository catalog, live feed, delta and last good backup as data. Prefer current records over older duplicates. Ingest titles, editions, artwork, descriptions, base sources, DLC, backports and fixes. Retain credits and source attribution.
3. Build a title index before joining sources. Register new games with valid IDs, names, platform and a supported full-game source. Never create a full-game listing from an add-on alone. Match by platform and title ID, split conflicting regions and quarantine ambiguous mappings. Keep independent version labels for extras. Preserve stable source IDs for existing downloads.
4. Deduplicate by canonical URL and edition, including aliases. Check allowed host, category, URL scheme, size, path and supported formats. Treat incomplete feeds as failures, never as requests to delete everything. Check for large count drops, broken artwork and missing parent IDs. Run picker and queue regression tests before publication.
5. Publish only changed, immutable JSON packs of at most 256 KiB to a dedicated catalog branch. Upload the manifest last. Include generation, compatible app schema, timestamp, per-pack byte counts and SHA-256 digests. Keep prior generations for rollback. Do not publish credentials, cookies or user-specific links.

## Console

1. Check the small manifest on launch with an ETag and provide a manual Refresh catalog button. Show the last successful sync and counts. Avoid heavy network activity during transfers.
2. Stage only changed packs. Check size, schema, IDs and digests before switching generations. Reject executable content. Keep the previous verified generation and the bundled catalog for offline use.
3. Merge upstream, bundled and BlackBox records in a consistent order. Never replace upstream artwork with an empty field. Share the same snapshot between the UI and background service. Activate on the next clean launch first, then add live reload once cache invalidation is tested.
4. Verify a newly added title, new DLC for an existing title, changed links, removal, duplicate records, interrupted fetches, stale cache and rollback. Existing jobs keep their original metadata. No app rebuild should be needed for compatible catalog data after this feature ships.
