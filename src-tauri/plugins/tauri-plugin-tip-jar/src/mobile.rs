use serde::de::DeserializeOwned;
use tauri::{
  plugin::{PluginApi, PluginHandle},
  AppHandle, Runtime,
};

use crate::models::*;

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_tip_jar);

pub fn init<R: Runtime, C: DeserializeOwned>(
  _app: &AppHandle<R>,
  api: PluginApi<R, C>,
) -> crate::Result<TipJar<R>> {
  #[cfg(target_os = "ios")]
  let handle = api.register_ios_plugin(init_plugin_tip_jar)?;
  #[cfg(target_os = "android")]
  let handle = api.register_android_plugin("", "TipJarPlugin")?;
  Ok(TipJar(handle))
}

/// StoreKit tip purchases (iOS).
pub struct TipJar<R: Runtime>(PluginHandle<R>);

impl<R: Runtime> TipJar<R> {
  pub fn products(&self, payload: ProductsRequest) -> crate::Result<serde_json::Value> {
    self.0.run_mobile_plugin("products", payload).map_err(Into::into)
  }

  pub fn purchase(&self, payload: PurchaseRequest) -> crate::Result<serde_json::Value> {
    self.0.run_mobile_plugin("purchase", payload).map_err(Into::into)
  }
}
