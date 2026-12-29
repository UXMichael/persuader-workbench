// How a portfolio, programme or project is shown: its state as a badge, its way as steps, and tables of them.
import { Badge, DataTable, StepBar, Stepper, TextLink, type BadgeProps, type Column } from "@uxmichael/glut";
import { CANDIDATE, PHASES, type Status, type Unit, type UnitKind, type UnitSummary } from "../api.ts";
import { useProjects } from "../context.tsx";
import { MARKS } from "../kinds.tsx";
import { useTexts } from "../texts.ts";

export const isCandidate = (status: Status) => (CANDIDATE as readonly Status[]).includes(status);
export const isOver = (status: Status) => ["ended", "terminated", "rejected"].includes(status);

/** The address of its page. */
export const pathOf = ({ kind, id }: { kind: UnitKind; id: string }) =>
  kind === "project" ? `/projects/${id}` : `/portfolios/${id}`;

/** A project runs for months, so it has the triangle; the turning ring is for what works at this moment. */
const STATES: Record<Status, Pick<BadgeProps, "state" | "tone">> = {
  identified: { state: "planned" },
  evaluated: { state: "planned" },
  prioritised: { state: "planned" },
  approved: { state: "planned", tone: "info" },
  running: { state: "started" },
  suspended: { state: "paused" },
  ended: { state: "done" },
  terminated: { state: "failed" },
  rejected: { state: "failed" },
};

export function StatusBadge({ status }: { status: Status }) {
  const t = useTexts();
  return <Badge {...STATES[status]}>{t(`units.state.${status}`)}</Badge>;
}

/** How far it is: a candidate on its way to the approval, everything else in its phases. */
export function Progress({ unit }: { unit: Pick<Unit, "status" | "phase"> }) {
  const t = useTexts();
  const { status, phase } = unit;
  const steps = isCandidate(status)
    ? CANDIDATE.map((status) => t(`units.state.${status}`))
    : PHASES.map((phase) => t(`units.phase.${phase}`));
  const current = isCandidate(status)
    ? (CANDIDATE as readonly Status[]).indexOf(status)
    : status === "ended"
      ? steps.length
      : PHASES.indexOf(phase);
  return <Stepper steps={steps} current={current} onSelect={() => {}} disabled />;
}

/** In which phase it is, for a card; nothing for a candidate and what was stopped. */
export function PhaseBar({ unit }: { unit: Pick<Unit, "status" | "phase"> }) {
  const t = useTexts();
  const { status, phase } = unit;
  if (!["running", "suspended", "ended"].includes(status)) return null;
  const current = PHASES.indexOf(phase);
  return (
    <StepBar
      label={
        status === "ended"
          ? t("units.state.ended")
          : t("units.phaseOf", { phase: t(`units.phase.${phase}`), number: current + 1, all: PHASES.length })
      }
      steps={PHASES.length}
      current={status === "ended" ? PHASES.length : current}
    />
  );
}

/** How a link to a unit looks. */
export const linkOf = (kind: UnitKind) => ({ accent: MARKS[kind].accent, icon: MARKS[kind].icon });

/** Programmes with their projects below them, the most important first. */
export function inOrder(units: UnitSummary[]): { unit: UnitSummary; inside: boolean }[] {
  const rank = ({ status, priority }: UnitSummary) => (isOver(status) ? 2000 : (priority ?? 1000));
  const sorted = [...units].sort((one, other) => rank(one) - rank(other) || one.name.localeCompare(other.name));
  const isInside = (unit: UnitSummary) => units.some(({ id }) => id === unit.parent_id);
  return sorted
    .filter((unit) => !isInside(unit))
    .flatMap((unit) => [
      { unit, inside: false },
      ...sorted.filter(({ parent_id }) => parent_id === unit.id).map((unit) => ({ unit, inside: true })),
    ]);
}

/** Programmes and projects with the state of each. */
export function UnitTable({ label, units }: { label: string; units: UnitSummary[] }) {
  const { navigate } = useProjects();
  const t = useTexts();
  type Row = ReturnType<typeof inOrder>[number];
  const columns: Column<Row>[] = [
    {
      key: "name",
      header: t("name"),
      cell: ({ unit, inside }) => (
        <span className={inside ? "p-inside" : undefined}>
          <TextLink {...linkOf(unit.kind)} onClick={() => navigate(pathOf(unit))}>
            {unit.name}
          </TextLink>
        </span>
      ),
    },
    { key: "kind", header: t("units.kindLabel"), cell: ({ unit }) => t(`units.kind.${unit.kind}`) },
    { key: "status", header: t("units.status"), cell: ({ unit }) => <StatusBadge status={unit.status} /> },
    {
      key: "phase",
      header: t("units.phaseLabel"),
      cell: ({ unit }) =>
        unit.status === "running" || unit.status === "suspended" ? t(`units.phase.${unit.phase}`) : "–",
    },
    { key: "priority", header: t("units.priority"), numeric: true, cell: ({ unit }) => unit.priority ?? "–" },
    {
      key: "items",
      header: t("units.workItems"),
      numeric: true,
      cell: ({ unit: { open, done } }) =>
        open + done > 0 ? t("units.doneOf", { done, all: open + done }) : "–",
    },
  ];
  return (
    <div className="p-scroll">
      <DataTable label={label} columns={columns} rows={inOrder(units)} rowKey={({ unit }) => unit.id} />
    </div>
  );
}
