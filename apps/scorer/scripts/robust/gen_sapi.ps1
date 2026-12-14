# Windows 한국어 합성 음성(Heami)으로 texts.json 전부 읽기. 사용: powershell -File gen_sapi.ps1 <texts.json> <out_dir>
param([string]$Json, [string]$OutDir)
Add-Type -AssemblyName System.Speech
$d = Join-Path $OutDir 'sapi-heami'; New-Item -ItemType Directory -Force -Path $d | Out-Null
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -eq 'ko-KR' } | Select-Object -First 1
$s.SelectVoice($v.VoiceInfo.Name)
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$items = Get-Content -Raw -Encoding UTF8 $Json | ConvertFrom-Json
foreach ($t in $items) { $s.SetOutputToWaveFile((Join-Path $d ($t.id + '.wav')), $fmt); $s.Speak($t.text); $s.SetOutputToNull() }
$s.Dispose(); "{0} -> {1}" -f $items.Count, $d
