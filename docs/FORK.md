# Overdrive fork guide

[Documentation index](../README.md) · [Credits](CREDITS.md) · [Original Overdrive](OVERDRIVE.md)

This fork combines TorBox and Debrid-Link in one PS5 app. It uses the BlackBox game catalog, keeps homebrew separate, and opens verification pages in the PS5 system browser. The interface uses translucent panels and pre-blurred backgrounds. Local file handling and qBittorrent remain available.

## Install the stable build

1. Open [GitHub Actions](https://github.com/djoma98/overdrive/actions/workflows/build.yml). Choose a successful build from `feat/dual-debrid-20261230-010648-12103` and download **Overdrive** under **Artifacts**.
2. Finish transfers and USB moves. Close Overdrive, stop its background service and back up the previous installation. Move old images or duplicate copies outside the scanned folders.
3. Extract the ZIP once. Copy the entire `PPSA99058` folder into your drive’s `homebrew` folder. Keep the service and its receipt alongside the executable.
4. Check for `homebrew/PPSA99058/eboot.bin`, rescan with your homebrew manager and launch Overdrive.

The upstream guide lists firmware through 14.23. The fork has no confirmed compatibility guarantee for 14.42.

## Update the app or catalog

| Goal | What to do |
| --- | --- |
| Get new catalog entries or cover changes | Open **Settings → Refresh catalog**. If an update is pending, finish transfers and restart the console. |
| Update the stable app | Use the in-app updater for published folder releases. Finish downloads and USB moves first. |
| Switch from an image to a folder | Follow the manual installation steps above. |

The stable updater checks the asset name, version, SHA-256 metadata and extracted folder before replacement. A branch build alone does not publish a release. See [catalog refresh and recovery](blackbox-sync.md) for the separate catalog schedule.

## Link accounts

- **Debrid-Link** · Open **Downloads → Debrid-Link**. Scan the QR code or enter the PIN at [Debrid-Link Device](https://debrid-link.com/device). Approve the request. You can also enter a personal API key on the console.
- **TorBox** · Open **Downloads → TorBox** and approve the QR code or enter your personal API key.
- **Unlink** removes the local account. Revoke access on the provider’s website if needed.

Credentials are stored in plain text in the console’s `settings.json`. Keep account files, backups and signed links private. Paired Debrid-Link accounts can request a fresh access token after authentication fails.

## Choose a provider

In **Settings → Services**, open either provider. Both pages change the same preference for catalog downloads.

| Preference | Behavior |
| --- | --- |
| Ask | Choose the original source or an eligible linked provider for each download. |
| TorBox or Debrid-Link | Use the preferred provider when supported. If only the other qualifies, the app asks you to choose. |
| Normal download | Use the original source directly. |

The app checks public host lists. Your plan, quota and file availability still matter. An explicit provider choice reports a failure if that route fails. Older jobs and remote requests without a choice use the preferred provider. In Ask mode they use a sole linked account when available.

## Use saved files and magnets

Choose a provider card in **Downloads** for pasted links, magnets or cloud files. This leaves your catalog preference unchanged.

- **Debrid-Link → Your files** lists up to 500 ready web downloads and 500 seedbox items. Pick an item and a file. The queue requests fresh links by ID.
- A pasted Debrid-Link magnet starts on the seedbox. The app queues the largest file once ready. Canceling locally can leave a remote transfer running against your quota.
- **TorBox** supports torrents, web files and Usenet where your plan permits. Regenerating an expired link may use quota.

## Browse sources and artwork

The source picker groups full games, DLC, backports and unlocks, then fixes and updates. **BB** identifies BlackBox entries. An external-link icon opens a verification page in the PS5 system browser. Complete the check and return to Overdrive. If verification fails, use the file-link prompt or select another source.

**Unavailable** includes paused providers, unverified files and conflicting volumes. A selectable source can still be offline. The build compares the feed with the picker by title ID and link, including multipart files.

Artwork matches by title ID. The app streams JPEG, PNG and WebP images. When a hero image fails, it tries screenshots and cover art. Refreshing the catalog also retries missing posters.

## Connect a phone or computer

Open **Connect a device** and scan the QR code or enter the PIN at [Overdrive Link](https://overdriveps5.dev/connect). Pairing requires the running background service and a reachable relay. The PS5 browser button opens the temporary status page. If the hosted interface only shows TorBox, select the provider on the console.

## Maintainer notes

For a custom device login, register a public **Device** application at [Debrid-Link applications](https://debrid-link.com/webapp/account/apps). Configure only the public client ID in [device-login.js](../app/state/device-login.js). That ID is visible in Git and the compiled app. Keep the client secret private.

To publish a tested stable build, push a unique tag beginning with `publish-folder-` on that commit. The release workflow builds and publishes a numbered release with `Overdrive.zip`. When the workflow is available on the default branch, the manual publish checkbox is another option.
