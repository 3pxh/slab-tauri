const COMMANDS: &[&str] = &["products", "purchase"];

fn main() {
  tauri_plugin::Builder::new(COMMANDS).ios_path("ios").build();
}
