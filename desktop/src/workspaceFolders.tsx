// The folders of a workspace besides its own: libraries of the user, a design system, whatever is changed together with
// it. The agents of the workspace find, read and change files there, too. Only this computer knows them
// (`workspaceFolders` in gui.json), and only the user adds one: agents read in them without asking.
import { Button, FileActions, FileList, FileName, PlusIcon } from "@uxmichael/glut";
import { useRef } from "react";
import { chooseMoreFolder } from "./api";
import { useTexts } from "./i18n";
import { useSettings } from "./settings";
import { folderName } from "./tasks";

const NONE: string[] = [];

export const useWorkspaceFolders = (workspace: string) => useSettings().settings.workspaceFolders[workspace] ?? NONE;

export function WorkspaceFolders({ workspace }: { workspace: string }) {
  const t = useTexts();
  const { change } = useSettings();
  const folders = useWorkspaceFolders(workspace);
  const name = folderName(workspace);
  const add = useRef<HTMLButtonElement>(null);
  const set = (folder: string, on: boolean) => change({ kind: "workspaceFolder", path: workspace, folder, on });
  return (
    <div className="workspace-folders">
      <div className="row">
        <span className="origin">{t("workspaces:folders.label")}</span>
        {folders.length === 0 && <span className="origin">{t("workspaces:folders.none")}</span>}
        <Button
          ref={add}
          small
          variant="ghost"
          icon={<PlusIcon />}
          title={t("workspaces:folders.hint")}
          aria-label={t("workspaces:folders.addNamed", { name })}
          onClick={async () => {
            const chosen = await chooseMoreFolder();
            if (chosen) await set(chosen, true);
          }}
        >
          {t("workspaces:folders.add")}
        </Button>
      </div>
      {folders.length > 0 && (
        <FileList aria-label={t("workspaces:folders.title", { name })}>
          {folders.map((folder) => (
            <li key={folder}>
              <FileActions
                name={
                  <div className="workspace-folder">
                    <FileName name={folderName(folder)} detail={folder} />
                  </div>
                }
              >
                <Button
                  small
                  variant="ghost"
                  purpose="remove"
                  title={t("workspaces:folders.removeHint")}
                  aria-label={t("workspaces:folders.removeNamed", { folder: folderName(folder), name })}
                  onClick={async () => {
                    await set(folder, false);
                    // The button is gone, and the focus must not be lost with it.
                    add.current?.focus();
                  }}
                >
                  {t("remove")}
                </Button>
              </FileActions>
            </li>
          ))}
        </FileList>
      )}
    </div>
  );
}
