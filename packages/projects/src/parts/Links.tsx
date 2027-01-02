import { Badge, Button, Field, TextLink, Typeahead } from "@uxmichael/glut";
import type { ItemRef, LinkedItem, OpenBoard } from "../api.ts";
import { useTexts } from "../texts.ts";
import { LANE_TONES } from "./tones.ts";

const keyOf = ({ board_id, number }: ItemRef) => `${board_id} ${number}`;

/** The predecessors or successors of a work item, and a field that finds more by their number, title or board. */
export function Links(props: {
  label: string;
  hint: string;
  error?: string;
  board: OpenBoard;
  value: ItemRef[];
  /** Where the titles come from. */
  known: LinkedItem[];
  /** What cannot be added. */
  taken: ItemRef[];
  onChange: (value: ItemRef[]) => void;
  onOpen: (item: ItemRef) => void;
}) {
  const { label, hint, error, board, value, known, taken, onChange, onOpen } = props;
  const t = useTexts();
  const items = new Map(known.map((item) => [keyOf(item), item]));
  const used = new Set(taken.map(keyOf));
  const free = board.candidates!.filter((item) => !used.has(keyOf(item)));
  const titleOf = (item: ItemRef) => `#${item.number} ${items.get(keyOf(item))?.title ?? ""}`.trim();
  return (
    <div className="p-links">
      <Field label={label} hint={hint} error={error}>
        {(control) => (
          <Typeahead
            id={control.id}
            describedBy={control["aria-describedby"]}
            invalid={error !== undefined}
            disabled={!board.work}
            placeholder={t("items.addLink")}
            options={free.map((item) => ({ value: keyOf(item), label: titleOf(item), detail: item.board }))}
            value=""
            onChange={(key) => {
              const added = free.find((item) => keyOf(item) === key);
              if (added) onChange([...value, { board_id: added.board_id, number: added.number }]);
            }}
          />
        )}
      </Field>
      {value.length > 0 && (
        <ul className="p-link-list" aria-label={label}>
          {value.map((link) => {
            const item = items.get(keyOf(link));
            return (
              <li key={keyOf(link)}>
                <TextLink onClick={() => onOpen(link)}>{titleOf(link)}</TextLink>
                {item && item.board_id !== board.id && <span className="p-muted">{item.board}</span>}
                {item && (
                  <Badge size="sm" tone={LANE_TONES[item.lane]}>
                    {t(`boards.lane.${item.lane}`)}
                  </Badge>
                )}
                {board.work && (
                  <Button
                    small
                    variant="ghost"
                    purpose="remove"
                    aria-label={t("items.removeLink", { title: titleOf(link) })}
                    onClick={() => onChange(value.filter((other) => other !== link))}
                  >
                    {t("teams.remove")}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
