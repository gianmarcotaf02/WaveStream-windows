# WaveStream Windows

Client IPTV desktop per Windows con grafica Aurora + Liquid Glass, motore video `libmpv` Direct3D11 e backend nativo Rust + Tauri 2.

## Stack Tecnologico
- **Backend & Motore Video:** Rust + Tauri 2 + `rusqlite` (SQLite FTS5) + Windows DPAPI + `libmpv-2.dll` (Direct3D11 / `d3d11va`)
- **Frontend:** React 18 + TypeScript + Vite + WebView2 (Mouse, Tastiera con freccette, Gamepad)

## Build da Sorgente
1. Posizionare `libmpv-2.dll` (Windows x64) in `src-tauri/resources/libmpv-2.dll`.
2. Installare le dipendenze frontend ed eseguire la build:
   ```powershell
   npm install
   npm run build
   ```
3. Compilare il binario release e l'installer Setup NSIS:
   ```powershell
   Set-Location src-tauri
   cargo build --release
   Set-Location ..
   & "$env:LOCALAPPDATA\tauri\NSIS\makensis.exe" packaging\wavestream.nsi
   ```

## Aggiornamenti In-App
Gli aggiornamenti dell'app Windows vengono controllati sul nodo Firebase RTDB `app_update_windows` con fallback automatico sulle GitHub Releases di `gianmarcotaf02/WaveStream-windows`.
