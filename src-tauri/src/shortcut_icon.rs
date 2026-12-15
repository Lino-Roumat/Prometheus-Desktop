//! Keeps the Windows shortcuts (Desktop, Start menu, taskbar pin) in step with the app icon the user picked.
//! The running window's icon is set from the page; this part handles the shortcut files, which Windows
//! reads their icon from. Best effort: any failure is ignored, the app itself is never affected.

use tauri::Manager;

/// Wraps one PNG (up to 256x256) into a .ico file.
fn png_to_ico(png: &[u8], size: u32) -> Vec<u8> {
    let dim = if size >= 256 { 0u8 } else { size as u8 };
    let mut out = Vec::with_capacity(22 + png.len());
    out.extend_from_slice(&[0, 0, 1, 0, 1, 0]); // reserved, type=icon, count=1
    out.extend_from_slice(&[dim, dim, 0, 0]); // w, h, palette, reserved
    out.extend_from_slice(&1u16.to_le_bytes()); // planes
    out.extend_from_slice(&32u16.to_le_bytes()); // bpp
    out.extend_from_slice(&(png.len() as u32).to_le_bytes());
    out.extend_from_slice(&22u32.to_le_bytes()); // data offset
    out.extend_from_slice(png);
    out
}

#[tauri::command]
pub fn apply_shortcut_icon(app: tauri::AppHandle, png: Vec<u8>, size: u32, name: String) -> Result<(), String> {
    let safe: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').collect();
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?
        .join("icons");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // A new file name per icon so Windows does not keep showing a cached picture of the old one.
    let ico = dir.join(format!("app-{}.ico", safe));
    std::fs::write(&ico, png_to_ico(&png, size)).map_err(|e| e.to_string())?;
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            if e.path() != ico && e.path().extension().map(|x| x == "ico").unwrap_or(false) {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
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
