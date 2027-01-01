//! The app's own settings, `gui.json` next to the user config: how the app
//! looks, which projects it knows and which models the user prefers.
//!
//! Only what the agent does not need belongs here. What the agent does is
//! configured in persuader's config files, which the terminal uses, too.

use persuader_config::{Change, default_config_path, merge_config_files, update_file};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, PoisonError};
use uuid::Uuid;

const SETTINGS_FILE: &str = "gui.json";
/// The projects opened longest ago are forgotten beyond this number.
const MAX_PROJECTS: usize = 30;

#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

/// The language of the app's texts; the frontend has them.
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    #[default]
    System,
    En,
    De,
}

/// A project on a persuader-server.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ServerProject {
    /// The address of the server.
    pub server: String,
    /// Its id there.
    pub project: String,
    /// As it was when it was assigned, for when the server cannot be asked.
    pub name: String,
}

/// A board of the project on a persuader-server that a workspace belongs to.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ServerBoard {
    /// Its id on the server.
    pub board: String,
    /// As it was when it was assigned, for when the server cannot be asked.
    pub name: String,
}

/// The keys are the same in the file and in the frontend.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub theme: Theme,
    pub language: Language,
    /// The project in front when the app opens.
    pub project: Option<String>,
    /// All projects that open with the app; `project` is one of them.
    pub open_projects: Vec<String>,
    /// All known projects, the one opened last first.
    pub projects: Vec<String>,
    /// By the path of a workspace (`projects`): the project on a server that it belongs to.
    pub workspace_projects: BTreeMap<String, ServerProject>,
    /// By the path of a workspace: the boards of its project that it is for. A board can have several workspaces.
    pub workspace_boards: BTreeMap<String, Vec<ServerBoard>>,
    /// By the path of a workspace: the folders its agents work in besides its own, such as libraries.
    pub workspace_folders: BTreeMap<String, Vec<String>>,
    /// Folders the user does not want to set up.
    pub setup_skipped: Vec<String>,
    pub side_panel_collapsed: bool,
    pub task_list_collapsed: bool,
    pub favorite_models: Vec<String>,
    pub hidden_models: Vec<String>,
    /// The persuader-server whose pages are shown; `servers.json` has all of them.
    pub server: Option<String>,
    /// Ends the app with its window, in place of waiting in the background for runs of workflows.
    pub quit_on_close: bool,
    /// By which the servers know this computer; chosen once.
    pub computer: Option<Uuid>,
}

#[derive(Debug, Serialize)]
pub struct Loaded {
    path: PathBuf,
    settings: Settings,
    /// Why the file could not be read; the settings are the defaults then.
    error: Option<String>,
}

impl Loaded {
    pub fn settings(&self) -> &Settings {
        &self.settings
    }
}

/// One thing the user changed.
#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Request {
    Theme {
        theme: Theme,
    },
    Language {
        language: Language,
    },
    /// Opens a project or brings it to the front.
    OpenProject {
        path: String,
    },
    CloseProject {
        path: String,
    },
    ForgetProject {
        path: String,
    },
    /// Says to which project on a server a workspace belongs, or that it belongs to none.
    AssignProject {
        path: String,
        project: Option<ServerProject>,
    },
    /// Assigns a workspace to a board of `project`, to which it belongs from then on, too, or releases it from the board.
    AssignBoard {
        path: String,
        project: ServerProject,
        board: ServerBoard,
        on: bool,
    },
    /// Opens a folder in a workspace besides its own, or takes it out again.
    WorkspaceFolder {
        path: String,
        folder: String,
        on: bool,
    },
    SkipSetup {
        path: String,
        on: bool,
    },
    QuitOnClose {
        on: bool,
    },
    CollapseSidePanel {
        on: bool,
    },
    CollapseTaskList {
        on: bool,
    },
    FavoriteModel {
        model: String,
        on: bool,
    },
    HideModel {
        model: String,
        on: bool,
    },
    Server {
        url: Option<String>,
    },
    /// The server is gone from this computer, and with it the assignments to its projects.
    RemoveServer {
        url: String,
    },
}

/// Held while the file is read, changed and written.
#[derive(Default)]
pub struct Writing(Mutex<()>);

fn settings_path() -> Result<PathBuf, String> {
    default_config_path()
        .map(|path| path.with_file_name(SETTINGS_FILE))
        .map_err(|error| format!("{error:#}"))
}

