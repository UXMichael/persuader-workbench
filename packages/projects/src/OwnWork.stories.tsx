import type { Meta, StoryObj } from "@storybook/react-vite";
import { MyTeamPage } from "./pages/MyTeamPage.tsx";
import { TodoPage } from "./pages/TodoPage.tsx";
import { Demo } from "./testing.tsx";

const meta = {
  title: "Pages/Own work",
  component: Demo,
  parameters: {
    docs: {
      description: {
        component:
          "`TodoPage` and `MyTeamPage`: the work of the signed-in user on all boards. They have no address in `ProjectPages`; an application puts them where it wants.",
      },
    },
  },
  argTypes: { language: { control: "inline-radio", options: ["en", "de"] } },
  args: { language: "en", path: "/" },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

const nothing = { "GET /api/v1/projects": () => ({ body: [] }) };

export const Todo: Story = { args: { children: <TodoPage /> } };
export const TodoInGerman: Story = { args: { children: <TodoPage />, language: "de" } };
export const NothingToDo: Story = { args: { children: <TodoPage />, routes: nothing } };
export const MyTeam: Story = { args: { children: <MyTeamPage /> } };
export const NoTeam: Story = { args: { children: <MyTeamPage />, routes: nothing } };
