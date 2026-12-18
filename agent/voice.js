// Use the installed Windows speech recognizer. Only the resulting transcript is returned.
const { execFile } = require('node:child_process')
const path = require('node:path')
const fallback =
  'Диктовка недоступна. Поставьте курсор в поле задачи и нажмите Win + H в Windows.'
const script = String.raw`
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$locale = [Globalization.CultureInfo]::CurrentUICulture
$engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($locale)
try {
  $engine.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $engine.SetInputToDefaultAudioDevice()
  $result = $engine.Recognize([TimeSpan]::FromSeconds(9))
  if ($result) { [Console]::Write($result.Text) }
} finally { $engine.Dispose() }
`
module.exports = function dictate(done) {
  if (process.platform !== 'win32') {
    const t = setTimeout(() => done('', fallback), 0)
    return { kill: () => clearTimeout(t) }
  }
  const exe = path.join(
    process.env.SystemRoot,
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  )
  return execFile(
    exe,
    ['-NoProfile', '-NonInteractive', '-Command', script],
    {
      timeout: 22000,
      windowsHide: true,
      maxBuffer: 16384,
    },
    (error, text) => {
      if (error) return done('', fallback)
      done(text.trim(), text.trim() ? '' : 'Не расслышал. Попробуйте ещё раз.')
    },
  )
}
