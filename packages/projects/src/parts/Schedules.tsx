import {
  Badge,
  Button,
  Entry,
  EntryList,
  Field,
  Input,
  Notice,
  PlusIcon,
  Textarea,
  Typeahead,
  WeekdayPicker,
  weekdayName,
} from "@uxmichael/glut";
import { useCallback, useContext, useMemo, useState } from "react";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText, useLoaded } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { LanguageContext, useDates, useTexts, type Key } from "../texts.ts";
import type { OpenWorkflow, ProjectWorkflows, Schedule } from "../workflows.ts";
import { Question } from "./Question.tsx";
import { PlaceNotes } from "./StartRun.tsx";

const PROBLEMS: Record<string, Key> = {
  busy: "schedules.problem.busy",
  no_runner: "schedules.problem.no_runner",
  rights: "schedules.problem.rights",
};

const WORKDAYS = [1, 2, 3, 4, 5];
const ownZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
/** All that the browser knows; older ones know no list. */
const zones = (chosen: string) => {
  const known = Intl.supportedValuesOf?.("timeZone") ?? [];
  return [...new Set([chosen, ownZone(), "UTC", ...known])].map((value) => ({ value, label: value.replaceAll("_", " ") }));
};

/** The days of a schedule, such as "Mon–Fri" or "Tue, Thu". */
function useDayNames() {
  const language = useContext(LanguageContext);
  const t = useTexts();
  return (days: readonly number[]) => {
    const name = (day: number) => weekdayName(day, "short", language);
    const [first, last] = [days[0], days.at(-1)];
    if (first === undefined || last === undefined) return "";
    if (days.length === 7) return t("schedules.daily");
    const isRow = days.length > 2 && last - first === days.length - 1;
    return isRow ? `${name(first)}–${name(last)}` : days.map(name).join(", ");
  };
}

export interface ListedSchedule {
  schedule: Schedule;
  /** The version of its workflow now. */
  version: number;
  /** Whether the user may work in the project, and whether they lead it. */
  work: boolean;
  manage: boolean;
  /** The name of the workflow; without it the time is the title. */
  name?: string;
  /** Its project. */
  place?: string;
  onOpen?: () => void;
  onEdit?: () => void;
}

/** Only whoever has made a schedule changes it, because its runs have their rights; leads can stop it. */
export const ScheduleList = ({ schedules, onChanged }: { schedules: readonly ListedSchedule[]; onChanged: () => void }) => {
  const t = useTexts();
  return (
    <EntryList aria-label={t("schedules.title")}>
      {schedules.map((listed) => (
        <ScheduleEntry key={listed.schedule.id} {...listed} onChanged={onChanged} />
      ))}
    </EntryList>
  );
};

