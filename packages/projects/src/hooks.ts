import { useCallback, useEffect, useRef, useState } from "react";
import { ApiFailure } from "./api.ts";
import { useTexts, type Key } from "./texts.ts";

export interface Loaded<T> {
  value: T | null;
  error: ApiFailure | null;
  reload: () => void;
  /** Shows a change before the server has confirmed it; reload afterwards. */
  show: (value: T) => void;
}

/** Loads something when the page opens and whenever `load` changes; an outdated answer is dropped. */
export function useLoaded<T>(load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<Pick<Loaded<T>, "value" | "error">>({ value: null, error: null });
  const latest = useRef(0);
  const reload = useCallback(() => {
    const own = ++latest.current;
    load().then(
      (value) => own === latest.current && setState({ value, error: null }),
      (error) => own === latest.current && setState((state) => ({ ...state, error: asFailure(error) })),
    );
  }, [load]);
  const show = useCallback((value: T) => {
    // An answer that is under way does not know the change.
    latest.current++;
    setState({ value, error: null });
  }, []);
  useEffect(() => {
    setState({ value: null, error: null });
    reload();
    return () => void latest.current++;
  }, [reload]);
  return { ...state, reload, show };
}

const kept = new Map<string, unknown>();
/** For tests. */
export const forgetKept = () => kept.clear();

/**
 * State that outlives the page, until `forget` or the end of the application: for what somebody has typed and not
 * sent yet. The component needs a `key` that changes with `name`.
 */
export function useKept<T>(name: string, start: T): [value: T, change: (value: T) => void, forget: () => void] {
  const [value, setValue] = useState(() => (kept.has(name) ? (kept.get(name) as T) : start));
  const change = useCallback(
    (value: T) => {
      kept.set(name, value);
      setValue(value);
    },
    [name],
  );
  return [value, change, useCallback(() => void kept.delete(name), [name])];
}

/** Runs what the user asked for and keeps the reason when it fails. */
export function useAction() {
  const [failure, setFailure] = useState<ApiFailure | null>(null);
  const run = useCallback(async (action: () => Promise<unknown>) => {
    setFailure(null);
    try {
      await action();
      return true;
    } catch (error) {
      setFailure(asFailure(error));
      return false;
    }
  }, []);
  return { failure, run };
}

export const asFailure = (error: unknown): ApiFailure =>
  error instanceof ApiFailure ? error : new ApiFailure("internal", String(error));

const FAILURES: Record<string, Key> = {
  sign_in_required: "failure.sign_in_required",
  not_active: "failure.not_active",
  forbidden: "failure.forbidden",
  not_found: "failure.not_found",
  outdated: "failure.outdated",
  name_taken: "failure.name_taken",
  invalid: "failure.invalid",
  plugin_failed: "failure.plugin_failed",
  bad_request: "failure.bad_request",
  unreachable: "failure.unreachable",
};

/** Words the reason why the server refused a request. */
export function useFailureText(): (failure: ApiFailure) => string {
  const t = useTexts();
  return (failure) => {
    // The words of a plugin of the server.
    if (failure.code === "refused") return t("failure.refused", { reason: failure.message });
    const key = FAILURES[failure.code];
    return key ? t(key) : t("failure.internal");
  };
}
