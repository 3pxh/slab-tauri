// Learn more about Tauri commands at https://tauri.app/develop/calling-rust/
#[tauri::command]
fn greet(name: &str) -> String {
    format!("Hello, {}! You've been greeted from Rust!", name)
}

// Level review (Mac review builds only): writes the edited levels to
// <app data>/level-review.json so they can be merged into the bundled puzzles.
#[tauri::command]
fn save_level_review(app: tauri::AppHandle, contents: String) -> Result<String, String> {
    use tauri::Manager;
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join("level-review.json");
    std::fs::write(&path, contents).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_tip_jar::init())
        .invoke_handler(tauri::generate_handler![greet, save_level_review])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
