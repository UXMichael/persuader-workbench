import { Badge, Checkbox, DataTable, Notice, type Column } from "@uxmichael/glut";
import { useState } from "react";
import { useProjects } from "../context.tsx";
import { useFailureText } from "../hooks.ts";
import { KIND_TONES, LANE_TONES } from "../parts/tones.ts";
import { useDates, useTexts } from "../texts.ts";
import { useOwnItems, type OwnItem } from "../work.ts";

/** All work items that are assigned to the user. The application puts a title around it. */
export function TodoPage() {
  const { navigate } = useProjects();
  const t = useTexts();
  const formatDate = useDates();
  const word = useFailureText();
  const [done, setDone] = useState(false);
  const { value, error } = useOwnItems(done);

  const columns: Column<OwnItem>[] = [
    {
      key: "title",
      header: t("items.title"),
      cell: ({ item, board }) => (
        <button type="button" className="p-link" onClick={() => navigate(`/boards/${board.id}/items/${item.number}`)}>
          {item.title}
        </button>
      ),
    },
    {
      key: "kind",
      header: t("items.kind"),
      cell: ({ item }) => <Badge tone={KIND_TONES[item.kind]}>{t(`boards.kind.${item.kind}`)}</Badge>,
    },
    {
      key: "lane",
      header: t("items.lane"),
      cell: ({ item }) => <Badge tone={LANE_TONES[item.lane]}>{t(`boards.lane.${item.lane}`)}</Badge>,
    },
    {
      key: "board",
      header: t("todo.board"),
      cell: ({ project, board, item }) => `${project.name} · ${board.name} #${item.number}`,
    },
    { key: "changed", header: t("todo.changed"), cell: ({ item }) => formatDate(item.updated_at) },
  ];

  return (
    <div className="p-stack">
      <div className="p-row p-spread">
        <p className="p-muted">{t("todo.subtitle")}</p>
        <Checkbox checked={done} onChange={({ target }) => setDone(target.checked)}>
          {t("todo.showDone")}
        </Checkbox>
      </div>
      {error && <Notice kind="danger" title={word(error)} />}
      {!value && !error && <p className="p-muted">{t("loading")}</p>}
      {value?.items.length === 0 && (
        <Notice kind="ok" title={t("todo.none")}>
          <p>{t("todo.noneHint")}</p>
        </Notice>
      )}
      {!!value?.items.length && (
        <div className="p-scroll">
          <DataTable
            label={t("todo.title")}
            columns={columns}
            rows={value.items}
            rowKey={({ board, item }) => `${board.id} ${item.number}`}
          />
        </div>
      )}
    </div>
  );
}
