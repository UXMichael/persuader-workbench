// The persuader core: a Git submodule in `core/`, pinned to one commit. The app
// uses its crates and config schema and runs its CLI as the agent.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

export const desktop = resolve(import.meta.dirname, "..");
export const root = resolve(desktop, "..");
export const core = join(root, "core");

/** The target directory of the app, which looks for the agent next to itself. */
export const targetDirectory = () => {
  if (!existsSync(join(core, "Cargo.toml"))) {
    throw new Error("core/ is empty. Run once: git submodule update --init");
  }
  const metadata = execFileSync("cargo", ["metadata", "--format-version", "1", "--no-deps"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1 << 26,
  });
  return JSON.parse(metadata).target_directory;
};

/** Arguments for Cargo, run in `core`, that build the agent into `target`. */
export const buildAgent = (target, ...options) =>
  ["build", "--locked", "--bin", "persuader", "--target-dir", target, ...options];
