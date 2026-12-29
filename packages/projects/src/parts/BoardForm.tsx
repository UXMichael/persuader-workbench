import { Button, Field, Notice, Select } from "@uxmichael/glut";
import { useState, type FormEvent } from "react";
import type { Board, ProjectTeam } from "../api.ts";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText } from "../hooks.ts";
import { useTexts } from "../texts.ts";
import { isAtField, NameFields } from "./NameFields.tsx";

/** Name and team of a board, for a drawer. */
export function BoardForm(props: {
  project: string;
  /** Those of the project. */
  teams: ProjectTeam[];
  /** null for a new one. */
  board: Board | null;
  onDone: (id: string) => void;
}) {
  const { project, teams, onDone } = props;
  // The page goes on with the changes of others. Saving over them must fail instead of undoing them.
  const [board] = useState(props.board);
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const [name, setName] = useState(board?.name ?? "");
  const [team, setTeam] = useState(board ? (board.team_id ?? "") : (teams[0]?.id ?? ""));
  const [saving, setSaving] = useState(false);
  const { failure, run } = useAction();
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const draft = { name, team_id: team || null };
    const saved = await run(async () => {
      if (board) await api.updateBoard(board.id, board.version, draft);
      onDone(board ? board.id : (await api.createBoard(project, draft)).id);
    });
    if (!saved) setSaving(false);
  };
  return (
    <form className="p-stack" onSubmit={(event) => void save(event)}>
      {failure && !isAtField(failure) && <Notice kind="danger" title={word(failure)} />}
      <NameFields name={name} onName={setName} failure={failure} />
      <Field
        label={t("boards.team")}
        hint={t("boards.teamHint")}
        error={failure?.issues.find(({ path }) => path === "team_id")?.message}
      >
        {(control) => (
          <Select {...control} value={team} onChange={({ target }) => setTeam(target.value)}>
            <option value="">{t("boards.noTeam")}</option>
            {teams.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="p-row p-row--end">
        <Button type="submit" variant="primary" state={saving ? "loading" : undefined}>
          {saving ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
