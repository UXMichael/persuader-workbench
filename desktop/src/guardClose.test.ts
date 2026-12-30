import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { beforeEach, expect, test, vi } from "vitest";
import { guardClose } from "./api";

const { close, events, window } = vi.hoisted(() => {
  const events = new Map<string, () => unknown>();
  const close = { handler: async (_: { preventDefault: () => void }) => {} };
  const window = {
    onCloseRequested: async (handler: typeof close.handler) => ((close.handler = handler), () => {}),
    minimize: vi.fn(async () => {}),
    destroy: vi.fn(async () => {}),
  };
  return { close, events, window };
});
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: class {} }));
vi.mock("@tauri-apps/api/window", () => ({ getCurrentWindow: () => window }));
vi.mock("@tauri-apps/api/event", () => ({
  listen: async (name: string, handler: () => unknown) => (events.set(name, handler), () => {}),
}));
vi.mock("@tauri-apps/plugin-dialog", () => ({ ask: vi.fn(), open: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

/** Closes the window; says whether it stays. */
const stays = async () => {
  const preventDefault = vi.fn();
  await close.handler({ preventDefault });
  return preventDefault.mock.calls.length > 0;
};

test("with a workflow that runs the window only hides, and nothing is asked", async () => {
  const onHidden = vi.fn();
  await guardClose(() => true, () => 1, onHidden);
  vi.mocked(invoke).mockResolvedValue("hidden");
  expect(await stays()).toBe(true);
  expect(onHidden).toHaveBeenLastCalledWith(true);
  expect(ask).not.toHaveBeenCalled();
  events.get("shown")!();
  expect(onHidden).toHaveBeenLastCalledWith(false);
});

test("where it cannot hide, the user chooses between minimizing and the end", async () => {
  await guardClose(() => false, () => 0, () => {});
  vi.mocked(invoke).mockResolvedValue("ask");
  vi.mocked(ask).mockResolvedValueOnce(true);
  expect(await stays()).toBe(true);
  expect(window.minimize).toHaveBeenCalled();
  vi.mocked(ask).mockResolvedValueOnce(false);
  expect(await stays()).toBe(false);
});

test("without a workflow, and for quit, unsaved changes are asked for", async () => {
  await guardClose(() => true, () => 0, () => {});
  vi.mocked(invoke).mockResolvedValue("close");
  vi.mocked(ask).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  expect(await stays()).toBe(true);
  expect(await stays()).toBe(false);
  vi.mocked(ask).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await events.get("quit")!();
  expect(window.destroy).not.toHaveBeenCalled();
  await events.get("quit")!();
  expect(window.destroy).toHaveBeenCalled();
});
