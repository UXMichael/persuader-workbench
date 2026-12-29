import { Button, Disclosure, Field, Input, Notice, PlusIcon, Segment, Select, Textarea } from "@uxmichael/glut";
import { useState, type FormEvent } from "react";
import type { AgentDraft } from "../api.ts";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText } from "../hooks.ts";
import { useTexts, type Key } from "../texts.ts";
import { PROJECT_ACCESS, PROJECT_SERVER, type AgentServer, type WorkflowAgent } from "../workflows.ts";
import { isAtField, NameFields } from "./NameFields.tsx";
import { Question } from "./Question.tsx";
import { useUsedBy } from "./usedBy.ts";

/** A server while somebody writes it: texts with one entry per line. */
interface ServerText {
  key: number;
  name: string;
  kind: "program" | "address";
  command: string;
  args: string;
  env: string;
  url: string;
  token: string;
}

const linesOf = (text: string) => text.split("\n").filter((line) => line.trim() !== "");
const isVariable = (name: string) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name);

const textOf = (server: AgentServer, key: number): ServerText => ({
  key,
  name: server.name,
  kind: "url" in server ? "address" : "program",
  command: "command" in server ? server.command : "",
  args: "command" in server ? (server.args ?? []).join("\n") : "",
  env: "command" in server ? (server.env ?? []).join("\n") : "",
  url: "url" in server ? server.url : "",
  token: "url" in server ? (server.token_env ?? "") : "",
});
const serverOf = (text: ServerText): AgentServer =>
  text.kind === "address"
    ? { name: text.name, url: text.url.trim(), token_env: text.token.trim() || null }
    : {
        name: text.name,
        command: text.command.trim(),
        args: linesOf(text.args),
        env: linesOf(text.env).map((name) => name.trim()),
      };

type ServerField = "name" | "command" | "env" | "url" | "token";

/** What is wrong with a server, by its fields. */
function faultsOf(server: ServerText, all: readonly ServerText[], isReserved: boolean): Partial<Record<ServerField, Key>> {
  const isTaken = all.some((other) => other !== server && other.name === server.name);
  const faults: Partial<Record<ServerField, Key>> = {};
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(server.name) || isTaken) faults.name = "agents.serverNameBad";
  else if (isReserved && server.name === PROJECT_SERVER) faults.name = "agents.serverNameProject";
  if (server.kind === "address") {
    if (!/^https?:\/\/\S+$/.test(server.url.trim())) faults.url = "agents.urlBad";
    if (server.token.trim() !== "" && !isVariable(server.token.trim())) faults.token = "agents.envBad";
  } else {
    if (server.command.trim() === "") faults.command = "agents.commandMissing";
    if (!linesOf(server.env).every((name) => isVariable(name.trim()))) faults.env = "agents.envBad";
  }
  return faults;
}

/** An agent of a project, for a drawer. */
export function AgentForm(props: {
  project: string;
  /** null for a new one. */
  agent: WorkflowAgent | null;
  /** The models of the other agents, for a page without a model library. */
  models: string[];
  /** Whether the server knows agents that work with the project. */
  projectAccess: boolean;
  onDone: (id: string) => void;
  onDeleted: () => void;
}) {
  const { project, models, projectAccess, onDone, onDeleted } = props;
  // The page goes on with the changes of others. Saving over them must fail instead of undoing them.
  const [agent] = useState(props.agent);
  const { api, workflows } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const usedBy = useUsedBy();
  const [name, setName] = useState(agent?.name ?? "");
  const [description, setDescription] = useState(agent?.description ?? "");
  const [role, setRole] = useState(agent?.definition.role ?? "");
  const [mode, setMode] = useState(agent?.definition.mode ?? "code");
  const [access, setAccess] = useState(agent?.definition.project ?? "none");
  const [model, setModel] = useState(agent?.definition.model ?? null);
  const [servers, setServers] = useState(() => (agent?.definition.servers ?? []).map(textOf));
  /** Mistakes show after the first try to save. */
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { failure, run } = useAction();

  const faults = (server: ServerText) => faultsOf(server, servers, access !== "none");
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setChecked(true);
    if (servers.some((server) => Object.keys(faults(server)).length > 0)) return;
    setSaving(true);
    const definition = { role, mode, model, servers: servers.map(serverOf) };
    const draft: AgentDraft = {
      name,
      description,
      definition: access === "none" ? definition : { ...definition, project: access },
    };
    const saved = await run(async () => {
      if (agent) await api.updateAgent(project, agent.id, agent.version, draft);
      onDone(agent ? agent.id : (await api.createAgent(project, draft)).id);
    });
    if (!saved) setSaving(false);
  };
  const change = (server: ServerText, change: Partial<ServerText>) =>
    setServers(servers.map((other) => (other === server ? { ...server, ...change } : other)));
  const known = [...new Set([...(model ? [model] : []), ...models])].sort();
  const ModelField = workflows?.ModelField;
  const used = failure && usedBy(failure);

  return (
    <form className="p-stack" onSubmit={(event) => void save(event)}>
      {used && <Notice kind="danger" title={used} />}
      {failure && !used && (!isAtField(failure) || !failure.issues.some(({ path }) => path === "name")) && (
        <Notice kind="danger" title={word(failure)} />
      )}
      <NameFields
        name={name}
        onName={setName}
        description={description}
        onDescription={setDescription}
        failure={failure}
      />
      <Field label={t("agents.role")} hint={t("agents.roleHint")}>
        {(control) => (
          <Textarea
            {...control}
            rows={7}
            maxLength={20000}
            placeholder={t("agents.roleExample")}
            value={role}
            onChange={({ target }) => setRole(target.value)}
          />
        )}
      </Field>
      <Field label={t("agents.model")} hint={t(ModelField ? "agents.modelHint" : "agents.modelHintWeb")}>
        {(control) =>
          ModelField ? (
            <ModelField id={control.id} describedBy={control["aria-describedby"]} value={model} onChange={setModel} />
          ) : (
            <Select {...control} value={model ?? ""} onChange={({ target }) => setModel(target.value || null)}>
              <option value="">{t("agents.usualModel")}</option>
              {known.map((model) => (
                <option key={model} value={model}>
                  {model}
                </option>
              ))}
            </Select>
          )
        }
      </Field>
      <fieldset className="p-choices">
        <legend>{t("agents.mode")}</legend>
        <Segment
          label={t("agents.mode")}
          options={[
            { value: "code", label: t("agents.code") },
            { value: "ask", label: t("agents.ask") },
          ]}
          value={mode}
          onChange={setMode}
        />
      </fieldset>
      {projectAccess && (
        <fieldset className="p-choices">
          <legend>{t("agents.project")}</legend>
          <Segment
            label={t("agents.project")}
            options={PROJECT_ACCESS.map((value) => ({ value, label: t(`agents.access.${value}`) }))}
            value={access}
            onChange={setAccess}
          />
          <p className="p-muted">{t(`agents.accessHint.${access}`)}</p>
        </fieldset>
      )}
      <section className="p-stack">
        <h3 className="p-title">{t("agents.servers")}</h3>
        <p className="p-muted">{t("agents.serversHint")}</p>
        {servers.map((server) => (
          <ServerFields
            key={server.key}
            server={server}
            faults={checked ? faults(server) : {}}
            onChange={(values) => change(server, values)}
            onRemove={() => setServers(servers.filter((other) => other !== server))}
          />
        ))}
        <div className="p-row">
          <Button
            small
            purpose="start"
            icon={<PlusIcon />}
            onClick={() => {
              const key = Math.max(-1, ...servers.map(({ key }) => key)) + 1;
              setServers([...servers, textOf({ name: "", command: "" }, key)]);
            }}
          >
            {t("agents.addServer")}
          </Button>
        </div>
      </section>
      <div className="p-row p-spread">
        {agent ? (
          <Button small variant="ghost" purpose="remove" onClick={() => setDeleting(true)}>
            {t("agents.deleteAction")}
          </Button>
        ) : (
          <span />
        )}
        <Button type="submit" variant="primary" state={saving ? "loading" : undefined}>
          {saving ? t("saving") : t("save")}
        </Button>
      </div>
      {agent && deleting && (
        <Question
          title={t("agents.deleteQuestion", { name: agent.name })}
          note={t("agents.deleteNote")}
          yes={t("agents.deleteAction")}
          onYes={async () => {
            setDeleting(false);
            if (await run(() => api.deleteAgent(project, agent.id))) onDeleted();
          }}
          onNo={() => setDeleting(false)}
        />
      )}
    </form>
  );
}

