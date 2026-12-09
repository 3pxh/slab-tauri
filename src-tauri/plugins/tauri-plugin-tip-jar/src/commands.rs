use tauri::{command, AppHandle, Runtime};

use crate::models::*;
use crate::Result;
use crate::TipJarExt;

#[command]
pub(crate) async fn products<R: Runtime>(
  app: AppHandle<R>,
  payload: ProductsRequest,
) -> Result<serde_json::Value> {
  app.tip_jar().products(payload)
}

#[command]
pub(crate) async fn purchase<R: Runtime>(
  app: AppHandle<R>,
  payload: PurchaseRequest,
) -> Result<serde_json::Value> {
  app.tip_jar().purchase(payload)
}
