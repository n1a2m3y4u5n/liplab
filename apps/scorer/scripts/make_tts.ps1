# Synthesise test recordings with the Windows Korean TTS voice (Microsoft Heami), 16 kHz mono 16-bit WAV.
# These are SYNTHETIC (TTS) recordings for latency and plumbing checks, not human speech; label them as such.
# Usage: powershell -NoProfile -File scripts\make_tts.ps1 -OutDir var\recordings -ListFile scripts\sentences.txt
param(
  [Parameter(Mandatory = $true)][string]$OutDir,
  [Parameter(Mandatory = $true)][string]$ListFile,
  [int[]]$Rates = @(0, -2)
)
Add-Type -AssemblyName System.Speech
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voice = $synth.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -eq 'ko-KR' } | Select-Object -First 1
if (-not $voice) { throw 'no ko-KR voice installed' }
$synth.SelectVoice($voice.VoiceInfo.Name)
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$lines = Get-Content -Encoding UTF8 $ListFile | Where-Object { $_ -match '\S' }
foreach ($line in $lines) {
  $id, $text = $line -split "`t", 2
  foreach ($r in $Rates) {
    $synth.Rate = $r
    $path = Join-Path $OutDir ("tts_{0}_r{1}.wav" -f $id, $r)
    $synth.SetOutputToWaveFile($path, $fmt)
    $synth.Speak($text)
    $synth.SetOutputToNull()
  }
}
$synth.Dispose()
Write-Output ("{0} sentences x {1} rates -> {2}" -f $lines.Count, $Rates.Count, $OutDir)
