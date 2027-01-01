import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as api from "./api";
import { App } from "./App";
import { ExtensionsView } from "./ExtensionsView";
import { startWith } from "./testing";

vi.mock("./api", async (original) => {
  const actual = await original<typeof api>();
  const stubs = Object.fromEntries(Object.keys(actual).map((name) => [name, vi.fn()]));
  return { ...stubs, guardClose: vi.fn(() => Promise.resolve(() => {})) };
});

const user = userEvent.setup();
const button = (name: string | RegExp) => screen.findByRole("button", { name });
const go = async (name: string | RegExp) => user.click(await button(name));

const manifest: api.ExtensionManifest = {
  name: "review",
  version: "1.0.0",
  description: "Reviews changes",
  author: "",
  homepage: "",
  requires: "",
  mcp_servers: {},
  profiles: {},
  hooks: { before_tool: [], after_tool: [] },
};
const kit: api.Extension = {
  ...manifest,
  name: "kit",
  mcp_servers: { db: { command: "node", args: ["\u202eserver.js"] } },
  profiles: { dba: { mode: "ask" } },
  hooks: {
    before_tool: [{ tools: ["edit_file"], command: "guard\u200b", args: [], env: {}, timeout: 10 }],
    after_tool: [],
  },
  scope: "project",
  dir: "/repo/.persuader/extensions/kit",
  state: "new",
  fingerprint: "f1",
  commands: ["query"],
  skills: [],
  prompts: [],
  unknown: ["panels"],
};
const overview = (...installed: api.Extension[]): api.ExtensionOverview => ({
  installed,
  problems: [],
  catalog: [manifest],
  sources: {},
});

beforeEach(() => {
  vi.clearAllMocks();
  startWith();
  vi.mocked(api.guardClose).mockResolvedValue(() => {});
  vi.mocked(api.loadConfig).mockResolvedValue({
    layers: [{ id: "user", path: "/user.json", exists: true, values: { "agent-profile": "dba" }, error: null }],
    repository: null,
    environment: [],
  });
  vi.mocked(api.listExtensions).mockResolvedValue(overview(kit));
  vi.mocked(api.listOfferedExtensions).mockResolvedValue([]);
});
afterEach(cleanup);

test("a new extension shows what it contains and is allowed as it was seen", async () => {
  vi.mocked(api.allowExtension).mockResolvedValue(overview({ ...kit, state: "on" }));
  render(<App />);
  await go("Extensions (1 new)");
  const entry = within(await screen.findByRole("listitem", { name: "kit" }));
  expect(entry.getByText("Not allowed yet")).toBeTruthy();
  expect(entry.getByText(/"command": "node"/).textContent).toContain("\\u202eserver.js");
  expect(entry.getByText("/query")).toBeTruthy();
  expect(entry.getByText(/^Runs programs before tool calls/)).toBeTruthy();
  expect(entry.queryByText(/^Runs programs after tool calls/)).toBeNull();
  expect(entry.getByText(/"edit_file"/).textContent).toContain("guard\\u200b");
  expect(entry.getByText("panels")).toBeTruthy();

  await go("Allow kit");
  expect(api.allowExtension).toHaveBeenCalledWith(null, kit.dir, "f1");
  expect(await screen.findByRole("button", { name: "Extensions" })).toBeTruthy();
  expect(await button("Turn off kit")).toBeTruthy();
});

test("hooks without access to the computer are told apart from programs", async () => {
  const hook = { tools: ["*"], args: [], env: {}, timeout: 10 };
  const hooks = {
    before_tool: [{ ...hook, wasm: "guard.wasm" }],
    after_tool: [{ ...hook, wasm: "redact.wasm" }, { ...hook, command: "node" }],
  };
  vi.mocked(api.listExtensions).mockResolvedValue(overview({ ...kit, mcp_servers: {}, hooks }));
  render(<App />);
  await go("Extensions (1 new)");
  const entry = within(await screen.findByRole("listitem", { name: "kit" }));
  const shown = (name: RegExp) => entry.getByText(name).nextElementSibling?.textContent;
  expect(entry.queryByText(/^Runs programs before tool calls/)).toBeNull();
  expect(shown(/^Checks tool calls .* without access to files/)).toContain("guard.wasm");
  expect(shown(/^Reads the results .* without access to files/)).toContain("redact.wasm");
  const programs = shown(/^Runs programs after tool calls/);
  expect(programs).toContain("node");
  expect(programs).not.toContain("redact.wasm");
});

