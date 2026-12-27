import { Comment, CommentList, Notice } from "@uxmichael/glut";
import { useCallback } from "react";
import type { UnitDetails } from "../api.ts";
import { useArtefacts } from "../artefacts.ts";
import { useProjects } from "../context.tsx";
import { useFailureText, useLoaded } from "../hooks.ts";
import { useDates, useTexts } from "../texts.ts";

/** What was decided about a unit and its documents, the newest first. */
export function History({ unit }: { unit: UnitDetails }) {
  const { api } = useProjects();
  const t = useTexts();
  const word = useFailureText();
  const date = useDates();
  const artefact = useArtefacts();
  // Read again after every change of the unit.
  const { value: decisions, error } = useLoaded(useCallback(() => api.listDecisions(unit.id), [api, unit]));
  return (
    <div className="p-stack">
      {error && <Notice kind="danger" title={word(error)} />}
      {decisions?.length === 0 && <p className="p-muted">{t("history.none")}</p>}
      {!!decisions?.length && (
        <CommentList>
          {decisions.map((entry) => (
            <Comment
              key={entry.id}
              author={entry.user ?? t("documents.formerUser")}
              time={date(entry.created_at)}
              dateTime={entry.created_at}
            >
              <strong>
                {t(`history.decision.${entry.decision}`, {
                  phase: t(`units.phase.${entry.phase}`),
                  document: entry.artefact ? artefact(entry.artefact).title : "",
                })}
              </strong>
              {entry.note && <p className="p-written">{entry.note}</p>}
            </Comment>
          ))}
        </CommentList>
      )}
    </div>
  );
}
