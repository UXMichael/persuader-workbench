import { Badge, Button, Disclosure, Notice, Panel, PlusIcon, Stat, StatGroup, TextLink } from "@uxmichael/glut";
import { useState } from "react";
import { ORGANISATION, type UnitKind, type UnitSummary } from "../api.ts";
import { useProjects } from "../context.tsx";
import { useFailureText, useLoaded } from "../hooks.ts";
import { MARKS } from "../kinds.tsx";
import { useNews } from "../news.ts";
import { Roles } from "../parts/Roles.tsx";
import { isCandidate, linkOf, pathOf, UnitTable } from "../parts/unit.tsx";
import { UnitForm } from "../parts/UnitForm.tsx";
import { useTexts } from "../texts.ts";

/** What is in a portfolio, also in its programmes. */
export function within(units: UnitSummary[], id: string): UnitSummary[] {
  const direct = units.filter(({ parent_id }) => parent_id === id);
  return direct.flatMap((unit) => [unit, ...within(units, unit.id)]);
}

/** All portfolios with what is in them, and the roles that count everywhere. */
export function PortfoliosPage() {
  const { api, navigate } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const { value: overview, error, reload } = useLoaded(api.getOverview);
  useNews(reload);
  const [creating, setCreating] = useState<UnitKind | null>(null);

  if (!overview) return error ? <Notice kind="danger" title={word(error)} /> : null;
  const { units, organisation } = overview;
  const portfolios = units.filter(({ kind }) => kind === "portfolio");
  const work = units.filter(({ kind }) => kind !== "portfolio");
  const inPortfolios = new Set(portfolios.flatMap(({ id }) => within(units, id)));
  const standalone = work.filter((unit) => !inPortfolios.has(unit));
  // Some may be in a portfolio that the user cannot open.
  const rest = standalone.some(({ parent_id }) => parent_id !== null) ? t("units.others") : t("units.standalone");
  const count = (test: (unit: UnitSummary) => boolean) => work.filter(test).length;

  return (
    <div className="p-page">
      <Panel
        kind={MARKS.portfolio}
        title={t("units.title")}
        subtitle={t("units.subtitle")}
        actions={
          <div className="p-row">
            {(overview.create_programme || overview.create_programme_in.length > 0) && (
              <Button purpose="start" icon={<PlusIcon />} onClick={() => setCreating("programme")}>{t("units.newProgramme")}</Button>
            )}
            {overview.create_portfolio && (
              <Button variant="primary" purpose="start" icon={<PlusIcon />} onClick={() => setCreating("portfolio")}>
                {t("units.newPortfolio")}
              </Button>
            )}
          </div>
        }
      >
        <div className="p-stack">
          {error && <Notice kind="danger" title={word(error)} />}
          {units.length > 0 && (
            <StatGroup>
              <Stat small label={t("units.portfolios")} value={portfolios.length} />
              <Stat small label={t("units.running")} value={count(({ status }) => status === "running")} />
              <Stat small label={t("units.candidates")} value={count(({ status }) => isCandidate(status))} />
              <Stat small label={t("units.suspended")} value={count(({ status }) => status === "suspended")} />
            </StatGroup>
          )}
          {portfolios.length === 0 && (units.length === 0 || overview.create_portfolio) && (
            <Notice kind="info" title={t("units.none")}>
              <p className="p-muted">{overview.create_portfolio ? t("units.noneAdmin") : t("units.noneHint")}</p>
            </Notice>
          )}
        </div>
      </Panel>
      {portfolios.map((portfolio) => {
        const inside = within(units, portfolio.id);
        return (
          <Panel
            key={portfolio.id}
            small
            kind={MARKS.portfolio}
            title={
              <TextLink className="p-heading" accent={linkOf("portfolio").accent} onClick={() => navigate(pathOf(portfolio))}>
                {portfolio.name}
              </TextLink>
            }
            subtitle={portfolio.description}
            actions={<Badge outline>{inside.length}</Badge>}
          >
            {inside.length === 0 ? (
              <p className="p-muted">{t("units.empty")}</p>
            ) : (
              <UnitTable label={portfolio.name} units={inside} />
            )}
          </Panel>
        );
      })}
      {standalone.length > 0 && (
        <Panel small title={rest} actions={<Badge outline>{standalone.length}</Badge>}>
          <UnitTable label={rest} units={standalone} />
        </Panel>
      )}
      <Disclosure
        summary={t("roles.organisation")}
        // Where nothing is yet, these roles are the first thing to do.
        open={portfolios.length === 0 && organisation.assign.length > 0 ? true : undefined}
      >
        <div className="p-stack">
          <p className="p-muted">{t("roles.organisationHint")}</p>
          <Roles unit={ORGANISATION} kind="organisation" governance={organisation} onChanged={reload} />
        </div>
      </Disclosure>
      {creating && (
        <UnitForm
          key={creating}
          kind={creating}
          unit={null}
          parent={overview.create_programme ? null : overview.create_programme_in[0]}
          onClose={() => setCreating(null)}
          onDone={(id) => navigate(`/portfolios/${id}`)}
        />
      )}
    </div>
  );
}