#[tauri::command]
pub fn load_settings() -> Result<Loaded, String> {
    let path = settings_path()?;
    let (settings, error) = match read(&path) {
        Ok(settings) => (settings, None),
        Err(error) => (Settings::default(), Some(error)),
    };
    Ok(Loaded {
        path,
        settings,
        error,
    })
}

/// Changes one setting and returns all of them.
#[tauri::command]
pub fn change_settings(
    writing: tauri::State<'_, Writing>,
    change: Request,
) -> Result<Settings, String> {
    let _lock = writing.0.lock().unwrap_or_else(PoisonError::into_inner);
    change_file(&settings_path()?, |settings| settings.apply(change))
}

/// The folders of the workspace `path` besides its own. The agent says when one of them is gone. Only the user names
/// them, in the app: agents read in them without asking.
pub fn workspace_folders(path: &Path) -> Result<Vec<PathBuf>, String> {
    let settings = read(&settings_path()?)?;
    Ok(settings.folders_of(path))
}

/// Forgets the preferences about models that start with `prefix`.
pub fn forget_models(writing: &Writing, prefix: &str) -> Result<(), String> {
    let _lock = writing.0.lock().unwrap_or_else(PoisonError::into_inner);
    change_file(&settings_path()?, |settings| {
        settings
            .favorite_models
            .retain(|model| !model.starts_with(prefix));
        settings
            .hidden_models
            .retain(|model| !model.starts_with(prefix));
    })
    .map(|_| ())
}

fn read(path: &Path) -> Result<Settings, String> {
    let value =
        merge_config_files(&[(path.to_path_buf(), false)]).map_err(|error| format!("{error:#}"))?;
    let mut settings: Settings =
        serde_json::from_value(value).map_err(|error| format!("{}: {error}", path.display()))?;
    // Files from before several projects could be open name only one.
    if let Some(project) = &settings.project
        && !settings.open_projects.contains(project)
    {
        settings.open_projects.push(project.clone());
    }
    Ok(settings)
}

/// The id of this computer, which is chosen the first time.
pub fn computer() -> Result<Uuid, String> {
    computer_in(&settings_path()?)
}

fn computer_in(path: &Path) -> Result<Uuid, String> {
    if let Some(id) = read(path)?.computer {
        return Ok(id);
    }
    let id = Uuid::new_v4();
    change_file(path, |settings| settings.computer = Some(id))?;
    Ok(id)
}

/// Writes only the keys that differ, so comments and unknown keys stay.
fn change_file(path: &Path, change: impl FnOnce(&mut Settings)) -> Result<Settings, String> {
    let old = read(path)?;
    let mut new = old.clone();
    change(&mut new);
    let (Value::Object(before), Value::Object(after)) = (json!(old), json!(new)) else {
        return Err("the settings are no object".to_string());
    };
    let changes: Vec<Change> = after
        .into_iter()
        .filter(|(key, value)| before.get(key) != Some(value))
        .map(|(key, value)| Change::Set {
            path: vec![key],
            value,
        })
        .collect();
    if !changes.is_empty() {
        update_file(path, &changes).map_err(|error| format!("{error:#}"))?;
    }
    Ok(new)
}

impl Settings {
    fn folders_of(&self, path: &Path) -> Vec<PathBuf> {
        let folders = self
            .workspace_folders
            .iter()
            .filter(|(workspace, _)| Path::new(workspace) == path)
            .flat_map(|(_, folders)| folders);
        folders.map(PathBuf::from).collect()
    }

    /// The boards of a workspace are always those of its project.
    fn assign(&mut self, path: &str, project: Option<ServerProject>) {
        let place = |project: &ServerProject| (project.server.clone(), project.project.clone());
        if self.workspace_projects.get(path).map(place) != project.as_ref().map(place) {
            self.workspace_boards.remove(path);
        }
        match project {
            Some(project) => self.workspace_projects.insert(path.to_owned(), project),
            None => self.workspace_projects.remove(path),
        };
    }

    fn close(&mut self, path: &str) {
        self.open_projects.retain(|open| open != path);
        if self.project.as_deref() == Some(path) {
            self.project = self.open_projects.last().cloned();
        }
    }