function ScheduleEntry(props: ListedSchedule & { onChanged: () => void }) {
  const { schedule, version, work, manage, name, place, onOpen, onEdit, onChanged } = props;
  const { id, days, time, time_zone, next_at, user, task, problem, outdated } = schedule;
  const { api, me } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const formatDate = useDates();
  const dayNames = useDayNames();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const { failure, run } = useAction();
  const when = t("schedules.at", { days: dayNames(days), time });
  const isOwn = work && schedule.user_id === me.id;
  const canStop = isOwn || manage;
  const act = async (action: () => Promise<unknown>) => {
    setAsking(false);
    setBusy(true);
    // It may have changed in the meantime, so the page is loaded again after a failure, too.
    await run(() => action().finally(onChanged));
    setBusy(false);
  };
  const named = (action: string) => `${action}: ${[name, when].filter(Boolean).join(", ")}`;
  const known = PROBLEMS[problem];
  return (
    <Entry
      kind={MARKS.schedule}
      title={name ?? when}
      meta={name && when}
      badges={<Badge state={next_at ? "planned" : "paused"}>{t(next_at ? "schedules.planned" : "schedules.paused")}</Badge>}
      description={[
        place,
        t("schedules.by", { name: user }),
        next_at && t("schedules.next", { date: formatDate(next_at) }),
        time_zone !== ownZone() && t("schedules.zone", { zone: time_zone }),
      ]
        .filter(Boolean)
        .join(" · ")}
      actions={
        <>
          {canStop && (
            <Button
              small
              variant="ghost"
              purpose="remove"
              disabled={busy}
              aria-label={named(t("schedules.delete"))}
              onClick={() => setAsking(true)}
            >
              {t("schedules.delete")}
            </Button>
          )}
          {canStop && next_at && (
            <Button
              small
              disabled={busy}
              aria-label={named(t("schedules.pause"))}
              onClick={() => void act(() => api.controlSchedule(id, "pause"))}
            >
              {t("schedules.pause")}
            </Button>
          )}
          {isOwn && !next_at && (
            <Button
              small
              purpose="start"
              disabled={busy}
              aria-label={named(t("schedules.resume"))}
              onClick={() => void act(() => api.controlSchedule(id, "resume"))}
            >
              {t("schedules.resume")}
            </Button>
          )}
          {isOwn && onEdit && (
            <Button small disabled={busy} aria-label={named(t("schedules.edit"))} onClick={onEdit}>
              {t("schedules.edit")}
            </Button>
          )}
          {onOpen && (
            <Button small aria-label={named(t("schedules.open"))} onClick={onOpen}>
              {t("runs.open")}
            </Button>
          )}
        </>
      }
    >
      {(task || known || outdated || failure || asking) && (
        <div className="p-stack">
          {task && <p className="p-muted p-one-line">{task}</p>}
          {known && <Notice kind="warn" title={t(known, { name: user })} />}
          {outdated && (
            <Notice kind="info" title={t("schedules.outdated")}>
              <p>{isOwn ? t("schedules.outdatedOwn") : t("schedules.outdatedOther", { name: user })}</p>
              {/* Where the workflow can be seen, not in the list of all projects. */}
              {isOwn && onEdit && (
                <Button
                  small
                  disabled={busy}
                  onClick={() => void act(() => api.updateSchedule(id, { version, task, days, time, time_zone }))}
                >
                  {t("schedules.takeOver")}
                </Button>
              )}
            </Notice>
          )}
          {failure && <Notice kind="danger" title={word(failure)} />}
          {asking && (
            <Question
              title={t("schedules.deleteQuestion")}
              note={t("schedules.deleteNote")}
              yes={t("schedules.delete")}
              onYes={() => void act(() => api.deleteSchedule(id))}
              onNo={() => setAsking(false)}
            />
          )}
        </div>
      )}
    </Entry>
  );
}

export interface SchedulesProps {
  workflow: OpenWorkflow;
  /** Everything of its project. */
  all: ProjectWorkflows;
  /** Why no schedule can be made at the moment, such as changes that are not saved. */
  problem?: string;
  onChanged: () => void;
}

