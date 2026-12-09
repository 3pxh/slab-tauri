use serde::de::DeserializeOwned;
use tauri::{plugin::PluginApi, AppHandle, Runtime};

use crate::models::*;

pub fn init<R: Runtime, C: DeserializeOwned>(
  app: &AppHandle<R>,
  _api: PluginApi<R, C>,
) -> crate::Result<TipJar<R>> {
  Ok(TipJar(app.clone()))
}

/// Tips are App Store purchases, so there are none on desktop.
pub struct TipJar<R: Runtime>(#[allow(dead_code)] AppHandle<R>);

impl<R: Runtime> TipJar<R> {
  pub fn products(&self, _payload: ProductsRequest) -> crate::Result<serde_json::Value> {
    Err(crate::Error::Unavailable)
  }

  pub fn purchase(&self, _payload: PurchaseRequest) -> crate::Result<serde_json::Value> {
    Err(crate::Error::Unavailable)
  }
}
