// The texts of the pages. They have an i18next of their own, so that an application can use any keys and any
// library for its own texts.
import { createInstance } from "i18next";
import { createContext, useCallback, useContext } from "react";
import de from "./locales/de.json";
import en from "./locales/en.json";

export type Language = "en" | "de";
/** The language of the pages; `ProjectsProvider` sets it. */
export const LanguageContext = createContext<Language>("en");

type WithoutPlural<Key extends string> = Key extends `${infer Name}_one` | `${infer Name}_other` ? Name : Key;
type Keys<Texts, Path extends string = ""> = {
  [Key in keyof Texts & string]: Texts[Key] extends string
    ? `${Path}${WithoutPlural<Key>}`
    : Keys<Texts[Key], `${Path}${Key}.`>;
}[keyof Texts & string];
/** The English texts define the keys. */
export type Key = Keys<typeof en>;
export type Translate = (key: Key, values?: Record<string, string | number>) => string;

const texts = createInstance();
void texts.init({
  resources: { en: { translation: en }, de: { translation: de } },
  fallbackLng: "en",
  // The texts are part of the page, so they are there at once.
  initAsync: false,
  // React escapes what it shows.
  interpolation: { escapeValue: false },
});

export function useTexts(): Translate {
  const language = useContext(LanguageContext);
  return useCallback((key, values) => String(texts.getFixedT(language)(key as never, values as never)), [language]);
}

/** Words a day such as `2027-03-31`, which is the same everywhere. */
export function useDays(): (day: string) => string {
  const language = useContext(LanguageContext);
  return useCallback(
    (day) => new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(day)),
    [language],
  );
}

export function useDates(): (value: string) => string {
  const language = useContext(LanguageContext);
  return useCallback(
    (value) =>
      new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)),
    [language],
  );
}
