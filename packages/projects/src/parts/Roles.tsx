import { Badge, Button, Entry, EntryList, Notice, Typeahead } from "@uxmichael/glut";
import { useCallback, useId, useState } from "react";
import { ROLES, type Directory, type Governance, type RoleGroup, type UnitRole } from "../api.ts";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText, useLoaded } from "../hooks.ts";
import { useTexts } from "../texts.ts";
import { Question } from "./Question.tsx";

/** Only one person at a time has them. */
const SINGLE: readonly UnitRole[] = ["pfm", "pgo", "pgm", "po", "sp", "bm", "pm", "teco", "prow", "arow"];

/** Who has which role of PM² in a unit; who may, gives and takes them here. */
export function Roles(props: {
  /** The id of the unit. */
  unit: string;
  kind: keyof typeof ROLES;
  governance: Governance;
  onChanged: () => void;
}) {
  const { unit, kind, governance, onChanged } = props;
  const { api, me } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const mayAssign = governance.assign.length > 0;
  const { value: directory, error } = useLoaded(
    useCallback(async () => (mayAssign ? api.getDirectory() : null), [api, mayAssign]),
  );
  /** The user gives up an own role, and with it maybe this page. */
  const [leaving, setLeaving] = useState<UnitRole | null>(null);
  const { failure, run } = useAction();
  const change = async (action: () => Promise<unknown>) => {
    await run(action);
    onChanged();
  };
  const shown = failure ?? error;
  const groups = Object.entries(ROLES[kind]) as [RoleGroup, readonly UnitRole[]][];

  return (
    <div className="p-stack">
      {shown && <Notice kind="danger" title={word(shown)} />}
      {leaving && (
        <Question
          title={t("roles.ownQuestion", { role: t(`roles.name.${leaving}`) })}
          note={t("roles.ownNote")}
          yes={t("roles.giveUp")}
          onYes={() => {
            void change(() => api.removeRole(unit, leaving, me.id));
            setLeaving(null);
          }}
          onNo={() => setLeaving(null)}
        />
      )}
      {groups.map(([group, roles]) => (
        <section key={group} className="p-stack">
          {groups.length > 1 && <h3 className="p-title">{t(`roles.group.${group}`)}</h3>}
          <EntryList aria-label={t(`roles.group.${group}`)}>
            {roles.map((role) => (
              <RoleEntry
                key={role}
                role={role}
                governance={governance}
                directory={directory}
                onGive={(user) => void change(() => api.setRole(unit, role, user))}
                onTake={(user) =>
                  user === me.id && me.role !== "admin"
                    ? setLeaving(role)
                    : void change(() => api.removeRole(unit, role, user))
                }
              />
            ))}
          </EntryList>
        </section>
      ))}
    </div>
  );
}

function RoleEntry(props: {
  role: UnitRole;
  governance: Governance;
  directory: Directory | null;
  onGive: (user: string) => void;
  onTake: (user: string) => void;
}) {
  const { role, governance, directory, onGive, onTake } = props;
  const t = useTexts();
  const id = useId();
  const name = t(`roles.name.${role}`);
  const holders = governance.roles.filter((holder) => holder.role === role);
  const canAssign = governance.assign.includes(role);
  const people = directory?.people.filter(({ id }) => !holders.some((holder) => holder.id === id));
  return (
    <Entry
      title={name}
      meta={abbreviation(role)}
      description={t(`roles.about.${role}`)}
    >
      <div className="p-holders">
        {holders.length === 0 && <span className="p-muted">{t("roles.open")}</span>}
        {holders.map((holder) => (
          <span key={holder.id} className="p-holder">
            <strong>{holder.name}</strong>
            {!holder.active && <Badge tone="danger">{t("roles.inactive")}</Badge>}
            {canAssign && (
              <Button
                small
                variant="ghost"
                purpose="remove"
                aria-label={t("roles.removeNamed", { role: name, name: holder.name })}
                onClick={() => onTake(holder.id)}
              >
                {t("roles.remove")}
              </Button>
            )}
          </span>
        ))}
        {canAssign && people && (
          <span className="p-give" title={SINGLE.includes(role) && holders.length > 0 ? t("roles.replaces") : undefined}>
            <Typeahead
              id={id}
              quiet
              label={t("roles.add", { role: name })}
              placeholder={t("roles.addShort")}
              options={people.map(({ id, name, email }) => ({ value: id, label: name, detail: email ?? undefined }))}
              value=""
              onChange={onGive}
            />
          </span>
        )}
      </div>
    </Entry>
  );
}

const AGILE: Partial<Record<UnitRole, string>> = { teco: "TeCo", prow: "PrOw", arow: "ArOw", atem: "ATeM" };

/** As in the guides of PM²: `PfDG`, `PgSO`, `PM`. */
export function abbreviation(role: UnitRole): string {
  if (AGILE[role]) return AGILE[role];
  const level = /^(pf|pg)(?=..)/.exec(role)?.[0];
  return level ? level[0]!.toUpperCase() + level[1] + role.slice(2).toUpperCase() : role.toUpperCase();
}
