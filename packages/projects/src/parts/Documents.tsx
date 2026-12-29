import { Badge, Button, Entry, EntryList, type BadgeProps } from "@uxmichael/glut";
import { PHASES, type Artefact, type DocumentState, type UnitDetails } from "../api.ts";
import { useArtefacts } from "../artefacts.ts";
import { useProjects } from "../context.tsx";
import { useTexts } from "../texts.ts";
import { abbreviation } from "./Roles.tsx";
import { pathOf } from "./unit.tsx";

const STATES: Record<DocumentState, Pick<BadgeProps, "state" | "outline">> = {
  draft: { outline: true },
  submitted: { state: "started" },
  approved: { state: "done" },
  waived: { outline: true },
};

export function DocumentBadges({ artefact }: { artefact: Artefact }) {
  const t = useTexts();
  const { document, log, required } = artefact;
  return (
    <>
      {required && <Badge outline>{t("documents.required")}</Badge>}
      {log ? (
        <Badge outline>{t("documents.log")}</Badge>
      ) : (
        document && <Badge {...STATES[document.state]}>{t(`documents.state.${document.state}`)}</Badge>
      )}
    </>
  );
}

/** The documents of PM² for a unit, by the phase in which they are written. */
export function Documents({ unit }: { unit: UnitDetails }) {
  const { navigate } = useProjects();
  const t = useTexts();
  const text = useArtefacts();
  const groups = [...PHASES, null]
    .map((phase) => ({ phase, documents: unit.documents.filter((document) => document.phase === phase) }))
    .filter(({ documents }) => documents.length > 0);
  return (
    <div className="p-stack">
      <p className="p-muted">{t("documents.subtitle")}</p>
      {groups.map(({ phase, documents }) => {
        const title = phase ? t(`units.phase.${phase}`) : t("documents.always");
        return (
          <section key={phase} className="p-stack">
            {groups.length > 1 && <h3 className="p-title">{title}</h3>}
            <EntryList aria-label={title}>
              {documents.map((artefact) => {
                const { title, purpose } = text(artefact.artefact);
                const roles = (key: "responsible" | "accountable") => artefact[key].map(abbreviation).join(", ");
                return (
                  <Entry
                    key={artefact.artefact}
                    title={title}
                    badges={<DocumentBadges artefact={artefact} />}
                    description={purpose}
                    actions={
                      <Button
                        small
                        aria-label={`${t("steps.open")}: ${title}`}
                        onClick={() => navigate(`${pathOf(unit)}/documents/${artefact.artefact}`)}
                      >
                        {t("steps.open")}
                      </Button>
                    }
                  >
                    <span className="p-muted">
                      {[
                        t("documents.writes", { roles: roles("responsible") }),
                        ...(artefact.log ? [] : [t("documents.approves", { roles: roles("accountable") })]),
                        ...(artefact.document ? [] : [t("documents.notStarted")]),
                      ].join(" · ")}
                    </span>
                  </Entry>
                );
              })}
            </EntryList>
          </section>
        );
      })}
    </div>
  );
}
