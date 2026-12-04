# Builds a standalone Android APK for SmartDo Native.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts/build-apk.ps1
# Optional: -Variant debug|release  (default: release)

param(
  [ValidateSet('debug', 'release')]
  [string]$Variant = 'release',

  # Comma-separated ABIs. arm64-v8a covers modern phones and keeps builds fast.
  [string]$Architectures = 'arm64-v8a'
)

$ErrorActionPreference = 'Stop'

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

# --- Locate the Android SDK -------------------------------------------------
$sdk = $env:ANDROID_HOME
if (-not $sdk) { $sdk = $env:ANDROID_SDK_ROOT }
if (-not $sdk) { $sdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }
if (-not (Test-Path $sdk)) {
  throw "Android SDK not found. Set ANDROID_HOME or install the SDK (expected at $sdk)."
}
$env:ANDROID_HOME = $sdk
$env:ANDROID_SDK_ROOT = $sdk
Write-Host "Using Android SDK: $sdk"

# --- Make sure the native project exists ------------------------------------
if (-not (Test-Path (Join-Path $repoRoot 'android\gradlew.bat'))) {
  Write-Host 'Native android/ folder missing, running expo prebuild...'
  npx expo prebuild -p android --no-install
  if ($LASTEXITCODE -ne 0) { throw 'expo prebuild failed' }
}

# --- Build ------------------------------------------------------------------
Set-Location (Join-Path $repoRoot 'android')
$task = if ($Variant -eq 'debug') { ':app:assembleDebug' } else { ':app:assembleRelease' }
Write-Host "Running gradlew $task ..."
& .\gradlew.bat $task --no-daemon "-PreactNativeArchitectures=$Architectures"
if ($LASTEXITCODE -ne 0) { throw "Gradle build failed with exit code $LASTEXITCODE" }

# --- Copy the APK somewhere easy to find ------------------------------------
$apkName = if ($Variant -eq 'debug') { 'app-debug.apk' } else { 'app-release.apk' }
$apk = Join-Path $repoRoot "android\app\build\outputs\apk\$Variant\$apkName"
if (-not (Test-Path $apk)) { throw "APK was not produced at $apk" }

$dist = Join-Path $repoRoot 'dist'
New-Item -ItemType Directory -Force -Path $dist | Out-Null
$target = Join-Path $dist "SmartDo-$Variant.apk"
Copy-Item $apk $target -Force

$sizeMb = [math]::Round((Get-Item $target).Length / 1MB, 1)
Write-Host ''
Write-Host "APK ready: $target ($sizeMb MB)" -ForegroundColor Green
Write-Host 'Install on a USB-connected phone with:'
Write-Host "  adb install -r `"$target`""
