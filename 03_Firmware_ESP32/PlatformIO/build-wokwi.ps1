$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$pio = Get-Command pio -ErrorAction SilentlyContinue
$extensionPio = Join-Path $env:USERPROFILE '.platformio/penv/Scripts/pio.exe'
if ($pio) {
    & $pio.Source run -d $project -e bin_wokwi_001
} elseif (Test-Path -LiteralPath $extensionPio) {
    & $extensionPio run -d $project -e bin_wokwi_001
} else {
    py -3.12 -m platformio run -d $project -e bin_wokwi_001
}
exit $LASTEXITCODE
