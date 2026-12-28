// The model library for all views: the sources of models with what their servers
// offer, and the choice of a model for the open chat.
import { Button, Notice, Typeahead, type TypeaheadOption, type TypeaheadProps } from "@uxmichael/glut";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  libraryModels,
  loadLibrary,
  type Library,
  type LibraryModel,
  type ModelSource,
  type Settings,
  type SourceModels,
} from "./api";
import { t, useTexts } from "./i18n";
import { useSettings } from "./settings";

export interface LibraryState {
  /** Null until it is first needed. */
  library: Library | null;
  error: string | null;
  /** By source; missing while they load. */
  models: Record<string, SourceModels>;
  /** Asks the servers, unless that has happened already. */
  loadOnce: () => void;
  reload: () => Promise<void>;
  /** Reloads what is shown already: the user config names sources, too. */
  refresh: () => void;
  /** Asks one server again. */
  reloadSource: (id: string) => Promise<void>;
  /** Shows the library a change returned and asks the servers that may differ. */
  changed: (library: Library, id: string) => void;
}

export function useLibrary(): LibraryState {
  const [library, setLibrary] = useState<Library | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [models, setModels] = useState<Record<string, SourceModels>>({});
  const started = useRef(false);
  // An older answer of a server does not replace a newer one.
  const latest = useRef<Record<string, number>>({});

  const reloadSource = useCallback(async (id: string) => {
    const mine = (latest.current[id] ?? 0) + 1;
    latest.current[id] = mine;
    let answer: SourceModels;
    try {
      answer = await libraryModels(id);
    } catch (reason) {
      answer = { models: [], problem: String(reason) };
    }
    if (latest.current[id] === mine) setModels((current) => ({ ...current, [id]: answer }));
  }, []);

  const reload = useCallback(async () => {
    started.current = true;
    setModels({});
    try {
      const next = await loadLibrary();
      setLibrary(next);
      setError(null);
      await Promise.all(next.sources.map(({ id }) => reloadSource(id)));
    } catch (reason) {
      started.current = false;
      setError(String(reason));
    }
  }, [reloadSource]);

  const loadOnce = useCallback(() => {
    if (!started.current) void reload();
  }, [reload]);

  const refresh = useCallback(() => {
    if (started.current) void reload();
  }, [reload]);

  const changed = useCallback(
    (next: Library, id: string) => {
      setLibrary(next);
      setModels(({ [id]: _, ...rest }) => rest);
      if (next.sources.some((source) => source.id === id)) void reloadSource(id);
    },
    [reloadSource],
  );

  return { library, error, models, loadOnce, reload, refresh, reloadSource, changed };
}

/** For forms outside of the app: there is nothing to choose. */
export const NO_LIBRARY: LibraryState = {
  library: null,
  error: null,
  models: {},
  loadOnce: () => {},
  reload: async () => {},
  refresh: () => {},
  reloadSource: async () => {},
  changed: () => {},
};

export interface Row extends LibraryModel {
  source: ModelSource;
  favorite: boolean;
  hidden: boolean;
}

/** The models of all sources loaded so far. */
export function rowsOf({ library, models }: LibraryState, settings: Settings): Row[] {
  const favorites = new Set(settings.favoriteModels);
  const hidden = new Set(settings.hiddenModels);
  return (library?.sources ?? []).flatMap((source) =>
    (models[source.id]?.models ?? []).map((model) => ({
      ...model,
      source,
      favorite: favorites.has(model.id),
      hidden: hidden.has(model.id),
    })),
  );
}

/** What the library says about a model that is set somewhere. */
export type Listing =
  | { state: "loading" }
  | { state: "listed" }
  /** No source has it: it can only come from outside of the app. */
  | { state: "unlisted" }
  /** Its source has no list right now, so nobody can tell. */
  | { state: "unknown"; source: ModelSource | null; problem: string };

export function listingOf(model: string, { library, error, models }: LibraryState): Listing {
  if (library === null) {
    return error === null ? { state: "loading" } : { state: "unknown", source: null, problem: error };
  }
  const source = library.sources.find(({ id }) => model.startsWith(`${id}/`));
  if (!source) {
    return library.error === null
      ? { state: "unlisted" }
      : { state: "unknown", source: null, problem: library.error };
  }
  const list = models[source.id];
  if (!list) return { state: "loading" };
  if (list.models.some(({ id }) => id === model)) return { state: "listed" };
  return list.problem === null
    ? { state: "unlisted" }
    : { state: "unknown", source, problem: list.problem };
}