test("the user learns that results are not checked in this app, before allowing it", async () => {
  const hook = { tools: ["*"], command: "node", args: [], env: {}, timeout: 10 };
  const redact = { ...kit, name: "redact", dir: "/extensions/redact", hooks: { before_tool: [], after_tool: [hook] } };
  vi.mocked(api.listExtensions).mockResolvedValue(overview(kit, redact));
  render(<App />);
  await go("Extensions (2 new)");
  const entry = async (name: string) => within(await screen.findByRole("listitem", { name }));
  const title = "Results of tools are not checked in this app";
  expect((await entry("redact")).getByText(title)).toBeTruthy();
  expect((await entry("redact")).getByRole("button", { name: "Allow redact" })).toBeTruthy();
  // Calls are replaced by a question, so this one has nothing to warn about.
  expect((await entry("kit")).queryByText(title)).toBeNull();
});

test("a refused change is explained and the page read again", async () => {
  vi.mocked(api.allowExtension).mockRejectedValue("the files of the extension `kit` have changed");
  render(<App />);
  await go(/^Extensions/);
  await button("Allow kit");
  // Opening the page reads the list, because a question in a chat may have been answered.
  await waitFor(() => expect(api.listExtensions).toHaveBeenCalledTimes(2));
  await go("Allow kit");
  expect((await screen.findByRole("alert")).textContent).toContain("have changed");
  await waitFor(() => expect(api.listExtensions).toHaveBeenCalledTimes(3));
});

test("only the button of the installation that is under way shows it", async () => {
  let finish = (_: api.ExtensionOverview) => {};
  vi.mocked(api.installExtension).mockReturnValue(new Promise((resolve) => (finish = resolve)));
  render(<App />);
  await go(/^Extensions/);
  await go("Install review");
  const button = screen.getByRole("button", { name: "Install review" });
  expect(button.textContent).toBe("Installing…");
  expect(button.getAttribute("aria-busy")).toBe("true");
  expect(document.querySelectorAll("[aria-busy=true]")).toHaveLength(1);
  await user.click(button);
  expect(api.installExtension).toHaveBeenCalledTimes(1);
  finish(overview({ ...kit, name: "review", dir: "/user/review" }));
  await waitFor(() => expect(document.querySelector("[aria-busy=true]")).toBeNull());
});

test("extensions are installed from the catalog and from elsewhere, and removed after a question", async () => {
  const review: api.Extension = { ...kit, ...manifest, scope: "user", dir: "/user/review", state: "off" };
  vi.mocked(api.installExtension).mockResolvedValue(overview(review));
  render(<App />);
  await go(/^Extensions/);
  await go("Install review");
  expect(api.installExtension).toHaveBeenCalledWith(null, "review", "user");
  expect(await screen.findByText("Installed", { selector: ".g-badge" })).toBeTruthy();

  await user.type(screen.getByLabelText("Folder or address of a Git repository"), " https://x/y.git ");
  await go("Install");
  expect(api.installExtension).toHaveBeenLastCalledWith(null, "https://x/y.git", "user");

  await go("Remove review");
  expect(api.removeExtension).not.toHaveBeenCalled();
  vi.mocked(api.confirmDelete).mockResolvedValue(true);
  vi.mocked(api.removeExtension).mockResolvedValue(overview());
  await go("Remove review");
  expect(await screen.findByText(/Nothing is installed yet/)).toBeTruthy();
});

test("an update has to be allowed again, and nothing new is said so", async () => {
  const on: api.Extension = { ...kit, state: "on" };
  vi.mocked(api.listExtensions).mockResolvedValue(overview(on));
  vi.mocked(api.updateExtension).mockResolvedValue(overview(on));
  render(<App />);
  await go(/^Extensions/);
  await go("Update kit");
  expect(api.updateExtension).toHaveBeenCalledWith(null, kit.dir, null);
  expect(await screen.findByText("kit is up to date")).toBeTruthy();

  vi.mocked(api.updateExtension).mockResolvedValue(overview({ ...on, state: "changed", fingerprint: "f2" }));
  await go("Update kit");
  expect(await button("Allow kit")).toBeTruthy();
  expect(screen.queryByText("kit is up to date")).toBeNull();
});

