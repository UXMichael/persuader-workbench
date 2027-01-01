import { Button, Entry, EntryList, Notice } from "@uxmichael/glut";
import { useState } from "react";
import type { LocalRun, RunControl } from "../context.tsx";
import { useAction, useFailureText } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { useDates, useTexts } from "../texts.ts";
import { isRunOver, type Run } from "../workflows.ts";
import { RunStateBadge, useRunnerProblem } from "./flow.tsx";
import { Question } from "./Question.tsx";

export interface ListedRun {
  run: Run & Partial<Omit<LocalRun, keyof Run>>;
  /** The name of the workflow. */
  name: string;
  /** Where it belongs, such as its project. */
  place?: string;
  /** Shows the run; without it there is nothing to open. */
  onOpen?: () => void;
  /** Instead of the `tool` of the list; what is missing is not offered. */
  control?: Partial<RunControl>;
}

export interface RunListProps {
  label: string;
  runs: readonly ListedRun[];
  /** Pauses, continues and ends the runs. */
  tool?: RunControl;
}

/** Runs of any workflows. It needs only the language around it, no `ProjectsProvider`. */
export const RunList = ({ label, runs, tool }: RunListProps) => (
  <EntryList aria-label={label}>
    {runs.map((listed) => (
      <RunEntry key={listed.run.id} {...listed} tool={tool} />
    ))}
  </EntryList>
);

/** The steps at which a run is, those inside of others included. */
const current = ({ records = [] }: ListedRun["run"]) =>
  records.filter(
    ({ state, step }) =>
      (state === "running" || state === "waiting") &&
      // The one around it says less.
      !records.some((other) => other.state === state && other.step.startsWith(`${step}:`)),
  );

function RunEntry({ run, name, place, onOpen, tool, control = tool }: ListedRun & Pick<RunListProps, "tool">) {
  const { id, state } = run;
  const t = useTexts();
  const word = useFailureText();
  const formatDate = useDates();
  const wordProblem = useRunnerProblem();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { failure, run: act } = useAction();
  const perform = async (action: (run: string) => Promise<void>) => {
    setAsking(false);
    setBusy(true);
    await act(() => action(id));
    setBusy(false);
  };
  const named = (action: string) => `${action}: ${name}, ${formatDate(run.started_at)}`;
  const isOver = isRunOver(state);
  const steps = isOver ? [] : current(run).map((record) => record.name);
  const failed = state === "failed" ? run.records?.findLast((record) => record.state === "failed") : undefined;
  const problem = isOver ? undefined : (run.problem ?? (wordProblem(run) || failed?.message));
  const isAsking = asking && !isOver;
  return (
    <Entry
      kind={MARKS.workflow}
      title={name}
      meta={formatDate(run.started_at)}
      badges={<RunStateBadge run={run} asks={!!run.asks?.length} />}
      description={[place, run.user, run.runner?.scheduled && t("schedules.started"), steps.length > 0 && t("runs.at", { steps: [...new Set(steps)].join(", ") })]
        .filter(Boolean)
        .join(" · ")}
      actions={
        <>
          {control && !isOver && (
            <>
              {control.cancel && <Button
                small
                variant="ghost"
                purpose="remove"
                disabled={busy}
                aria-label={named(t("runs.cancel"))}
                onClick={() => setAsking(true)}
              >
                {t("runs.cancel")}
              </Button>}
              {state === "running" && control.pause && (
                <Button small disabled={busy} aria-label={named(t("runs.pause"))} onClick={() => void perform(control.pause!)}>
                  {t("runs.pause")}
                </Button>
              )}
              {(state === "paused" || state === "failed") && control.resume && (
                <Button
                  small
                  purpose="start"
                  disabled={busy}
                  aria-label={named(t("runs.resume"))}
                  onClick={() => void perform(control.resume!)}
                >
                  {t("runs.resume")}
                </Button>
              )}
            </>
          )}
          {onOpen && (
            <Button small aria-label={named(t("runs.open"))} onClick={onOpen}>
              {t("runs.open")}
            </Button>
          )}
        </>
      }
    >
      {(run.task || problem || failure || isAsking) && (
        <div className="p-stack">
          {run.task && <p className="p-muted p-one-line">{run.task}</p>}
          {problem && <Notice kind="warn" title={problem} />}
          {failure && <Notice kind="danger" title={failure.code === "internal" ? failure.message : word(failure)} />}
          {isAsking && control?.cancel && (
            <Question
              title={t("runs.cancelQuestion")}
              note={t("runs.cancelNote")}
              yes={t("runs.cancel")}
              onYes={() => void perform(control.cancel!)}
              onNo={() => setAsking(false)}
            />
          )}
        </div>
      )}
    </Entry>
  );
}
