param(
    [ValidateSet("dev", "build")]
    [string] $Mode = "dev"
)

$ErrorActionPreference = "Stop"

$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
$vswhere = Join-Path ${env:ProgramFiles(x86)} "Microsoft Visual Studio\Installer\vswhere.exe"

if (-not (Test-Path $cargoBin)) {
    throw "Rust toolchain folder was not found: $cargoBin"
}

if (-not (Test-Path $vswhere)) {
    throw "Visual Studio discovery tool was not found: $vswhere"
}

$visualStudioPath = & $vswhere -latest -products "*" -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if ($LASTEXITCODE -ne 0 -or -not $visualStudioPath) {
    throw "Visual Studio C++ build tools were not found."
}

$msvcRoot = Join-Path $visualStudioPath "VC\Tools\MSVC"
$msvcVersion = Get-ChildItem -Path $msvcRoot -Directory | Sort-Object Name -Descending | Select-Object -First 1
if (-not $msvcVersion) {
    throw "MSVC compiler installation was not found under $msvcRoot"
}

$linker = Join-Path $msvcVersion.FullName "bin\Hostx64\x64\link.exe"
if (-not (Test-Path $linker)) {
    throw "MSVC x64 linker was not found: $linker"
}

$env:PATH = "$cargoBin;$env:PATH"
$env:CARGO_TARGET_X86_64_PC_WINDOWS_MSVC_LINKER = $linker

npm run tauri -- $Mode
exit $LASTEXITCODE
