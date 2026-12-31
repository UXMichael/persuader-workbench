// What an agent of a workflow wants to create in its project, worded for the question to the user. The tools are in
// tools.rs of the crate persuader-runs. Whatever does not have exactly their form is shown as it is, so nothing is left out.
import { Badge, Entry, EntryList } from "@uxmichael/glut";
import type { ReactNode } from "react";
import { PRIORITIES, type Priority } from "../api.ts";
import { ITEM_MARKS, MARKS } from "../kinds.tsx";
import { useTexts } from "../texts.ts";
import { visible, visibleFile } from "../visible.ts";

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const LANES = ["backlog", "ready", "in_progress", "review"] as const;
type Lane = (typeof LANES)[number];
type ItemKind = keyof typeof ITEM_MARKS;
const ITEM_KEYS = ["title", "description", "kind", "milestone", "lane", "priority", "agent"] as const;

/** The texts of an object that has no other values and only these keys, or null. */
function textsOf<K extends string>(value: unknown, keys: readonly K[]): Partial<Record<K, string>> | null {
  if (!isObject(value)) return null;
  const isFine = Object.entries(value).every(([key, text]) => keys.includes(key as K) && typeof text === "string");
  return isFine ? (value as Partial<Record<K, string>>) : null;
}

/** Those of a list in which each has its name; null when one is not as expected. */
function allOf<K extends string, N extends K>(list: unknown, keys: readonly K[], name: N) {
  if (!Array.isArray(list) || list.length === 0) return null;
  const all = list.map((entry) => textsOf(entry, keys));
  return all.every((entry) => entry?.[name]) ? (all as (Partial<Record<K, string>> & Record<N, string>)[]) : null;
}

export interface Proposal {
  title: string;
  /** The whole of it, when the title does not say it all. */
  list?: ReactNode;
}

/** Null when the question is about something else. */
export function useProposal({ title, input }: { title: string; input?: unknown }): Proposal | null {
  const t = useTexts();
  if (!isObject(input)) return null;
  // As persuader words it, `src/acp/mod.rs`.
  const tool = title.replace(/^Tool call: /, "");
  const count = Object.keys(input).length;
  const written = (text: string | undefined) => text && <p className="p-written">{visibleFile(text)}</p>;

  if (tool === "project/create_board" && count === 1 && typeof input.name === "string") {
    return { title: t("proposal.board", { name: visible(input.name) }) };
  }
  if (tool === "project/create_milestones" && count === 1) {
    const milestones = allOf(input.milestones, ["name", "description", "due"], "name");
    if (!milestones) return null;
    return {
      title: t("proposal.milestones", { count: milestones.length }),
      list: (
        <EntryList aria-label={t("proposal.list")}>
          {milestones.map(({ name, description, due }, index) => (
            <Entry
              key={index}
              kind={MARKS.milestone}
              title={visible(name)}
              badges={<Badge outline>{due ? visible(due) : t("proposal.noDue")}</Badge>}
            >
              {written(description)}
            </Entry>
          ))}
        </EntryList>
      ),
    };
  }
  if (tool === "project/create_items" && count === 2 && typeof input.board === "string") {
    const items = allOf(input.items, ITEM_KEYS, "title");
    const isKnown = items?.every(
      ({ kind = "user_story", lane = "backlog", priority }) =>
        Object.hasOwn(ITEM_MARKS, kind) &&
        LANES.includes(lane as Lane) &&
        (priority === undefined || PRIORITIES.includes(priority as Priority)),
    );
    if (!items || !isKnown) return null;
    return {
      title: t("proposal.items", { count: items.length, board: visible(input.board) }),
      list: (
        <EntryList aria-label={t("proposal.list")}>
          {items.map(({ title, description, kind = "user_story", milestone, lane = "backlog", priority, agent }, index) => (
            <Entry
              key={index}
              kind={ITEM_MARKS[kind as ItemKind]}
              title={visible(title)}
              badges={
                <>
                  <Badge outline>{t(`boards.kind.${kind as ItemKind}`)}</Badge>
                  {lane !== "backlog" && <Badge outline>{t(`boards.lane.${lane as Lane}`)}</Badge>}
                  {priority && <Badge outline>{t(`boards.priority.${priority as Priority}`)}</Badge>}
                  {agent && <Badge outline>{t("proposal.forAgent", { name: visible(agent) })}</Badge>}
                  {milestone && <Badge outline>{visible(milestone)}</Badge>}
                </>
              }
            >
              {written(description)}
            </Entry>
          ))}
        </EntryList>
      ),
    };
  }
  return null;
}