/** When a workflow starts by itself: its schedules, and a form for a new one. */
export function Schedules({ workflow, all, problem, onChanged }: SchedulesProps) {
  const { id, version, work, project } = workflow;
  const { api, me } = useProjects();
  const t = useTexts();
  const [open, setOpen] = useState<Schedule | "new" | null>(null);
  const schedules = (all.schedules ?? []).filter(({ workflow_id }) => workflow_id === id);
  const hasOthers = schedules.some(({ user_id }) => user_id !== me.id);
  const leads = useLoaded(
    useCallback(async () => hasOthers && (await api.getProject(project.id)).manage, [api, project.id, hasOthers]),
  );
  const close = () => {
    setOpen(null);
    onChanged();
  };
  if (open) {
    const schedule = open === "new" ? null : open;
    return (
      <ScheduleForm
        key={schedule?.id}
        workflow={workflow}
        all={all}
        schedule={schedule}
        onDone={close}
        onCancel={() => setOpen(null)}
      />
    );
  }
  return (
    <div className="p-stack">
      <p className="p-muted">{t("schedules.about")}</p>
      {schedules.length === 0 && <p className="p-muted">{t("schedules.none")}</p>}
      <ScheduleList
        schedules={schedules.map((schedule) => ({
          schedule,
          version,
          work,
          manage: !!leads.value,
          onEdit: () => setOpen(schedule),
        }))}
        onChanged={onChanged}
      />
      {work && !all.runners?.length && (
        <Notice kind="warn" title={t("schedules.noRunner")}>
          {t("schedules.noRunnerHint")}
        </Notice>
      )}
      {work && !!all.runners?.length && (
        <>
          {problem && <Notice kind="info" title={problem} />}
          <div className="p-row">
            <Button
              small
              variant="primary"
              purpose="start"
              icon={<PlusIcon />}
              disabled={problem !== undefined}
              onClick={() => setOpen("new")}
            >
              {t("schedules.new")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

interface ScheduleFormProps extends Pick<SchedulesProps, "workflow" | "all"> {
  /** Null for a new one. */
  schedule: Schedule | null;
  onDone: () => void;
  onCancel: () => void;
}

function ScheduleForm({ workflow, all, schedule, onDone, onCancel }: ScheduleFormProps) {
  const { api } = useProjects();
  const language = useContext(LanguageContext);
  const t = useTexts();
  const word = useFailureText();
  const [days, setDays] = useState<readonly number[]>(schedule?.days ?? WORKDAYS);
  const [time, setTime] = useState(schedule?.time ?? "08:00");
  const [zone, setZone] = useState(schedule?.time_zone ?? ownZone);
  const [task, setTask] = useState(schedule?.task ?? "");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const { failure, run } = useAction();
  const options = useMemo(() => zones(zone), [zone]);
  const isComplete = days.length > 0 && time !== "";
  const save = async () => {
    setTried(true);
    if (!isComplete) return;
    setSaving(true);
    const draft = { task, days: [...days], time, time_zone: zone };
    const isSaved = await run(() =>
      schedule
        ? // It keeps the workflow that it has: taking over a new one is a step of its own.
          api.updateSchedule(schedule.id, draft)
        : api.createSchedule(workflow.id, { ...draft, version: workflow.version }),
    );
    if (isSaved) onDone();
    else setSaving(false);
  };
  return (
    <form
      className="p-stack"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <h3 className="p-title">{t(schedule ? "schedules.editTitle" : "schedules.new")}</h3>
      <WeekdayPicker
        label={t("schedules.days")}
        language={language}
        value={days}
        error={tried && days.length === 0 ? t("schedules.noDays") : undefined}
        onChange={setDays}
      />
      <Field label={t("schedules.time")} error={tried && time === "" ? t("schedules.noTime") : undefined}>
        {(control) => (
          <Input {...control} type="time" required value={time} onChange={({ target }) => setTime(target.value)} />
        )}
      </Field>
      <Field label={t("schedules.timeZone")} hint={t("schedules.timeZoneHint")}>
        {({ id, "aria-describedby": describedBy }) => (
          <Typeahead id={id} describedBy={describedBy} options={options} value={zone} onChange={setZone} />
        )}
      </Field>
      <Field label={t("start.input")} hint={t("start.inputHint")}>
        {(control) => (
          <Textarea {...control} rows={4} maxLength={20000} value={task} onChange={({ target }) => setTask(target.value)} />
        )}
      </Field>
      {!schedule && <PlaceNotes workflow={workflow} all={all} runners={all.runners ?? []} own={false} />}
      {failure && <Notice kind="danger" title={word(failure)} />}
      <div className="p-row p-row--end">
        <Button disabled={saving} onClick={onCancel}>
          {t("cancel")}
        </Button>
        <Button type="submit" variant="primary" state={saving ? "loading" : undefined}>
          {t(saving ? "saving" : "save")}
        </Button>
      </div>
    </form>
  );
}
