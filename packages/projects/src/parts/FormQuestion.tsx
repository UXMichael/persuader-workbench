// What an agent asks with the tool `ask_user`. The form comes from a model: all of it is shown as text, with invisible
// characters written out, and an answer allows nothing.
import { FormCard, type FormDraft, type FormPart } from "@uxmichael/glut";
import { useContext, useRef } from "react";
import { useKept } from "../hooks.ts";
import { LanguageContext, useTexts } from "../texts.ts";
import { visible, visibleFile } from "../visible.ts";
import type { AgentFormPart, FormAnswer, FormRequest } from "../workflows.ts";

/** As many characters as the server and the tool take. */
const MAX_LINE = 500;
const MAX_LINES = 10000;

/** Null for a part that this version does not know. */
function partOf(part: AgentFormPart): FormPart | null {
  if (part.component === "Text") return { type: "text", text: visibleFile(part.text) };
  const label = visible(part.label);
  switch (part.component) {
    case "Stat":
      return { type: "stat", label, value: visible(part.value), note: part.detail && visible(part.detail) };
    case "BarChart":
      return { type: "chart", label, bars: part.bars.map(({ label, value }) => ({ label: visible(label), value })) };
    case "CheckBox":
      return { type: "check", id: part.id, label, value: part.value };
    case "DateTimeInput":
      return { type: "day", id: part.id, label, value: part.value, required: part.required };
    case "ChoicePicker": {
      const { id, value, required, variant } = part;
      const options = part.options.map(({ label, value }) => ({ label: visible(label), value }));
      return { type: "choice", id, label, options, value, required, multiple: variant === "multipleSelection" };
    }
    case "TextField": {
      const { id, value, required, variant } = part;
      const field = { id, label, value, required, placeholder: part.placeholder && visible(part.placeholder) };
      if (variant === "number") return { type: "number", ...field };
      return variant === "longText"
        ? { type: "lines", maxLength: MAX_LINES, ...field }
        : { type: "line", maxLength: MAX_LINE, ...field };
    }
    default:
      return null;
  }
}

export interface FormQuestionProps {
  request: FormRequest;
  /** What is typed is kept under it until the answer. */
  name: string;
  /** Null when the user does not want to answer. Returns whether the answer has arrived. */
  onAnswer: (values: FormAnswer) => Promise<boolean>;
  className?: string;
}

/** An agent asks for something it needs to know. Give every question its own `key`. */
export function FormQuestion({ request, name, onAnswer, className }: FormQuestionProps) {
  const { form, agent } = request;
  const t = useTexts();
  const language = useContext(LanguageContext);
  // Names of questions can come again, such as after a restart of the agent.
  const [draft, setDraft, forgetDraft] = useKept<FormDraft>(`form ${name} ${JSON.stringify(form)}`, {});
  const isSending = useRef(false);
  const answer = async (values: FormAnswer) => {
    // The form stays until the answer has arrived.
    if (isSending.current) return;
    isSending.current = true;
    if (await onAnswer(values)) forgetDraft();
    isSending.current = false;
  };
  const title = visible(form.title);
  const parts = form.parts.map(partOf);
  return (
    <FormCard
      className={className}
      label={t("questions.form")}
      kind={t("questions.form")}
      tone="info"
      title={agent ? t("questions.byAgent", { agent: visible(agent), question: title }) : title}
      parts={parts.filter((part) => part !== null)}
      note={parts.includes(null) ? t("questions.unknownPart") : t("questions.formNote")}
      format={(value) => value.toLocaleString(language)}
      draft={draft}
      onDraft={setDraft}
      onSubmit={(values) => void answer(values)}
      onDismiss={() => void answer(null)}
    />
  );
}
