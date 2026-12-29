// The texts of the app in German. The type demands every key of the English ones.
import type en from "../en";
import agent from "./agent.json";
import app from "./app.json";
import boards from "./boards.json";
import chat from "./chat.json";
import common from "./common.json";
import components from "./components.json";
import dashboard from "./dashboard.json";
import dialogs from "./dialogs.json";
import extensions from "./extensions.json";
import knowledge from "./knowledge.json";
import models from "./models.json";
import pages from "./pages.json";
import server from "./server.json";
import settings from "./settings.json";
import setup from "./setup.json";
import sidebar from "./sidebar.json";
import tasks from "./tasks.json";
import team from "./team.json";
import usage from "./usage.json";
import validation from "./validation.json";
import workflows from "./workflows.json";
import workspaces from "./workspaces.json";

export default {
  agent,
  app,
  boards,
  chat,
  common,
  components,
  dashboard,
  dialogs,
  extensions,
  knowledge,
  models,
  pages,
  server,
  settings,
  setup,
  sidebar,
  tasks,
  team,
  usage,
  validation,
  workflows,
  workspaces,
} satisfies typeof en;
