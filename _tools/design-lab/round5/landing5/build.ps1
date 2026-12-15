# Builds scroll.html (the landing page) from index.html + scroll-tail.js + below.* + nav.html.
# Optional: -Bundle <path> also writes one self-contained file with the font and logo inside.
# Windows PowerShell 5.1:  & .\build.ps1   or   & .\build.ps1 -Bundle "$env:TEMP\landing.html"
param([string]$Bundle = '')
$ErrorActionPreference = 'Stop'
$d = $PSScriptRoot
$u = New-Object Text.UTF8Encoding($false)
$src = [IO.File]::ReadAllLines("$d\index.html", $u)
$cut = ($src | Select-String -SimpleMatch 'const HOLD=[' | Select-Object -First 1).LineNumber - 1
$head = $src[0..($cut - 1)] | Where-Object { -not $_.StartsWith('const pb=') -and -not $_.StartsWith('const icon=') -and -not $_.StartsWith('const cta=') }
$h = ($head -join "`n")
function Swap([string]$a, [string]$b) {
  if (-not $script:h.Contains($a)) { throw "missing: $a" }
  $script:h = $script:h.Replace($a, $b)
}
$css = [IO.File]::ReadAllText("$d\below.css", $u)
$html = [IO.File]::ReadAllText("$d\below.html", $u)
$js = [IO.File]::ReadAllText("$d\below.js", $u)
$nav = [IO.File]::ReadAllText("$d\nav.html", $u).Trim()
Swap 'html,body{height:100%;background:var(--bg)}' 'html,body{background:var(--bg)}'
Swap 'color:var(--ink);overflow:hidden;word-break' 'color:var(--ink);overflow-x:clip;word-break'
Swap '--white:#fff;' '--white:#fff;--sky:#BCD7FF;'
Swap '</style>' "#run{position:relative}`n#stage{position:sticky;top:0;height:100vh;overflow:hidden}`n$css</style>"
$h = [regex]::Replace($h, '<nav>.*?</nav>', $nav)
Swap '<div id="fit">' '<main><div id="run"><div id="stage"><div id="fit">'
Swap "</div>`n<script>" "</div></div></div>`n$html</main>`n<script>"
# titles hand over with almost no empty gap, because the reader can stop anywhere
Swap 'o=1-clamp(t/.32);y=-14*clamp(t/.32)' 'o=1-clamp((t-.08)/.2);y=-14*clamp((t-.08)/.2)'
Swap 'o=clamp((t-.5)/.5);y=18*(1-out(o))' 'o=clamp((t-.24)/.2);y=18*(1-out(o))'
Swap 'const o=open(f)' 'const o=mouthAt(f)'
# closing the mouth and splitting into keys overlap more, so no stop looks empty
Swap 'b===1?clamp(t/.42):a===1?clamp((t-.5)/.5):t' 'b===1?clamp(t/.4):a===1?clamp((t-.42)/.58):t'
Swap 'b===1?clamp((t-.36)/.64):clamp(t/.6)' 'b===1?clamp((t-.2)/.8):clamp(t/.66)'
$tail = [IO.File]::ReadAllText("$d\scroll-tail.js", $u)
$tail = ($tail -split "`n" | Where-Object { -not $_.StartsWith("document.getElementById('next')") }) -join "`n"
$out = $h + $tail.Replace('</script>', "$js</script>")
[IO.File]::WriteAllText("$d\scroll.html", $out, $u)
"ok scroll.html $($out.Length)"
if ($Bundle) {
  $f = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$d\..\brand\assets\PretendardVariable.woff2"))
  $l = [Convert]::ToBase64String([IO.File]::ReadAllBytes("$d\..\brand\lockup-ko.svg"))
  $b = $out.Replace('url(../brand/assets/PretendardVariable.woff2)', "url(data:font/woff2;base64,$f)").Replace('src="../brand/lockup-ko.svg"', "src=`"data:image/svg+xml;base64,$l`"")
  [IO.File]::WriteAllText($Bundle, $b, $u)
  "ok bundle $($b.Length) -> $Bundle"
}
