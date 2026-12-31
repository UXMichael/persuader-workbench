/**
 * Text for a decision: characters that are invisible or change the reading
 * direction are written as escapes, so they cannot disguise a tool call.
 */
export const visible = (text: string) =>
  text.replace(
    /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

/** Like `visible` for the text of a file, where tabs and line endings are normal. */
export const visibleFile = (text: string) =>
  text.replace(/\r\n/g, "\n").split("\t").map(visible).join("\t");
