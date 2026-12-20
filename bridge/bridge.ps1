# גשר בין "לוח בטחונות" לתור הוואטסאפ של המשרד.
# חלון המאסטר מריץ אותו בתחילת כל סבב. הוא:
#   1. מעדכן באתר תזכורות שכבר נשלחו (הקובץ עבר ל-sent) או נכשלו (failed).
#   2. מושך תזכורות שהגיע זמנן, וכותב לכל אחת קובץ לתור, לצ'אט הפרטי של הנמען.
# שקט כשאין מה לעשות. קוד הגישה נמצא רק ב-bridge.config.json המקומי.
param([switch]$SelfTest)
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false) } catch {}
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$utf8 = New-Object System.Text.UTF8Encoding($false)
$israel = [TimeZoneInfo]::FindSystemTimeZoneById('Israel Standard Time')
$label = 'לוח בטחונות'

function Get-SafeName([string]$s) {
  $n = ($s -replace '[\\/:*?"<>|\x00-\x1F]', '-').Trim().TrimEnd('.')
  if ($n.Length -gt 60) { $n = $n.Substring(0, 60).Trim() }
  if (-not $n) { $n = 'לקוח' }
  return $n
}

function New-QueueFile($reminder, [string]$chat, [datetime]$utcNow, [int]$offset) {
  $t = [TimeZoneInfo]::ConvertTimeFromUtc($utcNow.AddSeconds($offset), $israel)
  $name = '{0} - {1} - {2}.md' -f $t.ToString('yyyyMMdd-HHmmss'), $label, (Get-SafeName $reminder.client_name)
  $lines = ([string]$reminder.text -replace "`r`n", "`n" -replace "`r", "`n") -split "`n"
  $text = ($lines | ForEach-Object { if ($_.Trim() -eq '---') { '—' } else { $_ } }) -join "`n"
  $content = "chat: $chat`ncheck: private`n---`n$text`n"
  return @{ name = $name; content = $content }
}

function ConvertTo-AsciiJson($obj) {
  $json = $obj | ConvertTo-Json -Compress
  return [regex]::Replace($json, '[^\x20-\x7E]', { param($m) '\u{0:x4}' -f [int][char]$m.Value })
}

function ConvertFrom-RpcJson([string]$txt) {
  # PowerShell 5.1 לא מפרק מערך JSON לפריטים; מפרקים ידנית. ריק = אפס פריטים.
  if (-not $txt -or $txt -eq 'null') { return ,@() }
  $parsed = ConvertFrom-Json $txt
  return ,@($parsed | ForEach-Object { $_ })
}

if ($SelfTest) {
  $now = [datetime]::SpecifyKind([datetime]'2026-12-20T20:00:00', 'Utc')
  $r = @{ client_name = 'משפחת "כהן"/לוי'; text = "תזכורת: שובר מקורי – משפחת `"כהן`"/לוי`r`n---`nשורה אחרונה" }
  $a = New-QueueFile $r 'אבינתן פרידלנדר' $now 0
  $b = New-QueueFile $r 'אבינתן פרידלנדר' $now 1
  $two = ConvertFrom-RpcJson '[{"x":"a"},{"x":"b"}]'
  ConvertTo-AsciiJson @{ name = $a.name; content = $a.content; second = $b.name; emptyCount = (ConvertFrom-RpcJson '[]').Count; twoCount = $two.Count; twoFirst = $two[0].x }
  exit 0
}

$statePath = Join-Path $here 'bridge.state.json'
function Save-State([string]$result, [string]$err) {
  $s = @{ lastRun = (Get-Date).ToUniversalTime().ToString('o'); result = $result; error = $err; computer = $env:COMPUTERNAME }
  [IO.File]::WriteAllText($statePath, ($s | ConvertTo-Json), $utf8)
}

try {
  $cfg = [IO.File]::ReadAllText((Join-Path $here 'bridge.config.json'), $utf8) | ConvertFrom-Json
  $queue = $cfg.queueDir
  if (-not [IO.Path]::IsPathRooted($queue)) { $queue = [IO.Path]::GetFullPath((Join-Path $here $queue)) }
  if (-not (Test-Path -LiteralPath $queue)) { throw "תיקיית התור לא נמצאה: $queue" }

  function Invoke-Rpc([string]$fn, $body) {
    $json = $body | ConvertTo-Json -Compress
    $resp = Invoke-WebRequest -UseBasicParsing -Method Post -Uri "$($cfg.url)/rest/v1/rpc/$fn" `
      -Headers @{ apikey = $cfg.publishableKey } -ContentType 'application/json; charset=utf-8' `
      -Body ($utf8.GetBytes($json)) -TimeoutSec 30
    $txt = $utf8.GetString($resp.RawContentStream.ToArray())
    return ,(ConvertFrom-RpcJson $txt)
  }
  function Send-Report($id, [string]$status, [string]$file) {
    [void](Invoke-Rpc 'bridge_report' @{ p_token = $cfg.token; p_id = $id; p_status = $status; p_file = $file })
  }

  # 1. מה כבר נשלח או נכשל
  foreach ($q in (Invoke-Rpc 'bridge_queued' @{ p_token = $cfg.token })) {
    if (Test-Path -LiteralPath (Join-Path (Join-Path $queue 'sent') $q.queue_file)) {
      Send-Report $q.id 'sent' $q.queue_file; Write-Output "נשלחה: $($q.queue_file)"
    } elseif (Test-Path -LiteralPath (Join-Path (Join-Path $queue 'failed') $q.queue_file)) {
      Send-Report $q.id 'failed' $q.queue_file; Write-Output "נכשלה: $($q.queue_file)"
    }
  }

  # 2. תזכורות שהגיע זמנן
  $now = (Get-Date).ToUniversalTime()
  $offset = 0
  foreach ($r in (Invoke-Rpc 'bridge_claim' @{ p_token = $cfg.token })) {
    $chat = $cfg.chats.($r.recipient)
    if (-not $chat) {
      Send-Report $r.id 'pending' $null
      Write-Output "אין שם צ'אט לנמען '$($r.recipient)' ב-bridge.config.json. התזכורת ממתינה."
      continue
    }
    $tmp = $null; $reported = $false
    try {
      do { $f = New-QueueFile $r $chat $now $offset; $offset++ } while (Test-Path -LiteralPath (Join-Path $queue $f.name))
      # קודם רושמים בשרת, ורק אחר כך כותבים קובץ: כך אף תזכורת לא נכתבת לתור פעמיים
      Send-Report $r.id 'queued' $f.name
      $reported = $true
      $tmp = Join-Path $queue ($f.name + '.tmp')
      [IO.File]::WriteAllText($tmp, $f.content, $utf8)
      Move-Item -LiteralPath $tmp -Destination (Join-Path $queue $f.name)
      Write-Output "נכנסה לתור: $($f.name)"
    } catch {
      if ($tmp -and (Test-Path -LiteralPath $tmp)) { Remove-Item -LiteralPath $tmp -Force }
      if ($reported) { try { Send-Report $r.id 'pending' $null } catch { } }
      Write-Output "לא הצלחתי לכתוב לתור ($($_.Exception.Message)). התזכורת תנסה שוב בסבב הבא."
    }
  }
  Save-State 'ok' $null
} catch {
  Save-State 'error' $_.Exception.Message
  Write-Output "גשר לוח בטחונות: תקלה – $($_.Exception.Message)"
  exit 1
}
