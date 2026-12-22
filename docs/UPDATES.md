# Updates

Fullscreen Clock updates itself from GitHub Releases. The public repository is <https://github.com/Nom-nom-hub/fullscreen-clock>.

## How an update works

1. In the Windows app, open **Settings > About** and press **Check for updates**. The app also checks once when it starts.
2. The app downloads the update manifest from `https://github.com/Nom-nom-hub/fullscreen-clock/releases/latest/download/latest.json`.
3. If the manifest shows a newer version, the app downloads the installer listed in it.
4. The app checks the installer against the public key in `src-tauri/tauri.conf.json` before it installs. An unsigned or changed file is rejected.
5. After the install, the app offers **Restart to update** and reopens on the new version.

The web build at <https://fullscreen-clock-uanaoy.freebuff.site> always shows the newest version. Updates apply only to the Windows app.

## Publish a new version

1. Raise the version number in all three files. They must match:
   - `package.json` (`version`)
   - `src-tauri/tauri.conf.json` (`version`)
   - `src-tauri/Cargo.toml` (`version`)
2. Commit and push the change to `main`.
3. On GitHub, open **Actions > Release > Run workflow** on `main`. You can also push a tag `vX.Y.Z` to start the same workflow.
4. The workflow builds the NSIS installer, the MSI and the update files on a Windows runner. It makes a release `vX.Y.Z` and attaches `latest.json`, the installers and their `.sig` files. The upload tool changes spaces in asset names to dots, so the assets are named `Fullscreen.Clock_<version>_x64-setup.exe` and the URL in `latest.json` uses that dotted name.
5. Installed apps see the new release on the next check.

The workflow needs two secrets. `GITHUB_TOKEN` is provided by GitHub. `TAURI_SIGNING_PRIVATE_KEY` holds the updater private key. Add it under **Settings > Secrets and variables > Actions** in the repository.

## Signing key

The updater key pair was made with `tauri signer generate`. The public key is in `src-tauri/tauri.conf.json` under `plugins.updater.pubkey`. The private key is in the GitHub secret `TAURI_SIGNING_PRIVATE_KEY` and is not in the repository. Keep a copy of the private key in a safe place. If it is lost, a new key pair makes the next release unable to update older installs; users must install it by hand once.

## Limits

- The app installer is not code-signed yet. Windows SmartScreen shows a warning when someone runs the installer for the first time.
- On Windows the updater installs the NSIS setup file (asset name `Fullscreen.Clock_<version>_x64-setup.exe`). The NSIS install mode is per-user, so Windows shows no administrator prompt.
- A release must stay published and marked **latest** for the update check to find it. Draft and pre-release builds are ignored by `releases/latest`.
- The release workflow built and signed the v1.0.0 installers and manifest, and the manifest and asset URLs answer with HTTP 200. The in-app update flow itself is not yet tested on a real Windows 10 or 11 PC.
