//! persuader's desktop app: a Tauri window around the web frontend in
//! `desktop/src`. It manages the config files, and the agents and workflows
//! run inside of it.

// No console window behind the app in Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agent;
mod background;
mod boards;
mod computer;
mod config;
mod extensions;
mod library;
mod llm;
mod mcp;
mod notes;
mod review;
mod servers;
mod settings;
mod terminal;
mod topics;
mod usage;
mod workflows;
mod worktrees;

use tauri::Manager;

/// Keeps the window on the app's own pages. Model output can contain links;
/// a foreign page must never load where the app's commands are available.
fn stay_in_app<R: tauri::Runtime>() -> tauri::plugin::TauriPlugin<R> {
    tauri::plugin::Builder::new("stay-in-app")
        .on_navigation(|_, url| is_app_url(url))
        .build()
}

fn is_app_url(url: &tauri::Url) -> bool {
    match (url.scheme(), url.host_str()) {
        ("tauri", _) | ("http" | "https", Some("tauri.localhost")) => true,
        // The Vite server of `tauri dev`.
        ("http", Some("localhost")) => cfg!(debug_assertions) && url.port() == Some(1420),
        _ => false,
    }
}

fn main() {
    if let Some(server) = mcp::wanted(std::env::args()) {
        if let Err(error) = server.and_then(mcp::run) {
            eprintln!("persuader workbench: {error:#}");
            std::process::exit(1);
        }
        return;
    }
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(stay_in_app())
        .manage(agent::AgentState::default())
        .manage(computer::Background::default())
        .manage(library::Metadata::default())
        .manage(servers::ServerState::default())
        .manage(persuader_client::LiveConnections::default())
        .manage(settings::Writing::default())
        .manage(terminal::Terminals::default())
        .manage(workflows::runs())
        .manage(workflows::Drafting::default())
        .setup(|app| {
            let runs = app.state::<persuader_runs::Runs>().inner().clone();
            tauri::async_runtime::spawn(workflows::serve(runs.clone()));
            app.state::<computer::Background>().start(runs);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            agent::add_files,
            agent::answer_permission,
            agent::fill_form,
            agent::cancel_prompt,
            agent::chat_files,
            agent::delete_session,
            agent::drop_files,
            agent::get_team,
            agent::last_change,
            agent::list_sessions,
            agent::project_files,
            agent::send_prompt,
            agent::set_mode,
            agent::set_model,
            agent::set_profile,
            agent::start_agent,
            agent::stop_agent,
            agent::stop_agents,
            agent::undo_change,
            background::close_window,
            background::notify,
            boards::board_worktree,
            boards::change_board,
            boards::create_board,
            boards::delete_board,
            boards::move_board,
            boards::list_boards,
            config::load_config,
            config::save_config,
            extensions::allow_extension,
            extensions::install_extension,
            extensions::list_extensions,
            extensions::list_offered_extensions,
            extensions::remove_extension,
            extensions::turn_off_extension,
            extensions::update_extension,
            library::delete_model,
            library::delete_profile,
            library::library_models,
            library::load_library,
            library::save_model,
            library::save_profile,
            llm::list_providers,
            mcp::mcp_entry,
            mcp::save_mcp_extension,
            notes::clear_notes,
            notes::delete_note,
            notes::list_notes,
            notes::read_note,
            notes::search_notes,
            notes::write_note,
            review::review_message,
            servers::cancel_connect,
            servers::close_live,
            servers::connect_server,
            servers::forget_token,
            servers::list_servers,
            servers::open_live,
            servers::remove_server,
            servers::request_server,
            servers::save_file,
            servers::send_live,
            settings::change_settings,
            settings::load_settings,
            terminal::acknowledge_terminal,
            terminal::close_terminal,
            terminal::open_terminal,
            terminal::resize_terminal,
            terminal::write_terminal,
            topics::connect_topic,
            topics::disconnect_topic,
            topics::list_connected_topics,
            topics::list_topics,
            topics::sync_topic,
            usage::usage_overview,
            workflows::answer_run,
            workflows::fill_run,
            workflows::write_run,
            workflows::cancel_run,
            workflows::decide_run,
            workflows::draft_workflow,
            workflows::pause_run,
            workflows::prepare_run,
            workflows::resume_run,
            workflows::start_run,
            workflows::stop_draft,
            workflows::try_workflow,
            workflows::watch_runs,
            worktrees::create_worktree,
            worktrees::list_worktrees,
            worktrees::merge_worktree,
            worktrees::remove_worktree,
            worktrees::worktree_state
        ])
        .build(tauri::generate_context!());
    match app {
        Ok(app) => app.run(|_app, _event| {
            if let tauri::RunEvent::Exit = _event {
                let background = _app.state::<computer::Background>();
                tauri::async_runtime::block_on(background.stop());
            }
            // A click on the icon in the Dock.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                background::show(_app);
            }
        }),
        Err(error) => {
            eprintln!("could not start persuader desktop: {error}");
            std::process::exit(1);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn foreign_pages_are_no_app_pages() {
        let is_app = |url: &str| is_app_url(&url.parse().unwrap());
        assert!(is_app("tauri://localhost/") && is_app("http://tauri.localhost/index.html"));
        for url in [
            "https://example.com/",
            "http://localhost:8080/",
            "file:///c:/x.html",
        ] {
            assert!(!is_app(url), "{url}");
        }
    }
}
