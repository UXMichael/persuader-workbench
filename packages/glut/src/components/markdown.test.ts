import { expect, test } from "vitest";
import { editMarkdown, type MarkdownAction } from "./markdown.ts";

/** `‹` and `›` are around the selection, before and after. */
function after(action: MarkdownAction, marked: string) {
  const start = marked.indexOf("‹");
  const end = marked.indexOf("›") - 1;
  const text = marked.replace(/[‹›]/g, "");
  const edit = editMarkdown(action, text, start, end);
  const next = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
  return `${next.slice(0, edit.start)}‹${next.slice(edit.start, edit.end)}›${next.slice(edit.end)}`;
}

test.each<[MarkdownAction, string, string]>([
  ["bold", "a ‹word› b", "a **‹word›** b"],
  ["bold", "a **‹word›** b", "a ‹word› b"],
  ["bold", "a‹ word ›b", "a **‹word›** b"],
  ["italic", "‹›", "_‹›_"],
  ["heading", "one\nt‹›wo", "one\n## two‹›"],
  ["heading", "‹### two›", "‹two›"],
  ["list", "‹one\n\ntwo›\nthree", "‹- one\n\n- two›\nthree"],
  ["list", "‹- one\n- two›", "‹one\ntwo›"],
  ["numbers", "‹- one\n- two›", "‹1. one\n2. two›"],
  ["tasks", "‹- one\n* two›", "‹- [ ] one\n- [ ] two›"],
  ["list", "‹- [x] one›", "‹- one›"],
  ["tasks", "‹›", "- [ ] ‹›"],
  ["quote", "‹one›", "‹> one›"],
  ["code", "a ‹b› c", "a `‹b›` c"],
  ["code", "‹a\nb›", "```\n‹a\nb›\n```"],
  ["code", "x ‹a\nb› y", "x \n```\n‹a\nb›\n```\n y"],
  ["link", "see ‹this›", "see [this](‹https://›)"],
  ["link", "‹https://example.com›", "[‹›](https://example.com)"],
  ["link", "‹›", "[‹›](https://)"],
])("%s changes %j", (action, before, expected) => {
  expect(after(action, before)).toBe(expected);
});
