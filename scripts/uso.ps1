# Uso do Clipy no terminal: semana atual vs limite, por modelo e por agente (7 dias).
# Lê GET /api/usage do Clipy a correr (porta 8877 por defeito).
#   powershell -File scripts\uso.ps1 [-Port 8877]
param([int]$Port = 8877)

$ErrorActionPreference = 'Stop'
$base = "http://127.0.0.1:$Port"
try {
  $u = Invoke-RestMethod "$base/api/usage"
  $snap = Invoke-RestMethod "$base/api/snapshot"
} catch {
  Write-Host "O Clipy não está a responder em $base. Está aberto?" -ForegroundColor Red
  exit 1
}

function Tok([double]$n) { if ($n -ge 1e6) { '{0:N1}M' -f ($n / 1e6) } else { '{0:N0}k' -f ($n / 1e3) } }
function Usd([double]$n) { '${0:N2}' -f $n }
function Day($ms) { if ($ms) { [DateTimeOffset]::FromUnixTimeMilliseconds([int64]$ms).LocalDateTime.ToString('ddd dd MMM HH:mm') } else { '-' } }

# ── Semana ──
$w = $u.week
$pct = [math]::Round($w.pct * 100)
$width = 40
$fill = [math]::Min($width, [math]::Round($w.pct * $width))
$color = if ($pct -ge 90) { 'Red' } elseif ($pct -ge 70) { 'Yellow' } else { 'Green' }
Write-Host ''
Write-Host 'SEMANA ATUAL' -ForegroundColor Cyan
Write-Host -NoNewline '  ['
Write-Host -NoNewline ('#' * $fill) -ForegroundColor $color
Write-Host -NoNewline ('.' * ($width - $fill))
Write-Host ("]  {0}%  {1} de {2} tokens  ~{3}" -f $pct, (Tok $w.tokens), (Tok $w.limit), (Usd $w.costUsd))
if ($w.start) { Write-Host ("  começou {0} · reinicia {1}" -f (Day $w.start), (Day $w.resetsAt)) -ForegroundColor DarkGray }
else { Write-Host '  ainda não começou (começa na próxima mensagem)' -ForegroundColor DarkGray }

# ── Por modelo ──
Write-Host ''
Write-Host 'POR MODELO · 7 DIAS' -ForegroundColor Cyan
$u.models.PSObject.Properties | Sort-Object { $_.Value.costUsd } -Descending | ForEach-Object {
  $m = $_.Value
  [pscustomobject]@{ Modelo = $_.Name; Respostas = $m.turns; Input = Tok $m.input; Output = Tok $m.output; Cache = Tok $m.cacheRead; Custo = Usd $m.costUsd }
} | Format-Table -AutoSize | Out-String -Width 200 | Write-Host

# ── Por agente ──
Write-Host 'POR AGENTE · 7 DIAS' -ForegroundColor Cyan
$names = @{}; foreach ($a in $snap.agents) { $names[$a.id] = $a.name }
$u.agents.PSObject.Properties | Sort-Object { $_.Value.tokens } -Descending | ForEach-Object {
  $a = $_.Value
  [pscustomobject]@{ Agente = ($names[$_.Name], $_.Name | Where-Object { $_ } | Select-Object -First 1); Respostas = $a.turns; Tokens = Tok $a.tokens; Custo = (Usd $a.costUsd) + $(if ($a.estimated) { ' (est.)' } else { '' }) }
} | Format-Table -AutoSize | Out-String -Width 200 | Write-Host

Write-Host ("TOTAL 7 DIAS: {0} respostas · {1} tokens · {2}" -f $u.totals.turns, (Tok $u.totals.tokens), (Usd $u.totals.costUsd))
Write-Host '(tokens = input + output + escrita de cache; o custo é estimado pelos preços da API quando a conta é por subscrição)' -ForegroundColor DarkGray
