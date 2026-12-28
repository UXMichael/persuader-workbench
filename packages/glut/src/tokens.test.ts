// The colors of the kinds have to be readable as text and as icons, in both themes.
import { describe, expect, test } from "vitest";
import { ACCENTS } from "./accent.ts";
import tokens from "./styles/tokens.css?raw";

const [light, dark] = ['[data-theme="light"]', '[data-theme="dark"]'].map((theme) => {
  const block = tokens.slice(tokens.indexOf(theme)).split("}")[0]!;
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(([, name, color]) => [name, color!]));
}) as [Record<string, string>, Record<string, string>];

const luminance = (color: string) => {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const part = parseInt(color.slice(start, start + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
};
const contrast = (one: string, other: string) => {
  const [high, low] = [luminance(one), luminance(other)].sort((a, b) => b - a) as [number, number];
  return (high + 0.05) / (low + 0.05);
};

describe.each([
  ["light", light],
  ["dark", dark],
])("%s", (_, colors) => {
  test.each(ACCENTS)("%s has enough contrast", (accent) => {
    const [strong, tint] = accent === "ember" ? ["brand-text", "brand-tint"] : [accent, `${accent}-tint`];
    expect(contrast(colors[strong]!, colors[tint]!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors[strong]!, colors.surface!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(colors.ink!, colors[tint]!)).toBeGreaterThanOrEqual(7);
  });
});
