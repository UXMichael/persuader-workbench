// The app's own settings (gui.json) for all views, and the page that changes them.
// What the agent does is configured elsewhere, see sections.ts.
import {
  applyTheme,
  Checkbox,
  Field,
  LanguageSelect,
  type LanguageOption,
  Notice,
  Panel,
  Segment,
  Select,
  type Theme,
} from "@uxmichael/glut";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState } from "react";
import { changeSettings, type LoadedSettings, type Settings, type SettingsChange } from "./api";
import { applyLanguage, language as shownLanguage, LANGUAGES, systemLanguage, useTexts, type LanguageChoice } from "./i18n";

export const DEFAULTS: Settings = {
  theme: "system",
  language: "system",
  project: null,
  openProjects: [],
  projects: [],
  workspaceProjects: {},
  workspaceBoards: {},
  workspaceFolders: {},
  setupSkipped: [],
  sidePanelCollapsed: false,
  taskListCollapsed: false,
  favoriteModels: [],
  hiddenModels: [],
  server: null,
  quitOnClose: false,
};

interface SettingsState {
  settings: Settings;
  path: string;
  /** Why the file could not be read or written. */
  error: string | null;
  change: (change: SettingsChange) => Promise<void>;
}

const Context = createContext<SettingsState>({
  settings: DEFAULTS,
  path: "",
  error: null,
  change: async () => {},
});

export const SettingsProvider = Context.Provider;
export const useSettings = () => useContext(Context);

/** The settings after the start, and the way to change them. */
export function useSettingsState(loaded: LoadedSettings): SettingsState {
  const [settings, setSettings] = useState(loaded.settings);
  const [error, setError] = useState(loaded.error);
  const change = useCallback(async (request: SettingsChange) => {
    try {
      setSettings(await changeSettings(request));
      setError(null);
    } catch (reason) {
      setError(String(reason));
    }
  }, []);
  const { theme, language } = settings;
  useEffect(() => applyTheme(theme), [theme]);
  // Before anything is painted, so that no other language flashes up.
  useLayoutEffect(() => applyLanguage(language), [language]);
  return { settings, path: loaded.path, error, change };
}

const THEMES: Theme[] = ["system", "light", "dark"];

/** The languages to choose from, with the one that the system decides on. */
function useLanguageOptions(): LanguageOption[] {
  const t = useTexts();
  return [
    { value: "system", label: t("settings:app.language.system", { language: LANGUAGES[systemLanguage()] }) },
    ...Object.entries(LANGUAGES).map(([value, label]) => ({ value, label, lang: value })),
  ];
}

/** The language of the app, at hand on every page. */
export function LanguageChoiceBox() {
  const t = useTexts();
  const { settings, change } = useSettings();
  return (
    <LanguageSelect
      label={t("settings:app.language.label")}
      short={shownLanguage().toUpperCase()}
      options={useLanguageOptions()}
      value={settings.language}
      onChange={(language) => void change({ kind: "language", language: language as LanguageChoice })}
    />
  );
}

export function AppSettings() {
  const t = useTexts();
  const { settings, change } = useSettings();
  const languages = useLanguageOptions();
  return (
    <main className="app-settings">
      <h2 className="title-2">{t("settings:file.app")}</h2>
      <p className="page-description">
        {t("settings:app.description")}
      </p>
      <Panel small title={t("settings:app.appearance")}>
        <Segment
          label={t("settings:app.theme.label")}
          options={THEMES.map((value) => ({ value, label: t(`settings:app.theme.${value}`) }))}
          value={settings.theme}
          onChange={(theme) => void change({ kind: "theme", theme })}
        />
        <Field label={t("settings:app.language.label")} hint={t("settings:app.language.hint")}>
          {(control) => (
            <Select
              {...control}
              className="language"
              value={settings.language}
              onChange={(event) =>
                void change({ kind: "language", language: event.target.value as LanguageChoice })
              }
            >
              {languages.map(({ value, label, lang }) => (
                <option key={value} value={value} lang={lang}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </Panel>
      <Panel small title={t("settings:app.background.title")}>
        <Checkbox
          checked={!settings.quitOnClose}
          aria-describedby="background-hint"
          onChange={({ target }) => void change({ kind: "quitOnClose", on: !target.checked })}
        >
          {t("settings:app.background.label")}
        </Checkbox>
        <p className="origin" id="background-hint">
          {t("settings:app.background.hint")}
        </p>
      </Panel>
    </main>
  );
}

export function SettingsError() {
  const t = useTexts();
  const { error } = useSettings();
  if (error === null) return null;
  return (
    <div className="notices">
      <Notice kind="danger" title={t("settings:app.error")}>
        {error}
      </Notice>
    </div>
  );
}