test("an update without a known source asks for it", async () => {
  vi.mocked(api.updateExtension).mockRejectedValueOnce("it is not known where the extension `kit` came from");
  render(<App />);
  await go(/^Extensions/);
  await go("Update kit");
  const form = within(await screen.findByRole("form", { name: "Update kit from another source" }));
  expect(screen.getByRole("alert").textContent).toContain("not known where");
  vi.mocked(api.updateExtension).mockResolvedValue(overview({ ...kit, fingerprint: "f2" }));
  await user.type(form.getByLabelText("Where to get the update from"), " https://x/y.git ");
  await user.click(form.getByRole("button", { name: "Update" }));
  expect(api.updateExtension).toHaveBeenLastCalledWith(null, kit.dir, "https://x/y.git");
  await waitFor(() => expect(screen.queryByRole("form", { name: /^Update kit/ })).toBeNull());
});

test("running agents are started again only for prompts", async () => {
  const changed = vi.fn();
  const turnOff = async (extension: api.Extension) => {
    vi.mocked(api.turnOffExtension).mockResolvedValue(overview({ ...extension, state: "off" }));
    const state = { overview: overview(extension), error: null, reload: vi.fn(), show: vi.fn() };
    render(<ExtensionsView project="/repo" state={state} onChanged={changed} />);
    await go("Turn off kit");
    await waitFor(() => expect(state.show).toHaveBeenCalled());
    cleanup();
  };
  await turnOff({ ...kit, state: "on" });
  expect(changed).not.toHaveBeenCalled();
  await turnOff({ ...kit, state: "on", prompts: ["main"] });
  expect(changed).toHaveBeenCalledWith("project");
});

test("a profile of an extension that is on can be the first one", async () => {
  const problem = "There is no agent profile “dba”.";
  const { unmount } = render(<App />);
  await go("Settings");
  await go(/^Agent profiles/);
  expect(await screen.findByText(problem)).toBeTruthy();
  unmount();
  vi.mocked(api.listExtensions).mockResolvedValue(overview({ ...kit, state: "on" }));
  render(<App />);
  await go("Settings");
  await go(/^Agent profiles/);
  await waitFor(() => expect(screen.queryByText(problem)).toBeNull());
});

test("extensions of a persuader-server are installed and updated from there", async () => {
  const source = "persuader+https://config.example.com/#kit";
  const offer = (name: string, fingerprint: string) => ({
    name,
    fingerprint,
    contents: { version: "2.0.0", description: `The ${name}\u202e` },
    source: `persuader+https://config.example.com/#${name}`,
  });
  vi.mocked(api.listOfferedExtensions).mockResolvedValue([
    {
      server: "https://config.example.com/",
      extensions: [offer("kit", "f2"), offer("lint", "l1"), offer("review", "r2")],
      error: null,
      signed_in: true,
    },
    { server: "https://down.example.com/", extensions: [], error: "could not reach it", signed_in: true },
    { server: "https://old.example.com/", extensions: [], error: null, signed_in: false },
  ]);
  const review: api.Extension = { ...kit, ...manifest, dir: "/user/review", fingerprint: "r1", state: "on" };
  const before = { ...overview(kit, review), sources: { [kit.dir]: source } };
  vi.mocked(api.listExtensions).mockResolvedValue(before);
  render(<App />);
  await go(/^Extensions/);
  const list = within(await screen.findByRole("list", { name: "From config.example.com" }));
  expect(list.getByText("The lint\\u202e")).toBeTruthy();
  expect(screen.getByText("could not reach it")).toBeTruthy();
  expect(screen.getByText(/You are not signed in/)).toBeTruthy();
  // One of the same name from elsewhere is not replaced.
  expect(list.getByText("Installed from elsewhere")).toBeTruthy();
  expect(list.queryByRole("button", { name: /review/ })).toBeNull();

  const lint: api.Extension = { ...kit, name: "lint", dir: "/user/lint", fingerprint: "l1" };
  vi.mocked(api.installExtension).mockResolvedValue({ ...before, installed: [kit, review, lint] });
  await user.click(list.getByRole("button", { name: "Install lint" }));
  expect(api.installExtension).toHaveBeenCalledWith(null, offer("lint", "").source, "user");
  expect(await list.findByText("Installed")).toBeTruthy();

  const next = { ...kit, fingerprint: "f2", state: "changed" as const };
  vi.mocked(api.updateExtension).mockResolvedValue({ ...before, installed: [next, review, lint] });
  await user.click(list.getByRole("button", { name: "Get the version of kit from the server" }));
  expect(api.updateExtension).toHaveBeenCalledWith(null, kit.dir, null);
  await waitFor(() => expect(list.queryByText("Other version installed")).toBeNull());
});
