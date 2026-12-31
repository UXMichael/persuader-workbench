import { useEffect } from "react";
import { useProjects } from "./context.tsx";

/** How often a page looks whether it is time to ask. */
const REFRESH = 10_000;
/** With a connection it still asks once a minute, should a message be lost. */
const REFRESH_LIVE = 60_000;
/** Many changes in a row, such as on a busy board, load a page only as often as this. */
const PAUSE = 1_000;

/**
 * Loads again when others have changed something around the boards: teams, portfolios, programmes, projects, their
 * people, documents or boards. Nothing happens while the page is hidden; it catches up when it is shown. `refresh` is
 * how often it asks when the server does not tell the changes, `pause` the time between two times that it loads at least.
 */
export function useNews(reload: () => void, refresh = REFRESH, pause = PAUSE) {
  const { live } = useProjects();
  useEffect(() => {
    let asked = Date.now();
    // Something has changed that the page could not show yet.
    let missed = false;
    let later: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      clearTimeout(later);
      later = undefined;
      missed = document.visibilityState !== "visible";
      if (missed) return;
      asked = Date.now();
      reload();
    };
    const stop = live?.watchOverview(() => {
      later ??= setTimeout(load, Math.max(0, asked + pause - Date.now()));
    });
    const timer = setInterval(() => {
      if (Date.now() - asked >= (live?.tellsOverview() ? REFRESH_LIVE : refresh)) load();
    }, REFRESH);
    const show = () => missed && load();
    document.addEventListener("visibilitychange", show);
    return () => {
      clearTimeout(later);
      clearInterval(timer);
      stop?.();
      document.removeEventListener("visibilitychange", show);
    };
  }, [live, reload, refresh, pause]);
}