    fn apply(&mut self, change: Request) {
        match change {
            Request::Theme { theme } => self.theme = theme,
            Request::Language { language } => self.language = language,
            Request::OpenProject { path } => {
                self.projects.retain(|known| *known != path);
                self.projects.insert(0, path.clone());
                self.projects.truncate(MAX_PROJECTS);
                if !self.open_projects.contains(&path) {
                    self.open_projects.push(path.clone());
                }
                self.project = Some(path);
            }
            Request::CloseProject { path } => self.close(&path),
            Request::ForgetProject { path } => {
                self.projects.retain(|known| *known != path);
                self.setup_skipped.retain(|known| *known != path);
                self.assign(&path, None);
                self.workspace_folders.remove(&path);
                self.close(&path);
            }
            Request::AssignProject { path, project } => self.assign(&path, project),
            Request::AssignBoard {
                path,
                project,
                board,
                on,
            } => {
                if on {
                    self.assign(&path, Some(project));
                }
                let boards = self.workspace_boards.entry(path.clone()).or_default();
                // The order in which they were assigned stays.
                match boards.iter_mut().find(|other| other.board == board.board) {
                    Some(known) if on => *known = board,
                    None if on => boards.push(board),
                    _ => boards.retain(|other| other.board != board.board),
                }
                if boards.is_empty() {
                    self.workspace_boards.remove(&path);
                }
            }
            Request::WorkspaceFolder { path, folder, on } => {
                let own = folder == path;
                let folders = self.workspace_folders.entry(path.clone()).or_default();
                // The order in which they were added stays.
                if !on {
                    folders.retain(|other| *other != folder);
                } else if !own && !folders.contains(&folder) {
                    folders.push(folder);
                }
                if folders.is_empty() {
                    self.workspace_folders.remove(&path);
                }
            }
            Request::SkipSetup { path, on } => toggle(&mut self.setup_skipped, path, on),
            Request::QuitOnClose { on } => self.quit_on_close = on,
            Request::CollapseSidePanel { on } => self.side_panel_collapsed = on,
            Request::CollapseTaskList { on } => self.task_list_collapsed = on,
            Request::Server { url } => self.server = url,
            Request::RemoveServer { url } => {
                self.workspace_projects
                    .retain(|_, project| project.server != url);
                let projects = &self.workspace_projects;
                self.workspace_boards
                    .retain(|path, _| projects.contains_key(path));
                if self.server.as_deref() == Some(url.as_str()) {
                    self.server = None;
                }
            }
            // A favorite is always shown.
            Request::FavoriteModel { model, on } => {
                if on {
                    toggle(&mut self.hidden_models, model.clone(), false);
                }
                toggle(&mut self.favorite_models, model, on);
            }
            Request::HideModel { model, on } => {
                if on {
                    toggle(&mut self.favorite_models, model.clone(), false);
                }
                toggle(&mut self.hidden_models, model, on);
            }
        }
    }
}

