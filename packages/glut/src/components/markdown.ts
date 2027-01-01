// What the buttons of the `MarkdownEditor` do to a text, without the browser.

/** Replaces the text from `from` to `to` with `insert` and selects from `start` to `end` of the result. */
export interface TextEdit {
  from: number;
  to: number;
  insert: string;
  start: number;
  end: number;
}

export type MarkdownAction = "bold" | "italic" | "heading" | "list" | "numbers" | "tasks" | "quote" | "code" | "link";

/** Puts `mark` on both sides of the selection, or takes it away when it is there. */
function wrap(text: string, start: number, end: number, mark: string): TextEdit {
  const size = mark.length;
  const chosen = text.slice(start, end);
  if (text.slice(start - size, start) === mark && text.slice(end, end + size) === mark) {
    return { from: start - size, to: end + size, insert: chosen, start: start - size, end: end - size };
  }
  // Marks do not work next to spaces.
  const inner = chosen.trim();
  if (inner === "") return { from: start, to: end, insert: mark + chosen + mark, start: start + size, end: end + size };
  const from = start + chosen.indexOf(inner);
  return {
    from,
    to: from + inner.length,
    insert: mark + inner + mark,
    start: from + size,
    end: from + size + inner.length,
  };
}

/** How a line begins that is a heading, in a list or quoted. */
const BEGIN = /^(#{1,6} |[-*+] \[[ xX]\] |[-*+] |\d+[.)] |> ?)/;
const LINES = {
  heading: { has: /^#{1,6} /, begin: () => "## " },
  list: { has: /^[-*+] (?!\[[ xX]\] )/, begin: () => "- " },
  numbers: { has: /^\d+[.)] /, begin: (index: number) => `${index + 1}. ` },
  tasks: { has: /^[-*+] \[[ xX]\] /, begin: () => "- [ ] " },
  quote: { has: /^> ?/, begin: () => "> " },
};

/** Changes how all lines of the selection begin, or takes it away when they all begin so. */
function lines(text: string, start: number, end: number, kind: keyof typeof LINES): TextEdit {
  const { has, begin } = LINES[kind];
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const next = text.indexOf("\n", end);
  const to = next < 0 ? text.length : next;
  const all = text.slice(from, to).split("\n");
  // Empty lines between others stay empty, but an empty one alone begins something new.
  const counts = (line: string) => line.trim() !== "" || all.length === 1;
  const isOn = all.filter(counts).every((line) => has.test(line));
  let index = 0;
  const insert = all
    .map((line) => (!counts(line) ? line : isOn ? line.replace(has, "") : begin(index++) + line.replace(BEGIN, "")))
    .join("\n");
  const last = from + insert.length;
  return { from, to, insert, start: start === end ? last : from, end: last };
}

function code(text: string, start: number, end: number): TextEdit {
  const chosen = text.slice(start, end);
  if (!chosen.includes("\n")) return wrap(text, start, end, "`");
  const before = start === 0 || text[start - 1] === "\n" ? "```\n" : "\n```\n";
  const body = chosen.endsWith("\n") ? chosen : `${chosen}\n`;
  const after = text[end] === undefined || text[end] === "\n" || chosen.endsWith("\n") ? "" : "\n";
  const begin = start + before.length;
  const tail = chosen.endsWith("\n") && end < text.length ? "```\n" : "```";
  return { from: start, to: end, insert: before + body + tail + after, start: begin, end: begin + body.length - 1 };
}

const ADDRESS = "https://";

function link(text: string, start: number, end: number): TextEdit {
  const chosen = text.slice(start, end);
  const isAddress = /^https?:\/\/\S+$/.test(chosen);
  const insert = isAddress ? `[](${chosen})` : `[${chosen}](${ADDRESS})`;
  // What is still missing: the words, or the address.
  const at = isAddress || chosen === "" ? start + 1 : start + chosen.length + 3;
  return { from: start, to: end, insert, start: at, end: isAddress || chosen === "" ? at : at + ADDRESS.length };
}

export function editMarkdown(action: MarkdownAction, text: string, start: number, end: number): TextEdit {
  switch (action) {
    case "bold":
      return wrap(text, start, end, "**");
    case "italic":
      return wrap(text, start, end, "_");
    case "code":
      return code(text, start, end);
    case "link":
      return link(text, start, end);
    default:
      return lines(text, start, end, action);
  }
}
