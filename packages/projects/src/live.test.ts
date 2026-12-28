import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createLive, type Connection } from "./live.ts";

/** A connection as the server sees it. */
interface Opened {
  tell: (news: object) => void;
  end: () => void;
  sent: string[];
  closed: boolean;
}

function setup() {
  const opened: Opened[] = [];
  const live = createLive((onText, onEnd) => {
    const own: Opened = { tell: (news) => onText(JSON.stringify(news)), end: onEnd, sent: [], closed: false };
    opened.push(own);
    const connection: Connection = {
      send: (text) => void own.sent.push(text),
      close: () => void (own.closed = true),
    };
    return connection;
  });
  return { live, opened };
}
const list = (...boards: string[]) => JSON.stringify({ type: "watch", boards });
const alive = { type: "alive" };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

test("all boards share one connection, which ends with the last of them", () => {
  const { live, opened } = setup();
  expect(opened).toHaveLength(0);
  const one = vi.fn();
  const other = vi.fn();
  const stopOne = live.watch("1", one);
  const [connection] = opened;
  expect([connection!.sent, live.isConnected()]).toEqual([[], false]);
  connection!.tell(alive);
  expect([connection!.sent, live.isConnected()]).toEqual([[list("1")], true]);
  const stopOther = live.watch("2", other);
  connection!.tell({ type: "board", id: "2", revision: 4 });
  connection!.tell({ type: "gone", id: "1" });
  connection!.tell({ type: "somethingNew", id: "1" });
  expect([one.mock.calls, other.mock.calls]).toEqual([[[null]], [[4]]]);
  stopOne();
  expect(connection!.sent).toEqual([list("1"), list("1", "2"), list("2")]);
  stopOther();
  expect([connection!.closed, live.isConnected(), opened.length]).toEqual([true, false, 1]);
  vi.runAllTimers();
  expect(opened).toHaveLength(1);
});

test("it connects again, more and more slowly, and asks for the boards anew", () => {
  const { live, opened } = setup();
  live.watch("1", vi.fn());
  opened[0]!.tell(alive);
  opened[0]!.end();
  expect(live.isConnected()).toBe(false);
  vi.advanceTimersByTime(1_000);
  expect(opened).toHaveLength(2);
  opened[1]!.end();
  vi.advanceTimersByTime(900);
  expect(opened).toHaveLength(2);
  vi.advanceTimersByTime(1_100);
  expect(opened).toHaveLength(3);
  opened[2]!.tell(alive);
  expect(opened[2]!.sent).toEqual([list("1")]);
});

test("the overview uses the same connection and is told to all pages that watch it", () => {
  const { live, opened } = setup();
  const [one, other] = [vi.fn(), vi.fn()];
  const stopOne = live.watchOverview(one);
  const [connection] = opened;
  connection!.tell(alive);
  const overview = JSON.stringify({ type: "watch", boards: [], overview: true });
  // Older servers do not answer to it.
  expect([connection!.sent, live.tellsOverview()]).toEqual([[overview], false]);
  connection!.tell({ type: "overview" });
  expect(live.tellsOverview()).toBe(true);
  const stopOther = live.watchOverview(other);
  connection!.tell({ type: "overview" });
  expect([one.mock.calls.length, other.mock.calls.length, connection!.sent.length]).toEqual([2, 1, 1]);
  const stopBoard = live.watch("1", vi.fn());
  stopOne();
  stopOther();
  expect([connection!.sent.at(-1), live.tellsOverview(), connection!.closed]).toEqual([list("1"), false, false]);
  stopBoard();
  expect([connection!.closed, opened.length]).toEqual([true, 1]);
});

test("a connection on which the server is silent is given up", () => {
  const { live, opened } = setup();
  live.watch("1", vi.fn());
  opened[0]!.tell(alive);
  vi.advanceTimersByTime(79_000);
  opened[0]!.tell(alive);
  vi.advanceTimersByTime(79_000);
  expect(live.isConnected()).toBe(true);
  vi.advanceTimersByTime(2_000);
  expect([live.isConnected(), opened[0]!.closed, opened.length]).toEqual([false, true, 2]);
});
