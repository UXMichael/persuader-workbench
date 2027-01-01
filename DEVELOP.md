# Developing the app

## Prerequisites

- Git, Rust 1.95 or newer (edition 2024), Node.js 22 or newer and [pnpm](https://pnpm.io)
- The [system packages of Tauri](https://tauri.app/start/prerequisites/): on Windows the C++ Build Tools
  (WebView2 is part of Windows 11), on macOS the Xcode Command Line Tools, on Debian and Ubuntu
  `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libsoup-3.0-dev`
- The submodule `core/`, once after cloning: `git submodule update --init`

## Run

```sh
cd desktop
pnpm install                # once, and after changes to package.json
pnpm tauri dev              # builds the app and starts it; changes to desktop/src show at once
```

The first start takes several minutes. The agents are a part of the app.

In the app: **Open project**, choose a folder, then **New task**. The model comes from the config
(**Settings**, or `.persuader.conf.json`).

To try the app like a user, without the development server:

```sh
cd desktop
pnpm tauri build --debug --no-bundle
../target/debug/persuader-desktop
```

(PowerShell: `..\target\debug\persuader-desktop.exe`.) A plain `cargo build` is not enough for this, that binary
expects the development server.

`PERSUADER_RUST_CONFIG_DIR=<dir>` makes app and agent use another user config directory, for trying things out
without touching your own. `PERSUADER_STATE_DIR` does the same for `~/.persuader`.

## Check

```sh
cd desktop
pnpm typecheck && pnpm test       # frontend
pnpm build                        # needed once before the next lines
cargo test -p persuader-desktop   # Rust side
cargo clippy -p persuader-desktop --all-targets
cd ../packages/glut
pnpm typecheck && pnpm test       # component library
```

The tests of the agents, of workflows and of the background runner are in the repository
[persuader-server](https://github.com/UXMichael/persuader-server) (`crates/`). To try the app with a change there, point Cargo to
your clone in a `.cargo/config.toml` outside of the repository, or push a branch and use its commit in
`desktop/src-tauri/Cargo.toml`.

## Update the core

`core/` stays at its commit until somebody moves it:

```sh
git submodule update --remote core     # newest commit of persuader's main
cd desktop
pnpm test                              # fails when texts of persuader lack their German translation
pnpm build
cargo test -p persuader-desktop        # also updates Cargo.lock
cd ..
git add core Cargo.lock
git commit -m "build: update the persuader core"
```

After pulling a commit that moved `core/`, run `git submodule update --init`.
`git config submodule.recurse true` makes Git do that by itself.

To try the app with a change of persuader that is not merged yet, check out its branch inside `core/`. Commit and
push such changes in the repository persuader; the commit recorded here must exist there.

## Installer

```sh
cd desktop
pnpm bundle
```

This builds the app in release mode and packs it. The installer is in `target/release/bundle/`, on Windows
`nsis/persuader desktop_<version>_x64-setup.exe`. It installs for the current user, without administrator rights;
the app is then in the start menu as "persuader desktop" and is removed in the Windows settings under "Apps".
It is not signed, so Windows may warn about it.

## Version

[Semantic Versioning](https://semver.org). Change `version` in `desktop/src-tauri/Cargo.toml` and
`desktop/package.json` together, then run `cargo check` for `Cargo.lock`. The component library has its own version in
`packages/glut/package.json`.
