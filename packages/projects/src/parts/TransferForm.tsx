import { Button, Field, Notice, Select } from "@uxmichael/glut";
import { useState } from "react";
import type { OpenBoard } from "../api.ts";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText, useLoaded } from "../hooks.ts";
import { useTexts } from "../texts.ts";

/** Asks to which board a work item goes, and moves it. */
export function TransferForm(props: {
  board: OpenBoard;
  number: number;
  /** Gets the board and the number there. */
  onDone: (board: string, number: number) => void;
  onCancel: () => void;
}) {
  const { board, number, onDone, onCancel } = props;
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value: projects, error } = useLoaded(api.listProjects);
  const [to, setTo] = useState("");
  const [moving, setMoving] = useState(false);
  const { failure, run } = useAction();
  const places = (projects ?? [])
    .filter(({ work }) => work)
    .map(({ id, name, boards }) => ({ id, name, boards: boards.filter((other) => other.id !== board.id) }))
    .filter(({ boards }) => boards.length > 0);
  const target = places.find(({ boards }) => boards.some(({ id }) => id === to));
  const shown = failure ?? error;
  const move = async () => {
    setMoving(true);
    const moved = await run(async () => onDone(to, (await api.transferItem(board.id, number, to)).number));
    if (!moved) setMoving(false);
  };
  return (
    <div className="p-stack">
      {shown && <Notice kind="danger" title={word(shown)} />}
      {projects && places.length === 0 && <Notice kind="info" title={t("items.transferNone")} />}
      {places.length > 0 && (
        <Field label={t("items.transferTo")} hint={t("items.transferNote")}>
          {(control) => (
            <Select {...control} value={to} onChange={({ target }) => setTo(target.value)}>
              <option value="">{t("items.transferChoose")}</option>
              {places.map(({ id, name, boards }) => (
                <optgroup key={id} label={name}>
                  {boards.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          )}
        </Field>
      )}
      {target && target.id !== board.project.id && <Notice kind="warn" title={t("items.transferOther")} />}
      <div className="p-row p-row--end">
        <Button small variant="ghost" onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button
          small
          variant="primary"
          disabled={!target && !moving}
          state={moving ? "loading" : undefined}
          onClick={() => void move()}
        >
          {t("items.transferYes")}
        </Button>
      </div>
    </div>
  );
}
