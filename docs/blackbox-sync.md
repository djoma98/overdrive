# BlackBox catalog and artwork updates

The fork uses BlackBox for its game data. The homebrew section, app updater, favorites, provider settings and queue stay separate. The build regenerates the game modules and page and release directories before bundling. Old upstream files in the source tree are build inputs for legacy tests only. The app no longer requests MyLuxy's game catalog.

## How to update

The Actions job **BlackBox catalog refresh** runs at minute 17 every six hours UTC. To run it sooner, open Actions on the fork, select that workflow, and run it on the default branch. It reads the compiler from the existing dual-provider branch. The workflow requires Actions and repository contents write access. The public branch **bb-catalog** contains the manifest and compressed game metadata. The console uses no GitHub credentials. A private fork cannot serve this feed anonymously.

In Overdrive, go to **Settings → Refresh catalog** to check the last published snapshot. Automatic checks start 30 seconds after entering the store, then check hourly once six hours have passed. Active service transfers defer a check. If the app reports a pending update, finish your downloads and restart the console. The next foreground launch activates the update when the previous background service has stopped. Existing jobs retain their source metadata.

## What changes

* The compiler reads BlackBox's native game, edition, release and page records, its PS4 and PS5 catalogs, LIVE list, SPSX and D3ATHLY metadata, delta and live feed. The backup covers a missing live feed. It matches IDs, normalizes mirror aliases and distinguishes standalone DLC, fixes and backports. Download-only items need a compatible region and game version. Host availability, login requirements, multipart validation and app support still affect which entries can be selected.
* The same snapshot carries cover and detail image URLs. The app loads images on demand. The PS5 build links the portable libwebp decoder alongside JPEG and PNG. No resized thumbnail collection ships with the app. A newer URL can replace a failed one on the next catalog refresh. Missing art, an unreachable host or an oversized image can still leave a title card. Previously cached images at unchanged URLs may persist.
* Each snapshot has a SHA-256 digest and a byte count. Unchanged data skips publication. A changed catalog downloads as one compressed ZIP containing small JSON packs and their indexes. The console checks the digest via Downloads and validates the extracted packs before activation. This uses one transfer per generation instead of per-pack network requests. A digest checks transfer integrity. The fork controls the manifest.
* A broken build or suspicious count drop stops publication. The last active, previous and bundled data provide fallbacks. Game releases unique to Overdrive do not carry over. Favorites whose title IDs disappeared may be unavailable. Future incompatible catalog schemas require a new build.

Credit goes to [D3ATHLY and the BlackBox contributors](https://github.com/D3ATHLY/blackbox) for their metadata and artwork references. See their [license](https://github.com/D3ATHLY/blackbox/blob/main/LICENSE). The renderer, decoder integration, catalog compiler and updater here are specific to this fork.
