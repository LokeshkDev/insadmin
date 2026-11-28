# Installs Android Command-Line Tools ONLY (No Android Studio IDE needed)
# Run this in PowerShell from the repo root: .\scripts\setup-vscode-android.ps1

$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$SdkRoot = "C:\Android\Sdk"
$CmdlineZip = "$env:TEMP\commandlinetools-win.zip"
$CmdlineUrl = "https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip"

function Download-WithRetry {
    param([string]$Url, [string]$OutFile)
    if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
        & curl.exe -L --retry 5 --retry-delay 3 -C - -o $OutFile $Url
        if ($LASTEXITCODE -ne 0) { throw "curl.exe failed with exit code $LASTEXITCODE" }
    } else {
        Invoke-WebRequest -Uri $Url -OutFile $OutFile -UseBasicParsing
    }
}

Write-Host "1. Creating Android SDK directory at $SdkRoot..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path "$SdkRoot\cmdline-tools" | Out-Null

if (-not (Test-Path "$SdkRoot\cmdline-tools\latest\bin\sdkmanager.bat")) {
    Write-Host "2. Downloading Android Command-Line Tools (no Android Studio)..." -ForegroundColor Cyan
    Download-WithRetry -Url $CmdlineUrl -OutFile $CmdlineZip
    Expand-Archive -Path $CmdlineZip -DestinationPath "$SdkRoot\cmdline-tools\tmp" -Force
    Move-Item "$SdkRoot\cmdline-tools\tmp\cmdline-tools" "$SdkRoot\cmdline-tools\latest" -Force
    Remove-Item "$SdkRoot\cmdline-tools\tmp" -Recurse -Force
    Remove-Item $CmdlineZip -Force
}

$env:ANDROID_HOME = $SdkRoot
$env:Path = "$SdkRoot\cmdline-tools\latest\bin;$SdkRoot\platform-tools;$env:Path"

Write-Host "3. Setting persistent ANDROID_HOME and PATH environment variables..." -ForegroundColor Cyan
[Environment]::SetEnvironmentVariable("ANDROID_HOME", $SdkRoot, "User")
$UserPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($UserPath -notlike "*$SdkRoot\platform-tools*") {
    [Environment]::SetEnvironmentVariable("Path", "$UserPath;$SdkRoot\platform-tools;$SdkRoot\cmdline-tools\latest\bin", "User")
}

Write-Host "4. Accepting Android SDK licenses & installing Platform 34 + Build-Tools 34.0.0..." -ForegroundColor Cyan
$yes = ("y`n" * 20)
$yes | & "$SdkRoot\cmdline-tools\latest\bin\sdkmanager.bat" --licenses | Out-Null
& "$SdkRoot\cmdline-tools\latest\bin\sdkmanager.bat" "platform-tools" "platforms;android-34" "build-tools;34.0.0"

$AndroidDir = Join-Path $PSScriptRoot "..\app\android"
if (-not (Test-Path "$AndroidDir\gradlew.bat")) {
    Write-Host "5. Generating Gradle 8.6 wrapper in app/android..." -ForegroundColor Cyan
    $GradleZip = "$env:TEMP\gradle-8.6-bin.zip"
    $GradleTmp = "$env:TEMP\gradle-8.6-dist"
    $WrapperGen = "$env:TEMP\gradle-wrapper-gen"
    if (-not (Test-Path "$GradleTmp\gradle-8.6\bin\gradle.bat")) {
        Download-WithRetry -Url "https://services.gradle.org/distributions/gradle-8.6-bin.zip" -OutFile $GradleZip
        Expand-Archive -Path $GradleZip -DestinationPath $GradleTmp -Force
    }
    New-Item -ItemType Directory -Force -Path $WrapperGen | Out-Null
    Set-Content -Path "$WrapperGen\settings.gradle" -Value "rootProject.name = 'wrapper-gen'"
    Push-Location $WrapperGen
    & "$GradleTmp\gradle-8.6\bin\gradle.bat" wrapper --gradle-version 8.6 --no-daemon
    Pop-Location
    Copy-Item "$WrapperGen\gradlew" "$AndroidDir\gradlew" -Force
    Copy-Item "$WrapperGen\gradlew.bat" "$AndroidDir\gradlew.bat" -Force
    Copy-Item "$WrapperGen\gradle\wrapper\gradle-wrapper.jar" "$AndroidDir\gradle\wrapper\gradle-wrapper.jar" -Force
    Remove-Item $WrapperGen -Recurse -Force -ErrorAction SilentlyContinue
}

Write-Host "`nDone! Restart VS Code, connect an Android tablet via USB (or start an emulator), and run:" -ForegroundColor Green
Write-Host "  Terminal -> Run Task -> App: Start Metro Bundler" -ForegroundColor Yellow
Write-Host "  Terminal -> Run Task -> App: Run on Android (USB / Emulator)" -ForegroundColor Yellow
