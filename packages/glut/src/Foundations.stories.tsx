import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import * as icons from "./components/Icon.tsx";

const meta = { title: "Foundations", tags: ["!autodocs"] } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const COLORS = [
  "surface-page", "surface", "surface-sunken", "ink", "ink-muted", "line", "line-strong",
  "brand", "brand-strong", "on-brand", "brand-text", "brand-tint", "petrol", "petrol-tint",
  "blue", "blue-tint", "violet", "violet-tint", "magenta", "magenta-tint", "olive", "olive-tint", "slate", "slate-tint",
  "success", "success-tint", "warning", "warning-tint", "danger", "danger-tint",
  "chart-1", "chart-2", "chart-3", "chart-4",
];
const TYPE = [
  "display", "title-1", "title-2", "title-3", "body", "body-sm", "label", "caption", "figure-xl", "figure", "code",
];
const SPACES = ["space-1", "space-2", "space-3", "space-4", "space-5", "space-6", "space-7", "space-8"];
/** The heights of controls. Only buttons have the two large ones. */
const HEIGHTS = ["control-sm", "control-md", "control-lg", "control-xl"];

export const Colors: Story = {
  render: () => (
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
      {COLORS.map((name) => (
        <div key={name} className="caption">
          <div
            style={{
              height: 56,
              border: "1px solid var(--line)",
              borderRadius: "var(--radius-md)",
              background: `var(--${name})`,
            }}
          />
          <code style={{ display: "block", marginTop: 4 }}>--{name}</code>
        </div>
      ))}
    </div>
  ),
};

export const Typography: Story = {
  render: () => (
    <>
      {TYPE.map((name) => (
        <p key={name} className={name} style={{ margin: "0 0 16px" }}>
          {name} 201.54 €/MWh
        </p>
      ))}
    </>
  ),
};

export const Spacing: Story = {
  render: () => (
    <>
      {[...SPACES, ...HEIGHTS].map((name) => (
        <div key={name} style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <code className="code" style={{ width: 110 }}>
            --{name}
          </code>
          <div style={{ width: `var(--${name})`, height: 12, background: "var(--brand)" }} />
        </div>
      ))}
    </>
  ),
};

/** The corners of buttons say what happens, see `Button`. */
export const Corners: Story = {
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16 }}>
      {["radius-xs", "radius-sm", "radius-md", "radius-lg", "radius-pill"].map((name) => (
        <div key={name} className="caption">
          <div style={{ width: 120, height: 40, borderRadius: `var(--${name})`, background: "var(--slate-tint)", border: "1px solid var(--slate)" }} />
          <code>--{name}</code>
        </div>
      ))}
    </div>
  ),
};

/** Every icon that comes with Glut. */
export const Icons: Story = {
  render: () => (
    <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))" }}>
      {Object.entries(icons)
        .filter(([name]) => name !== "Icon")
        .map(([name, Picture]) => (
          <div key={name} className="caption" style={{ display: "grid", justifyItems: "center", gap: 4 }}>
            {(Picture as () => ReactNode)()}
            {name}
          </div>
        ))}
    </div>
  ),
};
