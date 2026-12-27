import { withThemeByDataAttribute } from "@storybook/addon-themes";
import type { Preview } from "@storybook/react-vite";
import "@uxmichael/glut/styles.css";
import "@uxmichael/glut/fonts.css";
import "../src/styles.css";
import "./preview.css";
import { theme } from "./theme.ts";

export default {
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="g-root story">
        <Story />
      </div>
    ),
    withThemeByDataAttribute({
      themes: { light: "light", dark: "dark" },
      defaultTheme: "light",
      attributeName: "data-theme",
    }),
  ],
  parameters: {
    layout: "fullscreen",
    docs: { theme },
    a11y: { test: "error" },
  },
} satisfies Preview;
