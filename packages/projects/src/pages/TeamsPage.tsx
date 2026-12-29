import {
  Badge,
  Button,
  Drawer,
  Entry,
  EntryList,
  Field,
  Notice,
  Panel,
  PlusIcon,
  Select,
  Typeahead,
} from "@uxmichael/glut";
import { useCallback, useState, type FormEvent } from "react";
import type { Directory, Team, TeamRole } from "../api.ts";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText, useLoaded } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { useNews } from "../news.ts";
import { useTexts } from "../texts.ts";
import { Question } from "../parts/Question.tsx";
import { isAtField, NameFields } from "../parts/NameFields.tsx";

export function TeamsPage() {
  const { api, me } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value: teams, error, reload } = useLoaded(api.listTeams);
  useNews(reload);
  const isAdmin = me.role === "admin";
  const managesAny = teams?.some(({ manage }) => manage) ?? false;
  const loadDirectory = useCallback(async () => (managesAny ? api.getDirectory() : null), [api, managesAny]);
  const { value: directory } = useLoaded(loadDirectory);
  const [editing, setEditing] = useState<Team | "new" | null>(null);
  const [deleting, setDeleting] = useState<Team | null>(null);
  const { failure, run } = useAction();
  const change = async (action: () => Promise<unknown>) => {
    await run(action);
    reload();
  };
  const shown = failure ?? error;

  return (
    <div className="p-stack">
      <Panel
        kind={MARKS.team}
        title={t("teams.title")}
        subtitle={t("teams.subtitle")}
        actions={
          isAdmin && (
            <Button variant="primary" purpose="start" icon={<PlusIcon />} onClick={() => setEditing("new")}>
              {t("teams.new")}
            </Button>
          )
        }
      >
        {(shown || deleting || teams?.length === 0) && (
          <div className="p-stack">
            {shown && <Notice kind="danger" title={word(shown)} />}
            {deleting && (
              <Question
                key={deleting.id}
                title={t("teams.deleteQuestion", { name: deleting.name })}
                note={t("teams.deleteNote")}
                yes={t("teams.delete")}
                onYes={() => {
                  void change(() => api.deleteTeam(deleting.id));
                  setDeleting(null);
                }}
                onNo={() => setDeleting(null)}
              />
            )}
            {teams?.length === 0 && (
              <Notice kind="info" title={isAdmin ? t("teams.none") : t("teams.noneMember")}>
                <p>{isAdmin ? t("teams.noneHint") : t("teams.noneMemberHint")}</p>
              </Notice>
            )}
          </div>
        )}
      </Panel>
      {teams?.map((team) => (
        <TeamPanel
          key={team.id}
          team={team}
          directory={directory}
          onChange={change}
          onEdit={() => setEditing(team)}
          onDelete={isAdmin ? () => setDeleting(team) : undefined}
        />
      ))}
      {editing && (
        <TeamForm
          key={editing === "new" ? "new" : editing.id}
          team={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            reload();
          }}
        />
      )}
    </div>
  );
}

function TeamPanel(props: {
  team: Team;
  directory: Directory | null;
  onChange: (action: () => Promise<unknown>) => Promise<void>;
  onEdit: () => void;
  onDelete?: () => void;
}) {
  const { team, directory, onChange, onEdit, onDelete } = props;
  const { api, me } = useProjects();
  const t = useTexts();
  /** A lead gives up their own role, which they cannot take back. */
  const [leaving, setLeaving] = useState<(() => Promise<unknown>) | null>(null);
  const isOwnLead = (id: string) => id === me.id && me.role !== "admin";
  const act = (id: string, action: () => Promise<unknown>) =>
    isOwnLead(id) ? setLeaving(() => action) : void onChange(action);
  const people = directory?.people.filter(({ id }) => !team.members.some((member) => member.id === id));

  return (
    <Panel
      small
      kind={MARKS.team}
      title={team.name}
      subtitle={team.description}
      actions={
        <div className="p-row">
          {team.manage && (
            <Button small aria-label={`${t("teams.edit")}: ${team.name}`} onClick={onEdit}>
              {t("teams.edit")}
            </Button>
          )}
          {onDelete && (
            <Button
              small
              variant="ghost"
              purpose="remove"
              aria-label={`${t("teams.delete")}: ${team.name}`}
              onClick={onDelete}
            >
              {t("teams.delete")}
            </Button>
          )}
        </div>
      }
    >
      <div className="p-stack">
        {leaving && (
          <Question
            title={t("teams.leaveQuestion", { team: team.name })}
            note={t("teams.leaveNote")}
            yes={t("teams.leave")}
            onYes={() => {
              void onChange(leaving);
              setLeaving(null);
            }}
            onNo={() => setLeaving(null)}
          />
        )}
        {team.members.length === 0 && <p className="p-muted">{t("teams.noMembers")}</p>}
        {team.members.length > 0 && (
          <EntryList aria-label={t("teams.members", { name: team.name })}>
            {team.members.map((member) => (
              <Entry
                key={member.id}
                title={member.name}
                badges={
                  <>
                    {!team.manage && member.role === "lead" && <Badge tone="brand">{t("teams.role.lead")}</Badge>}
                    {!member.active && <Badge tone="danger">{t("teams.inactive")}</Badge>}
                  </>
                }
                actions={
                  team.manage && (
                    <>
                      <Select
                        quiet
                        aria-label={t("teams.roleOf", { name: member.name })}
                        value={member.role}
                        disabled={!member.active}
                        onChange={({ target }) =>
                          act(member.id, () => api.setMember(team.id, member.id, target.value as TeamRole))
                        }
                      >
                        <option value="member">{t("teams.role.member")}</option>
                        <option value="lead">{t("teams.role.lead")}</option>
                      </Select>
                      <Button
                        small
                        variant="ghost"
                        purpose="remove"
                        aria-label={t("teams.removeNamed", { name: member.name, team: team.name })}
                        onClick={() => act(member.id, () => api.removeMember(team.id, member.id))}
                      >
                        {t("teams.remove")}
                      </Button>
                    </>
                  )
                }
              />
            ))}
          </EntryList>
        )}
        {team.manage && people && (
          <Field label={t("teams.add")} hint={t("teams.addHint")}>
            {(control) => (
              <Typeahead
                id={control.id}
                describedBy={control["aria-describedby"]}
                options={people.map(({ id, name, email }) => ({ value: id, label: name, detail: email ?? undefined }))}
                value=""
                onChange={(user) => void onChange(() => api.setMember(team.id, user, "member"))}
              />
            )}
          </Field>
        )}
      </div>
    </Panel>
  );
}

function TeamForm(props: { team: Team | null; onClose: () => void; onDone: () => void }) {
  const { team, onClose, onDone } = props;
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const [name, setName] = useState(team?.name ?? "");
  const [description, setDescription] = useState(team?.description ?? "");
  const [saving, setSaving] = useState(false);
  const { failure, run } = useAction();
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const draft = { name, description };
    if (await run(() => (team ? api.updateTeam(team.id, team.version, draft) : api.createTeam(draft)))) onDone();
    else setSaving(false);
  };
  return (
    <Drawer
      className="p-side"
      title={team ? t("teams.editTitle", { name: team.name }) : t("teams.new")}
      onClose={onClose}
    >
      <form className="p-stack" onSubmit={(event) => void save(event)}>
        {failure && !isAtField(failure) && <Notice kind="danger" title={word(failure)} />}
        <NameFields
          name={name}
          onName={setName}
          description={description}
          onDescription={setDescription}
          failure={failure}
        />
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
