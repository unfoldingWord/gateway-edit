# gatewayEdit Desktop

`gatewayedit-desktop` runs the gatewayEdit website inside [Electronite](https://github.com/unfoldingWord/electronite) instead of a browser. Electronite is unfoldingWord's build of Electron with Graphite font support.

## Why use it

- **Graphite fonts:** some scripts need Graphite to display correctly, and most browsers do not support it.
- **More room to work:** the desktop app is intended to give gatewayEdit higher memory and storage limits than a browser tab. The wrapper does not set any limits itself; it relies on Electronite's defaults.
- **Always current:** the app loads the website each time it starts, so web updates arrive without reinstalling. A new installer is needed only when the wrapper or Electronite changes.

The website is not bundled in the app, so an internet connection is required.

The macOS app requires macOS 13 or later.

## Versions

There are two variants:

| Variant | App name | Website loaded | Default Door43 server |
| --- | --- | --- | --- |
| Production | `GatewayEditElectronite` | <https://gatewayedit.com/> | `git.door43.org` |
| QA | `GatewayEditElectroniteQA` | <https://develop--gateway-edit.netlify.app/> (the `develop` branch) | `qa.door43.org` |

The website chooses the server, not the wrapper. The default applies until a server is selected; after that, the saved choice is used. A `?server=QA` or `?server=PROD` URL parameter changes it.

### Build Scripts
Run these commands from the repository root:

| Platform | Architecture | Production | QA | Built by CI |
| --- | --- | --- | --- | --- |
| macOS | universal (Apple Silicon and Intel) | `yarn mac:build-gwe-universal-install` | `yarn mac:build-gwe-universal-debug-install` | yes |
| macOS | arm64 (Apple Silicon) | `yarn mac:build-gwe-arm64-install` | `yarn mac:build-gwe-arm64-debug-install` | no |
| macOS | x64 (Intel) | `yarn mac:build-gwe-x64-install` | `yarn mac:build-gwe-x64-debug-install` | no |
| Windows | x64 | `yarn win:build-gwe-x64-install` | `yarn win:build-gwe-x64-debug-install` | yes |
| Windows | arm64 | `yarn win:build-gwe-arm64-install` | `yarn win:build-gwe-arm64-debug-install` | no |

"debug" in a command name means the QA variant. It does not turn on extra debugging.

To build both variants as CI does, use `yarn mac:build-all-gwe-electron` or `yarn win:build-all-gwe-electron`.

## Building

Build macOS installers on macOS and Windows installers on Windows. If PowerShell blocks the script, first run:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

Finished installers (`.dmg` or `.exe`) are copied to `./dist` in the repository root.

CI (`.github/workflows/main.yml`) builds the versions marked above on every push and pull request. Download them from the artifacts of the workflow run on GitHub.

## Files

| Path | Purpose |
| --- | --- |
| `shared-build/main.js` | Opens the window and sets the website address (`START_URL`) |
| `shared-build/preload.js` | Gives the website the app and Electronite versions as `window.env` |
| `mac-build/`, `win-build/` | `package.json` (versions, packaging commands) and icons for each platform |
| `make-macos-installer.sh`, `make-windows-installer.ps1` | Build scripts |
| `gatewayedit-desktop/` | Generated build folder, ignored by git |

**Do not edit files in `gatewayedit-desktop/`.** Each build deletes and recreates it. For QA builds, the build script replaces `START_URL` in the generated copy only.

Links that open a new window open in the system browser.

## Running without an installer

After a build (see scripts in `Build Scripts` above, and run appropriate build script), `gatewayedit-desktop/` holds the variant that was built last. On macOS:

```bash
cd scripts/gatewayedit-desktop
yarn install
yarn start
```

To test a local copy of the website, start it with `yarn dev`, then enter this in the desktop app's developer console:

```js
window.location = 'http://localhost:3000/'
```

## Upgrading Electronite

In both `mac-build/package.json` and `win-build/package.json`:

1. Update `electronite` (its version ends in `-graphite`).
2. Increase `version`, which is the desktop app's version.

Do not add the standard `electron` package. When both are installed, `yarn start` launches `electron`, which has no Graphite support. Recent `electron` versions also need a newer Node.js than CI uses. The build scripts work out the matching Electron version from the `electronite` version.
