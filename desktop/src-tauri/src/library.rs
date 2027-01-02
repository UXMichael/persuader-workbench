//! Commands behind the page "Models": the sources of models, the models of a
//! source with their prices, and changes to the library.
//!
//! The logic is in the crate `persuader-library` of persuader-server, because
//! the native clients show the same. Which models are favorites or hidden is a
//! matter of this app, see [`crate::settings`].

use persuader_library::{Model, ModelLibrary, Models, Profile, Provider, Refused, View};
use std::sync::OnceLock;
use tauri::State;

/// The library of the user. It keeps the downloaded metadata of the models.
#[derive(Default)]
pub struct UserLibrary(OnceLock<ModelLibrary>);

impl UserLibrary {
    fn get(&self) -> Result<&ModelLibrary, String> {
        if let Some(library) = self.0.get() {
            return Ok(library);
        }
        let library = ModelLibrary::of_user().map_err(|error| format!("{error:#}"))?;
        Ok(self.0.get_or_init(|| library))
    }
}

/// The providers of chat models.
#[tauri::command]
pub fn list_providers() -> Vec<Provider> {
    persuader_library::list_providers()
}

#[tauri::command]
pub fn load_library(library: State<'_, UserLibrary>) -> Result<View, String> {
    library.get()?.load()
}

/// Asks the server of a source for its models.
#[tauri::command]
pub async fn library_models(
    library: State<'_, UserLibrary>,
    source: String,
) -> Result<Models, String> {
    library.get()?.models(&source).await
}

/// Writes a profile. `create` refuses an id that is in use.
#[tauri::command]
pub fn save_profile(
    library: State<'_, UserLibrary>,
    id: String,
    profile: Profile,
    create: bool,
) -> Result<View, Refused> {
    library.get()?.save_profile(&id, &profile, create)
}

/// Deletes a profile with everything the user said about its models.
#[tauri::command]
pub fn delete_profile(
    library: State<'_, UserLibrary>,
    writing: State<'_, crate::settings::Writing>,
    id: String,
) -> Result<View, String> {
    let view = library.get()?.delete_profile(&id)?;
    crate::settings::forget_models(&writing, &format!("{id}/"))?;
    Ok(view)
}

/// Writes what the user says about a model, which adds it if no list has it.
#[tauri::command]
pub fn save_model(
    library: State<'_, UserLibrary>,
    id: String,
    model: Model,
) -> Result<(), Refused> {
    library.get()?.save_model(&id, &model)
}

#[tauri::command]
pub fn delete_model(library: State<'_, UserLibrary>, id: String) -> Result<(), String> {
    library.get()?.delete_model(&id)
}
