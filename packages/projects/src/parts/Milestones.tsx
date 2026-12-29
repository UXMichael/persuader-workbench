import {
  Badge,
  Button,
  Checkbox,
  Drawer,
  Field,
  Input,
  Notice,
  Panel,
  PlusIcon,
  Textarea,
  Timeline,
  TimelineEntry,
  type TimelineEntryProps,
} from "@uxmichael/glut";
import { useState, type FormEvent } from "react";
import type { Milestone, Project } from "../api.ts";
import { useProjects } from "../context.tsx";
import { useAction, useFailureText } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { useDays, useTexts } from "../texts.ts";
import { isAtField, NameFields } from "./NameFields.tsx";
import { Question } from "./Question.tsx";
import { WorkBar } from "./WorkBar.tsx";

/** Today where the user is, as in `2027-03-31`. */
function today(): string {
  const now = new Date();
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** What is to be reached in a project by when. Servers before version 0.21 have no milestones, then there is nothing. */
export function Milestones({ project, onChanged }: { project: Project; onChanged: () => void }) {
  const t = useTexts();
  const formatDay = useDays();
  const [open, setOpen] = useState<{ milestone: Milestone | null } | null>(null);
  const { milestones, work } = project;
  if (!milestones) return null;

  const isLate = ({ due, reached_at }: Milestone) => !reached_at && due !== null && due < today();
  const next = milestones.find(({ reached_at }) => !reached_at);
  const stateOf = (milestone: Milestone): Pick<TimelineEntryProps, "state" | "badge"> => {
    if (milestone.reached_at) return { state: "done", badge: <Badge state="done">{t("milestones.reached")}</Badge> };
    if (isLate(milestone)) return { state: "late", badge: <Badge state="failed">{t("milestones.late")}</Badge> };
    if (milestone === next) return { state: "current", badge: <Badge outline>{t("milestones.next")}</Badge> };
    return {};
  };
  const close = () => setOpen(null);
  return (
    <Panel
      small
      kind={MARKS.milestone}
      title={t("milestones.title")}
      subtitle={t("milestones.subtitle")}
      actions={
        work && (
          <Button small variant="primary" purpose="start" icon={<PlusIcon />} onClick={() => setOpen({ milestone: null })}>
            {t("milestones.new")}
          </Button>
        )
      }
    >
      {milestones.length === 0 && <p className="p-muted">{t("milestones.none")}</p>}
      <Timeline aria-label={t("milestones.title")}>
        {milestones.map((milestone) => (
          <TimelineEntry
            key={milestone.id}
            title={milestone.name}
            time={milestone.due ? formatDay(milestone.due) : t("milestones.noDue")}
            dateTime={milestone.due ?? undefined}
            {...stateOf(milestone)}
            description={milestone.description || undefined}
            onOpen={work ? () => setOpen({ milestone }) : undefined}
          >
            {milestone.open + milestone.done > 0 && <WorkBar work={milestone} />}
          </TimelineEntry>
        ))}
      </Timeline>
      {open && (
        <Drawer
          key={open.milestone?.id}
          className="p-side"
          title={open.milestone ? t("milestones.editTitle", { name: open.milestone.name }) : t("milestones.new")}
          onClose={close}
        >
          <MilestoneForm
            project={project.id}
            milestone={open.milestone}
            onDone={() => {
              close();
              onChanged();
            }}
          />
        </Drawer>
      )}
    </Panel>
  );
}

function MilestoneForm(props: { project: string; milestone: Milestone | null; onDone: () => void }) {
  const { project, onDone } = props;
  // The page goes on with the changes of others. Saving over them must fail instead of undoing them.
  const [milestone] = useState(props.milestone);
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const [name, setName] = useState(milestone?.name ?? "");
  const [description, setDescription] = useState(milestone?.description ?? "");
  const [due, setDue] = useState(milestone?.due ?? "");
  const [reached, setReached] = useState(!!milestone?.reached_at);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const { failure, run } = useAction();
  const own = (path: string) => failure?.issues.find((issue) => issue.path === path)?.message;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    const draft = { name, description, due: due || null, reached };
    const saved = await run(() =>
      milestone ? api.updateMilestone(milestone.id, milestone.version, draft) : api.createMilestone(project, draft),
    );
    if (saved) onDone();
    else setSaving(false);
  };
  return (
    <form className="p-stack" onSubmit={(event) => void save(event)}>
      {failure && !isAtField(failure) && <Notice kind="danger" title={word(failure)} />}
      <NameFields name={name} onName={setName} failure={failure} />
      <Field label={t("milestones.due")} hint={t("milestones.dueHint")} error={own("due")}>
        {(control) => (
          <Input {...control} type="date" value={due} onChange={({ target }) => setDue(target.value)} />
        )}
      </Field>
      <Field label={t("description")} error={own("description")}>
        {(control) => (
          <Textarea
            {...control}
            rows={5}
            placeholder={t("milestones.descriptionExample")}
            value={description}
            onChange={({ target }) => setDescription(target.value)}
          />
        )}
      </Field>
      {milestone && (
        <Checkbox checked={reached} onChange={({ target }) => setReached(target.checked)}>
          {t("milestones.isReached")}
        </Checkbox>
      )}
      {deleting && milestone && (
        <Question
          title={t("milestones.deleteQuestion", { name: milestone.name })}
          note={t("milestones.deleteNote")}
          yes={t("milestones.deleteAction")}
          onYes={() => {
            setDeleting(false);
            void run(async () => {
              await api.deleteMilestone(milestone.id);
              onDone();
            });
          }}
          onNo={() => setDeleting(false)}
        />
      )}
      <div className="p-row p-row--end">
        {milestone && !deleting && (
          <Button small variant="ghost" purpose="remove" onClick={() => setDeleting(true)}>
            {t("milestones.deleteAction")}
          </Button>
        )}
        <Button type="submit" variant="primary" state={saving ? "loading" : undefined}>
          {saving ? t("saving") : t("save")}
        </Button>
      </div>
    </form>
  );
}