function ServerFields(props: {
  server: ServerText;
  faults: Partial<Record<ServerField, Key>>;
  onChange: (change: Partial<ServerText>) => void;
  onRemove: () => void;
}) {
  const { server, faults, onChange, onRemove } = props;
  const t = useTexts();
  const errorOf = (field: ServerField) => faults[field] && t(faults[field]);
  const [open, setOpen] = useState(server.name === "");
  const isWrong = Object.keys(faults).length > 0;
  return (
    <Disclosure
      summary={server.name || t("agents.addServer")}
      open={open || isWrong}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <div className="p-stack">
        <Field label={t("agents.serverName")} error={errorOf("name")}>
          {(control) => (
            <Input {...control} code value={server.name} onChange={({ target }) => onChange({ name: target.value })} />
          )}
        </Field>
        <Field label={t("agents.serverKind")}>
          {(control) => (
            <Select
              {...control}
              value={server.kind}
              onChange={({ target }) => onChange({ kind: target.value as ServerText["kind"] })}
            >
              <option value="program">{t("agents.program")}</option>
              <option value="address">{t("agents.address")}</option>
            </Select>
          )}
        </Field>
        {server.kind === "program" ? (
          <>
            <Field label={t("agents.command")} error={errorOf("command")}>
              {(control) => (
                <Input
                  {...control}
                  code
                  value={server.command}
                  onChange={({ target }) => onChange({ command: target.value })}
                />
              )}
            </Field>
            <Field label={t("agents.args")} hint={t("agents.argsHint")}>
              {(control) => (
                <Textarea
                  {...control}
                  code
                  rows={3}
                  value={server.args}
                  onChange={({ target }) => onChange({ args: target.value })}
                />
              )}
            </Field>
            <Field label={t("agents.env")} hint={t("agents.envHint")} error={errorOf("env")}>
              {(control) => (
                <Textarea
                  {...control}
                  code
                  rows={2}
                  value={server.env}
                  onChange={({ target }) => onChange({ env: target.value })}
                />
              )}
            </Field>
          </>
        ) : (
          <>
            <Field label={t("agents.url")} error={errorOf("url")}>
              {(control) => (
                <Input {...control} code value={server.url} onChange={({ target }) => onChange({ url: target.value })} />
              )}
            </Field>
            <Field label={t("agents.tokenEnv")} hint={t("agents.tokenEnvHint")} error={errorOf("token")}>
              {(control) => (
                <Input
                  {...control}
                  code
                  value={server.token}
                  onChange={({ target }) => onChange({ token: target.value })}
                />
              )}
            </Field>
          </>
        )}
        <div className="p-row">
          <Button
            small
            variant="ghost"
            purpose="remove"
            aria-label={t("agents.removeServerNamed", { name: server.name })}
            onClick={onRemove}
          >
            {t("agents.removeServer")}
          </Button>
        </div>
      </div>
    </Disclosure>
  );
}
