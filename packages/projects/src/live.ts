// Hears from a persuader-server at once when a board changes. All boards share one WebSocket, which is open only
// while a page watches something. A message only says that a board has changed; the page then loads it.

/** A connection that carries texts in both directions. */
export interface Connection {
  /** Only after the first text of the server. */
  send: (text: string) => void;
  close: () => void;
}

/** Opens a connection. `onEnd` is called once, also when it cannot be opened, but not needed after `close`. */
export type Connect = (onText: (text: string) => void, onEnd: () => void) => Connection;

export interface Live {
  /**
   * Calls `onChange` with the revision of a board now and after every change, with null when the board is gone.
   * Returns how to stop.
   */
  watch: (board: string, onChange: (revision: number | null) => void) => () => void;
  /** Without a connection the page has to ask by itself. */
  isConnected: () => boolean;
}

/** The server says something every 25 seconds. */
const SILENCE = 80_000;
const FIRST_RETRY = 1_000;
const LAST_RETRY = 60_000;

/** Connects when needed and again after a failure, for as long as something is watched. */
export function createLive(connect: Connect): Live {
  const watchers = new Map<string, Set<(revision: number | null) => void>>();
  let connection: Connection | null = null;
  let connected = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const wait = (milliseconds: number, then: () => void) => {
    clearTimeout(timer);
    timer = setTimeout(then, milliseconds);
  };
  const sendList = () =>
    connection?.send(JSON.stringify({ type: "watch", boards: [...watchers.keys()] }));

  const stop = () => {
    clearTimeout(timer);
    const old = connection;
    connection = null;
    connected = false;
    old?.close();
  };
  const fail = () => {
    stop();
    const delay = Math.min(LAST_RETRY, FIRST_RETRY * 2 ** failures++);
    // Not all clients at the same moment after a restart of the server.
    wait(delay * (0.5 + Math.random() / 2), open);
  };
  const open = () => {
    const own: Connection = connect(
      (text) => {
        // It was closed while it was opening.
        if (connection !== own) return own.close();
        wait(SILENCE, fail);
        if (!connected) {
          connected = true;
          failures = 0;
          sendList();
        }
        receive(text);
      },
      () => connection === own && fail(),
    );
    connection = own;
    wait(SILENCE, fail);
  };
  const receive = (text: string) => {
    let news: { type?: string; id?: string; revision?: number };
    try {
      news = JSON.parse(text);
    } catch {
      return;
    }
    // Newer servers may have more types.
    if (news.type !== "board" && news.type !== "gone") return;
    const revision = news.type === "board" ? (news.revision ?? 0) : null;
    for (const tell of [...(watchers.get(news.id ?? "") ?? [])]) tell(revision);
  };

  return {
    watch(board, onChange) {
      const own = watchers.get(board) ?? new Set();
      const isNew = own.size === 0;
      own.add(onChange);
      watchers.set(board, own);
      if (watchers.size === 1 && isNew) {
        failures = 0;
        open();
      } else if (connected) {
        // Also for a board that is watched already: the answer tells the new page the revision.
        sendList();
      }
      return () => {
        if (!own.delete(onChange) || own.size > 0) return;
        watchers.delete(board);
        if (watchers.size === 0) stop();
        else if (connected) sendList();
      };
    },
    isConnected: () => connected,
  };
}

/** Connects a browser, which sends the cookie of the session. */
export const connectBrowser =
  (path: string): Connect =>
  (onText, onEnd) => {
    // `https:` becomes `wss:`.
    const socket = new WebSocket(new URL(path, window.location.href).href.replace(/^http/, "ws"));
    socket.onmessage = ({ data }) => typeof data === "string" && onText(data);
    socket.onclose = onEnd;
    return { send: (text) => socket.send(text), close: () => socket.close() };
  };