/** The part of a model id that the provider knows. */
const nameOf = (model: string) => model.slice(model.indexOf("/") + 1).toLowerCase();

/**
 * The same model in other sources, for one that is set with the wrong prefix, such as
 * `lemonade/x` instead of `<profile>/x`. A profile that only does not answer is not wrong.
 */
export function replacements(model: string, listing: Listing, rows: Row[]): string[] {
  const wrong =
    listing.state === "unlisted" || (listing.state === "unknown" && listing.source?.kind === "config");
  if (!wrong) return [];
  return rows
    .filter((row) => !row.hidden && row.id !== model && nameOf(row.id) === nameOf(model))
    .map(({ id }) => id);
}

/** The favorites first, also those whose server does not answer. */
export function choices(state: LibraryState, settings: Settings, current: string, detail?: string): TypeaheadOption[] {
  const favorites = settings.favoriteModels
    .filter((id) => listingOf(id, state).state !== "unlisted")
    .map((id) => ({ value: id, label: id, detail: t("chat:model.favorite") }));
  const others = rowsOf(state, settings)
    .filter((row) => !row.favorite && !row.hidden)
    .map(({ id, source }) => ({ value: id, label: id, detail: source.name }));
  const options: TypeaheadOption[] = [...favorites, ...others];
  if (current !== "" && !options.some(({ value }) => value === current)) {
    options.unshift({ value: current, label: current, detail: detail ?? t("chat:model.inUse") });
  }
  return options;
}

/**
 * The model of a setting, chosen from the library. One that is set but not in there stays
 * until the user chooses another; a note says so and offers the same model of another source.
 */
export function LibraryModelInput(
  props: { library: LibraryState; onOpenLibrary?: () => void } & Pick<
    TypeaheadProps,
    "id" | "value" | "placeholder" | "describedBy" | "invalid" | "onChange"
  >,
) {
  const t = useTexts();
  const { library, onOpenLibrary, ...input } = props;
  const { value, onChange } = input;
  const { settings } = useSettings();
  const { loadOnce } = library;
  useEffect(loadOnce, [loadOnce]);

  const options = useMemo(
    () => choices(library, settings, value, t("chat:model.setHere")),
    [library.library, library.error, library.models, settings, value, t],
  );
  const listing = listingOf(value, library);
  const others = value === "" ? [] : replacements(value, listing, rowsOf(library, settings)).slice(0, 3);
  const empty =
    options.length === 0 &&
    library.library !== null &&
    library.library.sources.every(({ id }) => library.models[id]);
  const note =
    value === ""
      ? library.error !== null
        ? t("settings:model.unreadable", { reason: library.error })
        : empty
          ? t("settings:model.empty")
          : null
      : listing.state === "unlisted"
        ? t("settings:model.unlisted", { model: value })
        : listing.state === "unknown"
          ? listing.source
            ? t(others.length > 0 ? "settings:model.elsewhere" : "settings:model.noAnswer", {
                source: listing.source.name,
                reason: listing.problem,
              })
            : t("settings:model.unreadable", { reason: listing.problem })
          : null;
  const status = `${input.id}-status`;
  return (
    <>
      <Typeahead
        {...input}
        options={options}
        describedBy={[input.describedBy, status].filter(Boolean).join(" ")}
        onFocus={loadOnce}
      />
      <div className="model-status" id={status}>
        {note && (
          <Notice kind={value !== "" && (listing.state === "unlisted" || others.length > 0) ? "warn" : "info"} title={note}>
            <span className="row">
              {others.map((id) => (
                <Button key={id} small onClick={() => onChange(id)}>
                  {t("settings:model.use", { model: id })}
                </Button>
              ))}
              {onOpenLibrary && (
                <Button small variant="ghost" onClick={onOpenLibrary}>
                  {t("settings:model.openLibrary")}
                </Button>
              )}
            </span>
          </Notice>
        )}
      </div>
    </>
  );
}

/** Changes the model of the open chat. */
export function ModelPicker(props: {
  library: LibraryState;
  value: string;
  disabled: boolean;
  onChange: (model: string) => void;
}) {
  const t = useTexts();
  const { library, value, disabled, onChange } = props;
  const { settings } = useSettings();
  const id = useId();
  const options = useMemo(
    () => choices(library, settings, value),
    [library.library, library.error, library.models, settings, value, t],
  );
  return (
    <Typeahead
      above
      quiet
      id={id}
      label={t("chat:composer.model")}
      options={options}
      value={value}
      disabled={disabled}
      onFocus={library.loadOnce}
      onChange={onChange}
    />
  );
}
