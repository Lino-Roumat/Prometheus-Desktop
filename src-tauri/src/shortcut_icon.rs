//! Keep Windows Desktop, Start menu and pinned shortcuts on the permanent Spark icon.
//! The bundled multi-resolution ICO keeps the mark sharp at every Windows icon size.
use tauri::Manager;

#[tauri::command]
pub fn apply_shortcut_icon(app: tauri::AppHandle) -> Result<(), String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("icons");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // A new filename avoids stale Windows icon cache entries; keep previous files so
    // older pinned shortcuts remain valid if a best-effort refresh cannot reach them.
    let ico = dir.join("app-spark-v1.ico");
    std::fs::write(&ico, include_bytes!("../icons/icon.ico")).map_err(|e| e.to_string())?;
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const NO_WINDOW: u32 = 0x0800_0000;
        let script = r#"
$ErrorActionPreference = 'SilentlyContinue'
$ico = $env:PM_ICO
$ws = New-Object -ComObject WScript.Shell
$dirs = @(
  [Environment]::GetFolderPath('Desktop'),
  [Environment]::GetFolderPath('CommonDesktopDirectory'),
  [Environment]::GetFolderPath('Programs'),
  [Environment]::GetFolderPath('CommonPrograms'),
  (Join-Path $env:APPDATA 'Microsoft\Internet Explorer\Quick Launch\User Pinned\TaskBar')
)
foreach ($d in $dirs) {
  if (-not $d -or -not (Test-Path $d)) { continue }
  Get-ChildItem -Path $d -Filter 'Prometheus*.lnk' -Recurse -Depth 1 | ForEach-Object {
    $l = $ws.CreateShortcut($_.FullName)
    $l.IconLocation = "$ico,0"
    $l.Save()
  }
}
& "$env:SystemRoot\System32\ie4uinit.exe" -show
"#;
        let _ = std::process::Command::new("powershell")
            .args(["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-Command", script])
            .env("PM_ICO", &ico)
            .creation_flags(NO_WINDOW)
            .spawn();
    }
    Ok(())
}
