import { Approval } from "@uxmichael/glut";
import { useTexts } from "../texts.ts";

/** Asks before something is lost. Use a `key` when the question is about something else. */
export function Question(props: {
  title: string;
  note?: string;
  yes: string;
  no?: string;
  onYes: () => void;
  onNo: () => void;
}) {
  const t = useTexts();
  const { title, note, yes, no = t("cancel"), onYes, onNo } = props;
  return (
    <Approval
      label={yes}
      title={title}
      note={note}
      actions={[
        { id: "yes", label: yes, variant: "danger" },
        { id: "no", label: no },
      ]}
      onDecide={(answer) => (answer === "yes" ? onYes() : onNo())}
    />
  );
}
