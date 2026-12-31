# Overdrive Lab features

[Documentation index](../README.md) · [Shared features](FORK.md#link-accounts) · [Credits](CREDITS.md)

## Install alongside stable

Choose a successful **feat/dual-debrid-lab** build in [Actions](https://github.com/djoma98/overdrive/actions/workflows/build.yml). Download **Overdrive-Lab** and extract once. Check that `PPSA99059` is unused before the first install. Copy the complete folder to `homebrew/PPSA99059/`, verify that it contains `eboot.bin`, then rescan.

| | Stable | Lab |
| --- | --- | --- |
| Title ID | `PPSA99058` | `PPSA99059` |
| Artifact | Overdrive | Overdrive-Lab |
| App updates | Published folder releases | Manual replacement from Actions |
| Catalog | Stable feed | Reads the same feed |

Sign in separately. Lab has its own settings, cache, history and queue. Both apps can see shared downloads and installed games. Finish transfers before switching apps. Close Lab and stop its service before replacing the folder. Scheduled catalog publishing and the app updater are disabled in Lab.

## Download Complete Edition

1. Choose a drive on the game page and open **Download Complete Edition**. Nothing enters the queue until you confirm.
2. Check each source, filename, version and size. **Replace** opens alternatives for that component when available. **Exclude** removes an item from the estimate and **Include** restores it.
3. Choose one route for the batch and a PKG destination. With **Ask**, the review starts on **Direct**. If the selected provider cannot handle every source, replace or exclude the affected file or switch routes.
4. Check the total and select **Queue selected files**. Each accepted component has its own progress in Downloads. If a later request fails, check which files were accepted before retrying.

The review suggests a base game, an eligible update and DLC. Fixes and backports start off. Generic packs that could overlap named DLC also start off. A single archive cannot be split into individual add-ons.

Known conflicts block submission. Missing metadata can hide version, region or installed DLC differences. Unknown sizes are excluded from the estimate. Some hosts still require browser verification. Installation is separate.

## Settings → Overdrive Lab

### Host ranking

After two measured outcomes for a host on a route, the picker can favor a more reliable or faster equivalent source. Direct, TorBox and Debrid-Link have separate histories. If multiple accounts are linked in Ask mode, select a default provider to compare its results. **Host results** shows successes and smoothed speed in MB/s. Pausing discards the unfinished interval. Turning ranking off restores the usual ordering while measurements continue.

### Preload posters

Request preferred covers for favorites and installed games in batches of four. Keep the panel open while it queues requests. The counter shows requests submitted. Network failures and cache eviction can leave some posters unavailable offline.

### Playtime and last launch

Lab pairs start and stop events by title ID and process ID in the retained ShadowMount logs. Estimates include idle time. Missing events, clock changes and long sessions can affect totals. An unmatched launch alone cannot establish a crash.

### Make Room

Select a drive and storage target. Count candidate files toward the estimate to see the remaining shortfall after known queue reservations. This tool never deletes files. Review each file in **Files** before removing it. Allow extra space for unknown sizes and installation overhead.

### Controller light

Enable the light while Lab is running. Blue means downloading, purple means processing, orange means paused, red indicates a failure and a brief green light signals completion.
