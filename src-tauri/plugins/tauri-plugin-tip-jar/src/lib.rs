use tauri::{
  plugin::{Builder, TauriPlugin},
  Manager, Runtime,
};

pub use models::*;

#[cfg(desktop)]
mod desktop;
#[cfg(mobile)]
mod mobile;

mod commands;
mod error;
mod models;

pub use error::{Error, Result};

#[cfg(desktop)]
use desktop::TipJar;
#[cfg(mobile)]
use mobile::TipJar;

/// Extensions to [`tauri::App`], [`tauri::AppHandle`] and [`tauri::Window`] to access the tip-jar APIs.
pub trait TipJarExt<R: Runtime> {
  fn tip_jar(&self) -> &TipJar<R>;
}

impl<R: Runtime, T: Manager<R>> crate::TipJarExt<R> for T {
  fn tip_jar(&self) -> &TipJar<R> {
    self.state::<TipJar<R>>().inner()
  }
}

/// Initializes the plugin.
pub fn init<R: Runtime>() -> TauriPlugin<R> {
  Builder::new("tip-jar")
    .invoke_handler(tauri::generate_handler![commands::products, commands::purchase])
    .setup(|app, api| {
      #[cfg(mobile)]
      let tip_jar = mobile::init(app, api)?;
      #[cfg(desktop)]
      let tip_jar = desktop::init(app, api)?;
      app.manage(tip_jar);
      Ok(())
    })
    .build()
}
