import { Button, Field, Input, Notice, Segment, Select, Textarea } from "@uxmichael/glut";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useProjects } from "../context.tsx";
import { useTexts } from "../texts.ts";
import {
  freeName,
  INPUT,
  placeholder,
  START,
  withLine,
  withoutLine,
  withoutStep,
  withStep,
  type Definition,
  type FlowLine,
  type FlowStep,
  type Problem,
  type Rule,
} from "../workflows.ts";
import { problemText, type Named } from "./flow.tsx";

interface FormProps extends Named {
  definition: Definition;
  /** Only shows what is there. */
  disabled: boolean;
  problems: readonly Problem[];
  onChange: (definition: Definition) => void;
}

/** What a step does and where it goes on. Changes count at once in the drawing, not on the server. */
export function StepForm(
  props: FormProps & {
    step: FlowStep;
    /** Opens the form for an agent, null for a new one. */
    onAgent: (id: string | null) => void;
  },
) {
  const { step, definition, disabled, problems, agents, workflows, onChange, onAgent } = props;
  const { navigate } = useProjects();
  const t = useTexts();
  const word = problemText(t);
  const update = (change: Partial<FlowStep>) => onChange(withStep(definition, { ...step, ...change } as FlowStep));
  const own = problems.filter(({ at }) => at === step.id);
  const errorOf = (...codes: Problem["code"][]) => {
    const problem = own.find(({ code }) => codes.includes(code));
    return problem && word(problem);
  };
  const general = own.filter(({ code }) => ["unreachable", "few_ways", "no_otherwise", "no_approved"].includes(code));
  const ways = definition.lines.filter(({ from }) => from === step.id);

  const agentField = "agent" in step && (step.kind === "agent" || step.by === "agent") && (
    <div className="p-stack p-stack--close">
      <Field label={t("flow.agent")} error={errorOf("no_agent")}>
        {(control) => (
          <Select
            {...control}
            disabled={disabled}
            value={step.agent ?? ""}
            onChange={({ target }) => update({ agent: target.value || null })}
          >
            <option value="">{t("flow.chooseAgent")}</option>
            {agents.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {!disabled && (
        <div className="p-row">
          {step.agent && (
            <Button small onClick={() => onAgent(step.agent)}>
              {t("agents.edit")}
            </Button>
          )}
          <Button small purpose="start" onClick={() => onAgent(null)}>
            {t("agents.new")}
          </Button>
        </div>
      )}
    </div>
  );
  const taskField = (label: string, hint: string) => (
    <TextField
      label={label}
      hint={hint}
      error={errorOf("no_task", "unknown_step")}
      disabled={disabled}
      value={step.task}
      names={definition.steps.filter(({ id }) => id !== step.id).map(({ name }) => name)}
      onChange={(task) => update({ task })}
    />
  );

  return (
    <div className="p-stack">
      {general.map((problem) => (
        <Notice key={problem.code} kind="warn" title={word(problem)} />
      ))}
      <NameField
        key={step.id}
        disabled={disabled}
        name={step.name}
        others={definition.steps.filter(({ id }) => id !== step.id)}
        onName={(name) => update({ name })}
      />
      {step.kind === "decision" && (
        <fieldset className="p-choices" disabled={disabled}>
          <legend>{t("flow.by")}</legend>
          <Segment
            label={t("flow.by")}
            options={[
              { value: "rules", label: t("flow.byRules") },
              { value: "agent", label: t("flow.byAgent") },
            ]}
            value={step.by}
            onChange={(by) => update({ by })}
          />
        </fieldset>
      )}
      {agentField}
      {step.kind === "agent" && taskField(t("flow.task"), t("flow.taskHint"))}
      {step.kind === "decision" && step.by === "agent" && taskField(t("flow.question"), t("flow.questionHint"))}
      {step.kind === "approval" && taskField(t("flow.approvalTask"), t("flow.approvalHint"))}
      {step.kind === "workflow" && (
        <>
          <div className="p-stack p-stack--close">
            <Field label={t("flow.kind.workflow")} error={errorOf("no_workflow")}>
              {(control) => (
                <Select
                  {...control}
                  disabled={disabled}
                  value={step.workflow ?? ""}
                  onChange={({ target }) => update({ workflow: target.value || null })}
                >
                  <option value="">{t("flow.chooseWorkflow")}</option>
                  {workflows.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            {step.workflow && (
              <div className="p-row">
                <Button small onClick={() => navigate(`/workflows/${step.workflow}`)}>
                  {t("flow.openIt")}
                </Button>
              </div>
            )}
          </div>
          {taskField(t("flow.workflowTask"), t("flow.workflowTaskHint"))}
        </>
      )}
      {step.kind === "agent" && (
        <Field label={t("flow.onFailure")}>
          {(control) => (
            <Select
              {...control}
              disabled={disabled}
              value={step.retry ? "once" : "never"}
              onChange={({ target }) => update({ retry: target.value === "once" })}
            >
              <option value="never">{t("flow.retryNever")}</option>
              <option value="once">{t("flow.retryOnce")}</option>
            </Select>
          )}
        </Field>
      )}
      {(step.kind === "decision" || step.kind === "approval") && (
        <section className="p-stack">
          <h3 className="p-title">{t("flow.ways")}</h3>
          {ways.length === 0 && <p className="p-muted">{t("flow.noWays")}</p>}
          {ways.map((line) => (
            <fieldset key={line.id} className="p-way">
              <legend>{t("flow.wayTo", { name: nameOf(definition, line.to) })}</legend>
              <WayFields {...props} line={line} />
            </fieldset>
          ))}
        </section>
      )}
      {!disabled && (
        <div className="p-row">
          <Button small variant="ghost" purpose="remove" onClick={() => onChange(withoutStep(definition, step.id))}>
            {t("flow.removeStep")}
          </Button>
        </div>
      )}
    </div>
  );
}

const nameOf = ({ steps }: Definition, id: string) => steps.find((step) => step.id === id)?.name ?? "";

/** A line between two steps. */
export function LineForm(props: FormProps & { line: FlowLine }) {
  const { definition, line, disabled, onChange } = props;
  const t = useTexts();
  const from = line.from === START ? t("flow.start") : nameOf(definition, line.from);
  return (
    <div className="p-stack">
      <p className="p-muted">{t("flow.lineNote", { from, to: nameOf(definition, line.to) })}</p>
      <WayFields {...props} />
      {!disabled && (
        <div className="p-row">
          <Button small variant="ghost" purpose="remove" onClick={() => onChange(withoutLine(definition, line.id))}>
            {t("flow.removeLine")}
          </Button>
        </div>
      )}
    </div>
  );
}

type Test = Rule["test"] | "otherwise";

/** When a decision or an approval goes along a line; nothing for lines from other steps. */
function WayFields({ definition, line, disabled, problems, onChange }: FormProps & { line: FlowLine }) {
  const t = useTexts();
  const word = problemText(t);
  const from = definition.steps.find(({ id }) => id === line.from);
  const update = (change: Partial<FlowLine>) => onChange(withLine(definition, { ...line, ...change }));
  const problem = problems.find(({ at }) => at === line.id);
  const error = problem && word(problem);

  if (from?.kind === "approval") {
    return (
      <Field label={t("flow.outcome")}>
        {(control) => (
          <Select
            {...control}
            disabled={disabled}
            value={line.outcome ?? "approved"}
            onChange={({ target }) => update({ outcome: target.value as "approved" | "returned" })}
          >
            <option value="approved">{t("flow.approved")}</option>
            <option value="returned">{t("flow.returned")}</option>
          </Select>
        )}
      </Field>
    );
  }
  if (from?.kind !== "decision") return null;
  if (from.by === "agent") {
    return (
      <Field label={t("flow.wayName")} error={error}>
        {(control) => (
          <Input
            {...control}
            disabled={disabled}
            maxLength={80}
            value={line.name ?? ""}
            onChange={({ target }) => update({ name: target.value })}
          />
        )}
      </Field>
    );
  }
  const { rule } = line;
  const choose = (test: Test) => {
    if (test === "otherwise") return update({ rule: null });
    if (test === "round") return update({ rule: { test, at_least: 2 } });
    update({ rule: { test, text: rule && "text" in rule ? rule.text : "", step: null } });
  };
  return (
    <>
      <Field label={t("flow.condition")}>
        {(control) => (
          <Select
            {...control}
            disabled={disabled}
            value={rule?.test ?? "otherwise"}
            onChange={({ target }) => choose(target.value as Test)}
          >
            {(["contains", "lacks", "round", "otherwise"] as const).map((test) => (
              <option key={test} value={test}>
                {t(`flow.${test}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {rule?.test === "round" && (
        <Field label={t("flow.ruleRound")}>
          {(control) => (
            <Input
              {...control}
              type="number"
              min={1}
              max={definition.max_rounds}
              disabled={disabled}
              value={rule.at_least}
              onChange={({ target }) =>
                update({ rule: { test: "round", at_least: Math.max(1, Math.round(target.valueAsNumber || 1)) } })
              }
            />
          )}
        </Field>
      )}
      {rule && rule.test !== "round" && (
        <>
          <Field label={t("flow.ruleText")} error={error}>
            {(control) => (
              <Input
                {...control}
                disabled={disabled}
                value={rule.text}
                onChange={({ target }) => update({ rule: { ...rule, text: target.value } })}
              />
            )}
          </Field>
          <Field label={t("flow.ruleIn")}>
            {(control) => (
              <Select
                {...control}
                disabled={disabled}
                value={rule.step ?? ""}
                onChange={({ target }) => update({ rule: { ...rule, step: target.value || null } })}
              >
                <option value="">{t("flow.ruleIncoming")}</option>
                {definition.steps
                  .filter(({ id }) => id !== from.id)
                  .map(({ id, name }) => (
                    <option key={id} value={id}>
                      {t("flow.ruleStep", { name })}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
        </>
      )}
    </>
  );
}

/** Counts when the field is left: texts that name the step follow, and half a name could be that of another. */
function NameField(props: {
  name: string;
  others: readonly FlowStep[];
  disabled: boolean;
  onName: (name: string) => void;
}) {
  const { name, others, disabled, onName } = props;
  const t = useTexts();
  const [text, setText] = useState(name);
  useEffect(() => setText(name), [name]);
  const wanted = text.trim();
  const isBad = wanted === "" || /[{}\n]/.test(wanted);
  const isTaken = !isBad && (wanted.toLowerCase() === INPUT || freeName(others, wanted) !== wanted);
  const finish = () => {
    if (isBad || isTaken) setText(name);
    else if (wanted !== name) onName(wanted);
  };
  return (
    <Field
      label={t("flow.stepName")}
      hint={t("flow.stepNameHint", { example: placeholder(name) })}
      error={isBad ? t("flow.problem.bad_name") : isTaken ? t("flow.problem.same_name") : undefined}
    >
      {(control) => (
        <Input
          {...control}
          disabled={disabled}
          maxLength={80}
          value={text}
          onChange={({ target }) => setText(target.value)}
          onBlur={finish}
          onKeyDown={(event) => event.key === "Enter" && finish()}
        />
      )}
    </Field>
  );
}

/** A text that can insert the results of other steps. */
function TextField(props: {
  label: string;
  hint: string;
  error?: string;
  disabled: boolean;
  value: string;
  /** Of the other steps. */
  names: string[];
  onChange: (value: string) => void;
}): ReactNode {
  const { label, hint, error, disabled, value, names, onChange } = props;
  const t = useTexts();
  const wrapper = useRef<HTMLDivElement>(null);
  const label2 = useId();
  const insert = (name: string) => {
    const field = wrapper.current?.querySelector("textarea");
    const [from, to] = [field?.selectionStart ?? value.length, field?.selectionEnd ?? value.length];
    const text = placeholder(name);
    onChange(value.slice(0, from) + text + value.slice(to));
    // After React has written the new text.
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(from + text.length, from + text.length);
    });
  };
  return (
    <div className="p-stack p-stack--close" ref={wrapper}>
      <Field label={label} hint={hint} error={error}>
        {(control) => (
          <Textarea
            {...control}
            rows={6}
            maxLength={20000}
            disabled={disabled}
            value={value}
            onChange={({ target }) => onChange(target.value)}
          />
        )}
      </Field>
      {!disabled && (
        <div className="p-row p-insert" role="group" aria-labelledby={label2}>
          <span className="p-muted" id={label2}>
            {t("flow.insert")}
          </span>
          {[INPUT, ...names].map((name) => (
            <Button key={name} small onClick={() => insert(name)}>
              {name === INPUT ? t("flow.input") : name}
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
