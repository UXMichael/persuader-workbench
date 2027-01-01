// Builds the installers: `pnpm bundle`. What only they need is in tauri.bundle.conf.json. The agents are a part of the
// app, so no other program goes in.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const desktop = resolve(import.meta.dirname, "..");
// Crates and the config schema come from there.
if (!existsSync(join(desktop, "..", "core", "Cargo.toml"))) {
  throw new Error("core/ is empty. Run once: git submodule update --init");
}

// MSI needs a second tool and offers nothing more here.
const targets = { win32: "nsis", darwin: "dmg", linux: "deb,appimage" }[process.platform];
if (!targets) throw new Error(`no installer for ${process.platform}`);

const tauri = join(desktop, "node_modules", "@tauri-apps", "cli", "tauri.js");
const config = join("src-tauri", "tauri.bundle.conf.json");
execFileSync(process.execPath, [tauri, "build", "--bundles", targets, "--config", config], {
  cwd: desktop,
  stdio: "inherit",
});