/// Puts `entry` in the list or takes it out.
fn toggle(list: &mut Vec<String>, entry: String, on: bool) {
    list.retain(|other| *other != entry);
    if on {
        list.push(entry);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn change(path: &Path, request: Value) -> Settings {
        let request: Request = serde_json::from_value(request).unwrap();
        change_file(path, |settings| settings.apply(request)).unwrap()
    }

    #[test]
    fn changes_keep_comments_and_unknown_keys() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(SETTINGS_FILE);
        assert_eq!(read(&path).unwrap(), Settings::default());
        fs::write(
            &path,
            "{\n  // at night\n  \"theme\": \"dark\",\n  \"later\": 1\n}\n",
        )
        .unwrap();
        let settings = change(&path, json!({"kind": "collapseSidePanel", "on": true}));
        assert_eq!(settings.theme, Theme::Dark);
        assert_eq!(settings.language, Language::System);
        let settings = change(&path, json!({"kind": "language", "language": "de"}));
        assert_eq!(settings.language, Language::De);
        assert_eq!(read(&path).unwrap(), settings);
        let text = fs::read_to_string(&path).unwrap();
        assert!(text.contains("// at night") && text.contains("\"later\": 1"));
        assert!(
            text.contains("\"language\": \"de\"") && !text.contains("projects"),
            "{text}"
        );
    }

    #[test]
    fn a_broken_file_is_reported_and_not_written_over() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(SETTINGS_FILE);
        fs::write(&path, "{ \"theme\": \"pink\" }").unwrap();
        assert!(read(&path).unwrap_err().contains(SETTINGS_FILE));
        assert!(change_file(&path, |settings| settings.theme = Theme::Dark).is_err());
        assert_eq!(
            fs::read_to_string(&path).unwrap(),
            "{ \"theme\": \"pink\" }"
        );
    }

    #[test]
    fn projects_are_remembered_in_the_order_of_use() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(SETTINGS_FILE);
        for project in ["/a", "/b", "/a"] {
            change(&path, json!({"kind": "openProject", "path": project}));
        }
        change(
            &path,
            json!({"kind": "skipSetup", "path": "/a", "on": true}),
        );
        let closed = change(&path, json!({"kind": "closeProject", "path": "/a"}));
        assert_eq!(closed.open_projects, ["/b"]);
        assert_eq!(closed.project.as_deref(), Some("/b"));
        let closed = change(&path, json!({"kind": "closeProject", "path": "/b"}));
        assert_eq!((closed.project, closed.projects.len()), (None, 2));
        change(&path, json!({"kind": "openProject", "path": "/a"}));
        let settings = change(&path, json!({"kind": "forgetProject", "path": "/a"}));
        assert_eq!(settings.projects, ["/b"]);
        assert!(settings.project.is_none() && settings.setup_skipped.is_empty());
    }

    #[test]
    fn the_one_project_of_an_older_file_is_open() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(SETTINGS_FILE);
        fs::write(&path, r#"{"project": "/a"}"#).unwrap();
        assert_eq!(read(&path).unwrap().open_projects, ["/a"]);
        let both = change(&path, json!({"kind": "openProject", "path": "/b"}));
        assert_eq!(both.open_projects, ["/a", "/b"]);
        assert_eq!(read(&path).unwrap(), both);
    }

    #[test]
    fn a_computer_keeps_its_id_and_waits_in_the_background_unless_told_otherwise() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(SETTINGS_FILE);
        let id = computer_in(&path).unwrap();
        let settings = change(&path, json!({"kind": "quitOnClose", "on": true}));
        assert!(settings.quit_on_close && !Settings::default().quit_on_close);
        assert_eq!(computer_in(&path).unwrap(), id);
    }

    #[test]
    fn a_server_is_chosen_and_left() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(SETTINGS_FILE);
        let url = "https://persuader.example.com/";
        change(&path, json!({"kind": "server", "url": url}));
        assert_eq!(read(&path).unwrap().server.as_deref(), Some(url));
        change(&path, json!({"kind": "server", "url": null}));
        assert_eq!(read(&path).unwrap().server, None);
    }

    #[test]
    fn a_removed_server_takes_only_its_own_assignments_along() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("gui.json");
        let (gone, kept) = ("https://gone.example.com/", "https://kept.example.com/");
        for (folder, server) in [("/a", gone), ("/b", kept)] {
            let project = json!({"server": server, "project": "1", "name": "Shop"});
            change(
                &path,
                json!({"kind": "assignProject", "path": folder, "project": project}),
            );
        }
        change(&path, json!({"kind": "server", "url": gone}));
        let settings = change(&path, json!({"kind": "removeServer", "url": gone}));
        assert_eq!(settings.server, None);
        assert_eq!(
            settings.workspace_projects.keys().collect::<Vec<_>>(),
            ["/b"]
        );

        change(&path, json!({"kind": "server", "url": kept}));
        let settings = change(&path, json!({"kind": "removeServer", "url": gone}));
        assert_eq!(settings.server.as_deref(), Some(kept));
    }

    #[test]
    fn a_workspace_belongs_to_a_project_until_it_is_released_or_forgotten() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(SETTINGS_FILE);
        let project = |id: &str| json!({"server": "https://persuader.example.com/", "project": id, "name": "Shop"});
        for (folder, id) in [("C:\\shop.web", "1"), ("/api", "1"), ("/api", "2")] {
            change(
                &path,
                json!({"kind": "assignProject", "path": folder, "project": project(id)}),
            );
        }
        let assigned = read(&path).unwrap().workspace_projects;
        assert_eq!(
            json!(assigned),
            json!({"C:\\shop.web": project("1"), "/api": project("2")})
        );
        change(&path, json!({"kind": "forgetProject", "path": "/api"}));
        assert_eq!(read(&path).unwrap().workspace_projects.len(), 1);
        change(
            &path,
            json!({"kind": "assignProject", "path": "C:\\shop.web", "project": null}),
        );
        assert!(read(&path).unwrap().workspace_projects.is_empty());
    }

    #[test]
    fn a_board_has_several_workspaces_of_its_project() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(SETTINGS_FILE);
        let server = "https://persuader.example.com/";
        let project = |id: &str| json!({"server": server, "project": id, "name": "Shop"});
        let assign = |folder: &str, id: &str, board: &str, on: bool| {
            let board = json!({"board": board, "name": format!("Board {board}")});
            change(
                &path,
                json!({"kind": "assignBoard", "path": folder, "project": project(id), "board": board, "on": on}),
            )
        };
        let boards = |settings: &Settings, folder: &str| -> Vec<String> {
            let boards = settings.workspace_boards.get(folder).into_iter().flatten();
            boards.map(|board| board.board.clone()).collect()
        };
        for (folder, board) in [
            ("/api", "b1"),
            ("/web", "b1"),
            ("/api", "b2"),
            ("/api", "b1"),
        ] {
            assign(folder, "1", board, true);
        }
        let settings = read(&path).unwrap();
        assert_eq!(boards(&settings, "/api"), ["b1", "b2"]);
        assert_eq!(boards(&settings, "/web"), ["b1"]);
        // A workspace on a board belongs to its project, and stays there without the board.
        assert_eq!(settings.workspace_projects["/web"].project, "1");
        let settings = assign("/web", "1", "b1", false);
        assert!(!settings.workspace_boards.contains_key("/web"));
        assert!(settings.workspace_projects.contains_key("/web"));

        // The same project with a new name keeps the boards, another one does not have them.
        let request =
            |project: Value| json!({"kind": "assignProject", "path": "/api", "project": project});
        let renamed = json!({"server": server, "project": "1", "name": "New shop"});
        assert_eq!(boards(&change(&path, request(renamed)), "/api").len(), 2);
        assert!(boards(&change(&path, request(project("2"))), "/api").is_empty());
        assert_eq!(boards(&assign("/api", "1", "b1", true), "/api"), ["b1"]);
        assert!(
            change(&path, request(Value::Null))
                .workspace_boards
                .is_empty()
        );

        assign("/api", "1", "b1", true);
        let gone = change(&path, json!({"kind": "forgetProject", "path": "/api"}));
        assert!(gone.workspace_boards.is_empty());
        assign("/api", "1", "b1", true);
        let gone = change(&path, json!({"kind": "removeServer", "url": server}));
        assert!(gone.workspace_boards.is_empty());
    }

    #[test]
    fn a_workspace_has_more_folders_until_it_is_forgotten() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(SETTINGS_FILE);
        let (app, glut) = (temp.path().join("app"), temp.path().join("glut"));
        let gone = temp.path().join("gone");
        let set = |folder: &Path, on: bool| {
            change(
                &path,
                json!({"kind": "workspaceFolder", "path": app, "folder": folder, "on": on}),
            )
        };
        // Its own folder is no other one, and none is there twice.
        for folder in [&glut, &gone, &glut, &app] {
            set(folder, true);
        }
        let settings = read(&path).unwrap();
        let key = app.to_str().unwrap();
        assert_eq!(json!(settings.workspace_folders[key]), json!([glut, gone]));
        assert_eq!(settings.folders_of(&app), [glut.clone(), gone.clone()]);
        assert!(settings.folders_of(&glut).is_empty());
        set(&glut, false);
        assert!(set(&gone, false).workspace_folders.is_empty());
        set(&glut, true);
        let settings = change(&path, json!({"kind": "forgetProject", "path": app}));
        assert!(settings.workspace_folders.is_empty());
    }

    #[test]
    fn a_model_is_either_a_favorite_or_hidden() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join(SETTINGS_FILE);
        change(
            &path,
            json!({"kind": "favoriteModel", "model": "a/b", "on": true}),
        );
        let settings = change(
            &path,
            json!({"kind": "hideModel", "model": "a/b", "on": true}),
        );
        assert_eq!(settings.hidden_models, ["a/b"]);
        assert!(settings.favorite_models.is_empty());
        let settings = change(
            &path,
            json!({"kind": "favoriteModel", "model": "a/b", "on": true}),
        );
        assert!(settings.hidden_models.is_empty());
    }
}
