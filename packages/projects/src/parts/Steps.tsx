import { Button, Drawer, Entry, EntryList, Field, Input, Notice, Textarea } from "@uxmichael/glut";
import { useState, type FormEvent } from "react";
import { PHASES, type NextStep, type Step, type UnitDetails } from "../api.ts";
import { useArtefacts } from "../artefacts.ts";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText } from "../hooks.ts";
import { useTexts } from "../texts.ts";
import { isOver, pathOf, Progress } from "./unit.tsx";

/** They stop something, so they need a reason and stay in the background. */
const STOPPING: readonly Step[] = ["reject", "suspend", "terminate"];

/** Where a programme or project is, and what the user can decide about it. */
export function Steps({ unit, onChanged }: { unit: UnitDetails; onChanged: () => void }) {
  const t = useTexts();
  const [open, setOpen] = useState<NextStep | null>(null);
  const nameOf = (step: Step) =>
    step === "prioritise" && unit.status !== "evaluated" ? t("steps.changePriority") : t(`steps.name.${step}`);
  // The step that goes on is the first one; to change the priority is never more than a side matter.
  const main = unit.steps.find(
    ({ step }) => !STOPPING.includes(step) && !(step === "prioritise" && unit.status !== "evaluated"),
  );
  return (
    <div className="p-steps">
      <Progress unit={unit} />
      {unit.steps.length > 0 ? (
        <div className="p-row" role="group" aria-label={t("steps.next")}>
          {[...(main ? [main] : []), ...unit.steps.filter((next) => next !== main)].map((next) => (
            <Button
              key={next.step}
              small
              purpose={next === main ? "start" : STOPPING.includes(next.step) ? "remove" : undefined}
              variant={next === main ? "primary" : STOPPING.includes(next.step) ? "ghost" : undefined}
              onClick={() => setOpen(next)}
            >
              {nameOf(next.step)}
            </Button>
          ))}
        </div>
      ) : (
        <p className="p-muted">{isOver(unit.status) ? t("steps.over") : t("steps.none")}</p>
      )}
      {open && (
        <StepForm
          key={open.step}
          unit={unit}
          next={open}
          title={nameOf(open.step)}
          onClose={() => setOpen(null)}
          onDone={() => {
            setOpen(null);
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function StepForm(props: {
  unit: UnitDetails;
  next: NextStep;
  title: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { next, title, onClose, onDone } = props;
  // Where the unit was when the user decided. The page may know a newer state by now.
  const [unit] = useState(props.unit);
  const { step, missing } = next;
  const { api, navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const artefact = useArtefacts();
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState(String(unit.priority ?? ""));
  const [saving, setSaving] = useState(false);
  const { failure, run } = useAction();
  const needsReason = STOPPING.includes(step);
  const own = (path: string) => failure?.issues.find((issue) => issue.path === path)?.message;
  const isShown = own("note") || own("priority") || own("projects");
  const phase = PHASES.indexOf(unit.phase);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    if (await run(() => api.takeStep(unit, step, note, step === "prioritise" ? Number(priority) : null))) onDone();
    else setSaving(false);
  };

  return (
    <Drawer className="p-side" title={title} meta={unit.name} onClose={onClose}>
      <form className="p-stack" onSubmit={(event) => void save(event)}>
        {failure && !isShown && <Notice kind="danger" title={word(failure)} />}
        {own("projects") && <Notice kind="danger" title={t("steps.projects")} />}
        <p className="p-written">
          {t(`steps.about.${step}`, {
            from: t(`units.phase.${unit.phase}`),
            to: t(`units.phase.${PHASES[phase + 1] ?? unit.phase}`),
          })}
        </p>
        {missing.length > 0 ? (
          <>
            <Notice kind="warn" title={t("steps.missing")} />
            <EntryList aria-label={t("steps.missing")}>
              {missing.map((id) => (
                <Entry
                  key={id}
                  title={artefact(id).title}
                  description={artefact(id).purpose}
                  actions={
                    <Button
                      small
                      aria-label={`${t("steps.open")}: ${artefact(id).title}`}
                      onClick={() => navigate(`${pathOf(unit)}/documents/${id}`)}
                    >
                      {t("steps.open")}
                    </Button>
                  }
                />
              ))}
            </EntryList>
          </>
        ) : (
          <>
            {step === "prioritise" && (
              <Field label={t("steps.priority")} hint={t("steps.priorityHint")} error={own("priority")}>
                {(control) => (
                  <Input
                    {...control}
                    type="number"
                    required
                    autoFocus
                    min={1}
                    max={999}
                    value={priority}
                    onChange={({ target }) => setPriority(target.value)}
                  />
                )}
              </Field>
            )}
            <Field
              label={needsReason ? t("steps.reason") : t("steps.note")}
              hint={needsReason ? t("steps.reasonHint") : t("steps.noteHint")}
              error={own("note")}
            >
              {(control) => (
                <Textarea
                  {...control}
                  rows={4}
                  required={needsReason}
                  maxLength={20000}
                  value={note}
                  onChange={({ target }) => setNote(target.value)}
                />
              )}
            </Field>
            <div className="p-row p-row--end">
              <Button onClick={onClose}>{t("cancel")}</Button>
              <Button type="submit" variant={needsReason ? "danger" : "primary"} state={saving ? "loading" : undefined}>
                {saving ? t("saving") : title}
              </Button>
            </div>
          </>
        )}
      </form>
    </Drawer>
  );
}
