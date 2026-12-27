// Names and templates of the documents of PM².
import { useCallback, useContext } from "react";
import de from "./locales/artefacts.de.json";
import en from "./locales/artefacts.en.json";
import { LanguageContext, type Language } from "./texts.ts";

interface Text {
  title: string;
  /** What it is for, in one sentence. */
  purpose: string;
  /** The headings of the template; for a log the columns. */
  sections: string[];
}

const TEXTS: Record<Language, Record<string, Text>> = { en, de };

/** The texts of a document. One that this version does not know keeps the name of the server. */
export function useArtefacts(): (artefact: string) => Text {
  const language = useContext(LanguageContext);
  return useCallback(
    (artefact) => TEXTS[language][artefact] ?? { title: artefact.replaceAll("_", " "), purpose: "", sections: [] },
    [language],
  );
}

/** What a new document starts with, as Markdown. The page has the title already. */
export function template({ sections }: Text, log: boolean): string {
  if (!log) return sections.map((section) => `## ${section}\n`).join("\n");
  const row = (cells: string[]) => `| ${cells.join(" | ")} |`;
  return [row(sections), row(sections.map(() => "---")), row(sections.map(() => " "))].join("\n") + "\n";
}
