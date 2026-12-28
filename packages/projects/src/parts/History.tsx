import { Comment, CommentList, Notice } from "@uxmichael/glut";
import { useCallback, useEffect } from "react";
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
  const {
    value: decisions,
    error,
    reload,
  } = useLoaded(useCallback(() => api.listDecisions(unit.id), [api, unit.id]));
  // `unit` is another object after every change.
  useEffect(reload, [reload, unit]);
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
