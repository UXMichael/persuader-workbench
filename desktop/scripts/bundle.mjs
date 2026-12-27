// Builds the installers with the agent inside: `pnpm bundle`. The agent is the CLI
// from the submodule `core/`.
//
// Tauri expects the CLI as `binaries/persuader-<target>` and fails without it,
// so this is configured in tauri.bundle.conf.json, which only this script uses:
// `pnpm tauri dev`, `build` and `cargo test` work without a bundled CLI.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { buildAgent, core, desktop, targetDirectory } from "./core.mjs";

const windows = process.platform === "win32";
const run = (program, args, cwd) => execFileSync(program, args, { cwd, stdio: "inherit" });

// MSI needs a second tool and offers nothing more here.
const targets = { win32: "nsis", darwin: "dmg", linux: "deb,appimage" }[process.platform];
if (!targets) throw new Error(`no installer for ${process.platform}`);

const version = execFileSync("rustc", ["-vV"], { encoding: "utf8" });
const host = /^host: (.+)$/m.exec(version)[1].trim();

const target = targetDirectory();
run("cargo", buildAgent(target, "--release"), core);
const suffix = windows ? ".exe" : "";
const binaries = join(desktop, "src-tauri", "binaries");
mkdirSync(binaries, { recursive: true });
copyFileSync(
  join(target, "release", `persuader${suffix}`),
  join(binaries, `persuader-${host}${suffix}`),
);

const tauri = join(desktop, "node_modules", "@tauri-apps", "cli", "tauri.js");
const config = join("src-tauri", "tauri.bundle.conf.json");
run(process.execPath, [tauri, "build", "--bundles", targets, "--config", config], desktop);
