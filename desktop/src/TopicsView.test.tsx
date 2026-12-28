import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import * as api from "./api";
import { TopicsView } from "./TopicsView";

vi.mock("./api", async (original) => {
  const real = await original<typeof api>();
  const mocked = Object.keys(real).map((name) => [name, vi.fn(async () => undefined)]);
  return { ...real, ...Object.fromEntries(mocked) };
});

const user = userEvent.setup();
const SERVER = "https://p.example/";
const topic = (key: string, more: Partial<api.Topic> = {}): api.Topic => ({
  id: `id-${key}`,
  key,
  name: `Topic ${key}`,
  description: "",
  can_edit: true,
  documents: 2,
  ...more,
});
const connection = (area: string): api.ConnectedTopic => ({
  scope: "project",
  area,
  server: SERVER,
  topic: area,
  name: `Topic ${area}`,
  synced: null,
});
const report = (more: Partial<api.SyncReport> = {}): api.SyncReport => ({
  can_edit: true,
  downloaded: 0,
  removed: 0,
  uploaded: 0,
  pending: [],
  conflicts: [],
  failed: [],
  ...more,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.listTopics).mockResolvedValue([
    { server: SERVER, signed_in: true, topics: [topic("tax"), topic("pets")], error: null },
  ]);
  vi.mocked(api.listConnectedTopics).mockResolvedValue([connection("tax")]);
  vi.mocked(api.syncTopic).mockResolvedValue(report());
});
afterEach(cleanup);

const open = () => render(<TopicsView project="/project" active />);
const button = (name: string) => screen.findByRole("button", { name });

test("opening it loads what is new and uploads nothing", async () => {
  vi.mocked(api.syncTopic).mockResolvedValue(report({ downloaded: 3 }));
  open();
  await screen.findByText("Up to date");
  screen.getByText(/3 documents updated/);
  expect(api.syncTopic).toHaveBeenCalledExactlyOnceWith("/project", connection("tax"), undefined);
});

test("nothing happens while it is hidden", () => {
  render(<TopicsView project="/project" active={false} />);
  expect(api.listTopics).not.toHaveBeenCalled();
  expect(api.syncTopic).not.toHaveBeenCalled();
});

test("only the chosen changes are uploaded, and a deletion is not chosen by itself", async () => {
  const pending: api.SyncReport["pending"] = [
    { name: "new.md", change: "added" },
    { name: "vat.md", change: "changed" },
    { name: "old.md", change: "deleted" },
  ];
  vi.mocked(api.syncTopic).mockResolvedValueOnce(report({ pending }));
  open();
  await screen.findByText("3 documents need attention");
  await user.click(screen.getByRole("checkbox", { name: "vat.md" }));
  await user.click(await button("Upload 1 change"));
  expect(api.syncTopic).toHaveBeenLastCalledWith("/project", connection("tax"), { "new.md": "upload" });
  await screen.findByText("Up to date");
});

test("who may only read can take the version of the server, after a question", async () => {
  vi.mocked(api.syncTopic).mockResolvedValueOnce(
    report({ can_edit: false, pending: [{ name: "vat.md", change: "changed" }] }),
  );
  open();
  await screen.findByText(/You may only read this topic/);
  expect(screen.queryByRole("button", { name: /Upload/ })).toBeNull();
  vi.mocked(api.confirmTheirs).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  await user.click(await button("Use version of the server"));
  expect(api.syncTopic).toHaveBeenCalledTimes(1);
  await user.click(await button("Use version of the server"));
  expect(api.syncTopic).toHaveBeenLastCalledWith("/project", connection("tax"), { "vat.md": "theirs" });
});

test("a conflict is settled document by document", async () => {
  const conflicts = [
    { name: "a.md", deleted: false },
    { name: "b.md", deleted: true },
  ];
  vi.mocked(api.syncTopic).mockResolvedValueOnce(report({ conflicts }));
  open();
  await screen.findByText("Deleted on the server");
  await user.click(await button("Keep my version of b.md"));
  expect(api.syncTopic).toHaveBeenLastCalledWith("/project", connection("tax"), { "b.md": "mine" });
});

test("a topic is connected with an area and synced", async () => {
  open();
  await user.click(await button("Connect Topic pets"));
  const form = within(screen.getByRole("form", { name: "Connect Topic pets" }));
  const area = form.getByRole("textbox", { name: "Knowledge area" });
  await user.clear(area);
  await user.type(area, "a/b");
  expect(form.getByRole("button", { name: "Connect" })).toHaveProperty("disabled", true);
  await user.clear(area);
  await user.type(area, "animals");
  const added = { ...connection("animals"), topic: "pets" };
  vi.mocked(api.connectTopic).mockResolvedValue("animals");
  vi.mocked(api.listConnectedTopics).mockResolvedValue([added, connection("tax")]);
  await user.click(form.getByRole("button", { name: "Connect" }));
  expect(api.connectTopic).toHaveBeenCalledWith("/project", "project", SERVER, "pets", "animals");
  await waitFor(() => expect(api.syncTopic).toHaveBeenLastCalledWith("/project", added, undefined));
  await screen.findByText("All topics are connected.");
});

test("an error of one area hides no other, and disconnecting keeps the documents", async () => {
  vi.mocked(api.listConnectedTopics).mockResolvedValue([connection("pets"), connection("tax")]);
  vi.mocked(api.syncTopic).mockRejectedValueOnce("the topic is gone");
  open();
  await screen.findByText("the topic is gone");
  await screen.findByText("Up to date");
  vi.mocked(api.listConnectedTopics).mockResolvedValue([connection("tax")]);
  await user.click(await button("Disconnect pets"));
  expect(api.disconnectTopic).toHaveBeenCalledWith("/project", connection("pets"));
  await screen.findByText(/pets is no longer connected/);
});

test("the topics of the assigned project come first", async () => {
  vi.mocked(api.listConnectedTopics).mockResolvedValue([]);
  vi.mocked(api.projectTopics).mockResolvedValue(["pets"]);
  const assigned = { server: SERVER, project: "7", name: "Zoo" };
  render(<TopicsView project="/project" assigned={assigned} active />);
  await screen.findByText("Project Zoo");
  const list = within(screen.getByRole("list", { name: "Topics on p.example" }));
  const names = list.getAllByRole("listitem").map((item) => item.querySelector("strong")!.textContent);
  expect(names).toEqual(["Topic pets", "Topic tax"]);
});
