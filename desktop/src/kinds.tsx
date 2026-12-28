// How each kind of thing looks in the app, see also `MARKS` of @uxmichael/persuader-projects for those of a server.
// The same color, icon and shape stand for a kind in the navigation, on pages and on cards.
import { AgentIcon, BookIcon, ChipIcon, FolderIcon, PlugIcon, ProfileIcon, PuzzleIcon, type KindMark } from "@uxmichael/glut";
import { MARKS } from "@uxmichael/persuader-projects";

export const LOOKS = {
  ...MARKS,
  workspace: { accent: "olive", icon: <FolderIcon /> },
  // Agents are the family of persuader's own color.
  aiTeam: { accent: "ember", icon: <AgentIcon />, round: true },
  agentProfile: { accent: "ember", icon: <ProfileIcon /> },
  knowledge: { accent: "slate", icon: <BookIcon /> },
  model: { accent: "slate", icon: <ChipIcon /> },
  extension: { accent: "slate", icon: <PuzzleIcon /> },
  mcpServer: { accent: "slate", icon: <PlugIcon /> },
} satisfies Record<string, KindMark>;

/** The kind of the entries of a setting, by its path in the config. */
export function lookOfEntries(path: string): KindMark | undefined {
  if (path === "profiles") return LOOKS.agentProfile;
  if (path === "teams" || /(^|\.)agents$/.test(path)) return LOOKS.aiTeam;
  if (/(^|\.)mcp_servers$/.test(path)) return LOOKS.mcpServer;
  return undefined;
}
