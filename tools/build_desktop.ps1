param([switch]$Local, [switch]$Check)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$project = Join-Path $root 'apps\wpf\Filmora.csproj'
$dist = Join-Path $root 'dist'
$target = Join-Path $dist 'desktop'
$testProject = Join-Path $root 'tests\wpf\Checks.csproj'
$files = @('Filmora.exe','Filmora.dll','Filmora.deps.json','Filmora.runtimeconfig.json','LibVLCSharp.dll','LibVLCSharp.WPF.dll')
function Invoke-FilmoraBuild {
    & dotnet @args
    if ($LASTEXITCODE) { throw "dotnet failed: $args" }
}
function Set-FilmoraHome([string]$folder) {
    $hostIP = (Get-Content "$root\.local\settings.json" -Raw | ConvertFrom-Json).host
    [IO.File]::WriteAllText("$folder\home.txt",$hostIP)
    if(Test-Path "$root\.local\artwork.json") {
        Copy-Item "$root\.local\artwork.json","$root\assets\scene-*.jpg" $folder
    }
}
New-Item $dist -ItemType Directory -Force | Out-Null
if($Check) {
    $hostIP = (Get-Content "$root\.local\settings.json" -Raw | ConvertFrom-Json).host
    Invoke-FilmoraBuild run --project $testProject -- $hostIP
    Invoke-FilmoraBuild build $project -c Debug --nologo
    $debug = Join-Path $root 'apps\wpf\bin\Debug\net10.0-windows'
    Set-FilmoraHome $debug
    $probe = Join-Path $dist 'desktop-probe'
    New-Item $probe -ItemType Directory -Force | Out-Null
    [IO.File]::WriteAllText("$probe\host.txt",$hostIP)
    [IO.File]::WriteAllLines("$probe\hu.forced.srt",@('1','00:00:00,000 --> 00:00:12,000','Filmora',''))
    & ffmpeg.exe -y -loglevel error -f lavfi -i 'color=c=0x20324b:s=640x360:r=24:d=14' -f lavfi -i 'anullsrc=channel_layout=stereo:sample_rate=48000:d=14' -i "$probe\hu.forced.srt" -map 0:v -map 1:a -map 1:a -map 2:s -metadata:s:a:0 language=eng -metadata:s:a:1 language=hun -metadata:s:s:0 language=hun -metadata:s:s:0 'title=Magyar forced' -disposition:s:0 forced -c:v libx264 -preset ultrafast -c:a aac -c:s srt "$probe\desktop-test.mkv"
    if($LASTEXITCODE){throw 'ffmpeg failed'}
    $env:FILMORA_TEST_DIR = $probe
    try {
        $log = Join-Path $probe 'desktop-check.txt'
        [IO.File]::WriteAllText($log,'')
        $process = Start-Process "$debug\Filmora.exe" -PassThru
        if(!$process.WaitForExit(60000)){throw 'UI check timed out'}
        Get-Content $log -Encoding utf8
        if($process.ExitCode -ne 0 -or (Get-Content $log -Tail 1) -ne 'PASS'){throw 'UI check failed'}
    } finally { Remove-Item Env:FILMORA_TEST_DIR -ErrorAction SilentlyContinue }
} else {
    Invoke-FilmoraBuild run --project $testProject
}
Invoke-FilmoraBuild publish $project -c Release -r win-x64 --no-self-contained -p:ContinuousIntegrationBuild=true -o $target --nologo
Copy-Item "$root\docs\wpf\README.md" "$target\README.md"
Copy-Item "$root\LICENSE" "$target\LICENSE"
Copy-Item "$root\docs\wpf\LGPL-2.1.txt" "$target\LGPL-2.1.txt"
$include = ($files + 'README.md' + 'LICENSE' + 'LGPL-2.1.txt') | ForEach-Object {Join-Path $target $_}
Compress-Archive -LiteralPath $include -DestinationPath "$dist\Filmora-Desktop-win-x64.zip" -Force
if($Local){Set-FilmoraHome $target}
Write-Host "Filmora: $target\Filmora.exe"
