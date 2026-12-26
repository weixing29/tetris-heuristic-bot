param([string]$Zig="zig.exe")
$ErrorActionPreference="Stop"
$Zig=(Get-Command $Zig).Source
function Invoke-ZigBuild {
    & $Zig @args
    if ($LASTEXITCODE) {throw "Zig failed ($LASTEXITCODE)"}
}
Push-Location $PSScriptRoot
try {
    $lib=Join-Path (Split-Path $Zig) "lib/libc/mingw/lib32"
    New-Item -ItemType Directory -Force build | Out-Null
    foreach ($name in "user32","kernel32","gdi32") {
        Invoke-ZigBuild dlltool -m i386 -k -d "$lib/$name.def" -l "build/$name.lib"
    }
    Invoke-ZigBuild rc /fo build/app.res app.rc
    Invoke-ZigBuild cc -target x86-windows-gnu -Os -ffreestanding -fno-stack-protector -DSTANDALONE -c main.c -o build/main.obj
    Invoke-ZigBuild lld-link /machine:x86 '/subsystem:windows,6.01' /entry:start /out:build/BlockRush.exe build/main.obj build/app.res build/user32.lib build/kernel32.lib build/gdi32.lib
    Invoke-ZigBuild cc -target x86-windows-gnu -O2 -UNDEBUG test.c -o build/test.exe
    & ./build/test.exe
    if ($LASTEXITCODE) {throw "Regression test failed"}
} finally {Pop-Location}

