import { Button, Checkbox, Drawer, Field, FieldError, Notice, Select } from "@uxmichael/glut";
import { useState, type FormEvent } from "react";
import type { Named, Parent, Project, Unit, UnitKind } from "../api.ts";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText, useLoaded } from "../hooks.ts";
import { useTexts, type Key } from "../texts.ts";
import { isAtField, NameFields } from "./NameFields.tsx";

const NEW: Record<UnitKind, Key> = {
  portfolio: "units.newPortfolio",
  programme: "units.newProgramme",
  project: "projects.new",
};

export interface UnitFormProps {
  kind: UnitKind;
  /** null for a new one; a project comes with its teams. */
  unit: Unit | Project | null;
  /** Where a new one goes at first. */
  parent?: string | null;
  /** The ids of the teams that a new project has at first. */
  teams?: string[];
  onClose: () => void;
  onDone: (id: string) => void;
}

/** Name, description and place of a portfolio, programme or project, and the teams of a project. */
export function UnitForm({ kind, onClose, onDone, ...start }: UnitFormProps) {
  // The page goes on with the changes of others. Saving over them must fail instead of undoing them.
  const [unit] = useState(start.unit);
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value: directory, error } = useLoaded(api.getDirectory);
  const [name, setName] = useState(unit?.name ?? "");
  const [description, setDescription] = useState(unit?.description ?? "");
  const [parent, setParent] = useState(unit ? (unit.parent?.id ?? "") : (start.parent ?? ""));
  const [teams, setTeams] = useState(
    unit && "teams" in unit ? unit.teams.map(({ id }) => id) : (start.teams ?? []),
  );
  const [saving, setSaving] = useState(false);
  const { failure, run } = useAction();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const draft = { name, description, parent_id: parent || null };
    const saved = await run(async () => {
      if (kind === "project") {
        if (unit) await api.updateProject(unit.id, unit.version, { ...draft, teams });
        onDone(unit ? unit.id : (await api.createProject({ ...draft, teams })).id);
      } else {
        if (unit) await api.updateUnit(unit.id, unit.version, draft);
        onDone(unit ? unit.id : (await api.createUnit(kind, draft)).id);
      }
    });
    if (!saved) setSaving(false);
  };
  const problem = isAtField(failure) ? error : (failure ?? error);
  const own = (path: string) => failure?.issues.find((issue) => issue.path === path)?.message;
  const isProject = kind === "project";
  // Its own place is one of the choices, even when it is over.
  const choices: (Named & { kind: UnitKind })[] = [
    ...(unit?.parent ? [unit.parent] : []),
    ...(directory?.units ?? []).filter(
      (choice) => choice.id !== unit?.parent?.id && (isProject || choice.kind === "portfolio"),
    ),
  ];

  return (
    <Drawer
      className="p-side"
      title={unit ? t("units.editTitle", { name: unit.name }) : t(NEW[kind])}
      onClose={onClose}
    >
      <form className="p-stack" onSubmit={(event) => void save(event)}>
        {problem && <Notice kind="danger" title={word(problem)} />}
        <NameFields
          name={name}
          onName={setName}
          description={description}
          onDescription={setDescription}
          failure={failure}
        />
        {kind !== "portfolio" && (
          <Field
            label={isProject ? t("projects.parent") : t("units.parent")}
            hint={placeHint(t, isProject, unit?.parent ?? null)}
            error={own("parent_id")}
          >
            {(control) => (
              <Select {...control} value={parent} onChange={({ target }) => setParent(target.value)}>
                <option value="">{isProject ? t("projects.noParent") : t("units.noParent")}</option>
                {choices.map(({ id, name, kind }) => (
                  <option key={id} value={id}>
                    {isProject ? `${name} (${t(`units.kind.${kind}`)})` : name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {isProject && (
          <fieldset className="p-choices" aria-describedby="project-teams-hint project-teams-error">
            <legend>{t("projects.teams")}</legend>
            {directory?.teams.map((team) => (
              <Checkbox
                key={team.id}
                checked={teams.includes(team.id)}
                onChange={({ target }) =>
                  setTeams(target.checked ? [...teams, team.id] : teams.filter((id) => id !== team.id))
                }
              >
                {team.name}
              </Checkbox>
            ))}
            <p className="p-muted" id="project-teams-hint">
              {directory?.teams.length === 0 ? t("projects.noTeams") : t("projects.teamsHint")}
            </p>
            {own("teams") && <FieldError id="project-teams-error">{t("projects.ownTeam")}</FieldError>}
          </fieldset>
        )}
        <div className="p-row p-row--end">
          <Button onClick={onClose}>{t("cancel")}</Button>
          <Button type="submit" variant="primary" state={saving ? "loading" : undefined}>
            {saving ? t("saving") : t("save")}
          </Button>
        </div>
      </form>
    </Drawer>
  );
}

const placeHint = (t: ReturnType<typeof useTexts>, isProject: boolean, parent: Parent | null) =>
  parent
    ? t("projects.onlySteering", { name: parent.name })
    : isProject
      ? t("projects.parentHint")
      : t("units.parentHint");
