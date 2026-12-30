# Additional BlackBox sources

Open a PS5 game and choose its download source. The small BB badge identifies an extra mirror. Some hosts appear under browser sources. The existing provider selection and host availability checks still apply. Use only content you have permission to download.

Each GitHub Actions build reads the current [BlackBox](https://github.com/D3ATHLY/blackbox) main snapshot, using JSON from catalog and native/data/releases. See the [project license](https://github.com/D3ATHLY/blackbox/blob/main/LICENSE) and upstream third-party notices. It also reads the catalog branch and public live feed. When the live feed is missing, incomplete or invalid, the build tries the nightly catalog-backup branch. If both feeds fail, the build keeps compatible static sources and logs a warning. The importer never runs BlackBox code. The build log shows the revision and counts. No links are committed by the script.

Only existing PS5 records with matching PPSA and version qualify. Region tags are cross-checked where available. Untagged regions rely on the PPSA. The importer skips temporary signed links, unsupported hosts, unknown versions and identified split files. The app keeps the existing Overdrive catalog update mechanism and merges compatible BB records on opening a title. A missing optional pack leaves existing links available. The existing browse filters are unchanged. Links are candidates and can expire or require a browser, account or host quota.

Every extra mirror uses the same BB badge. The importer accepts live links only from supported hosts with an unambiguous matching version. An empty size means the provider has yet to report the exact byte count. The initial disk-space estimate and provider limit check may be incomplete until then. Overdrive opens any required browser verification in the PS5 system browser.

BlackBox refreshes on each build, not at console startup. Re-run the build job in Actions for a new snapshot and install the resulting build. A failed import stops the CI build. For local builds run python3 tools/blackbox.py /path/to/blackbox-main.zip before packaging. Generated app/data/releases/bb-PPSA*.json files are build inputs only.
