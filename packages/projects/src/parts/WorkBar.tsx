import { ShareBar } from "@uxmichael/glut";
import { useTexts } from "../texts.ts";

/** How much of the work of a board or project is done. */
export function WorkBar({ work: { open, done } }: { work: { open: number; done: number } }) {
  const t = useTexts();
  return (
    <ShareBar
      parts={[
        { label: t("projects.done"), value: done, tone: "ok" },
        { label: t("projects.open"), value: open },
      ]}
    />
  );
}
