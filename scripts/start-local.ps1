param(
  [string]$ApiKeyCsv = ""
)

$ErrorActionPreference = "Stop"

if (-not $ApiKeyCsv) {
  $candidate = Get-ChildItem -LiteralPath (Get-Location) -Filter "*apiKey*.csv" |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1

  if ($candidate) {
    $ApiKeyCsv = $candidate.FullName
  }
}

if ($ApiKeyCsv) {
  $kv = @{}
  Get-Content -LiteralPath $ApiKeyCsv | ForEach-Object {
    $parts = $_ -split ",", 2
    if ($parts.Count -eq 2) {
      $kv[$parts[0]] = $parts[1]
    }
  }

  if ($kv["apiKey"]) {
    $env:DASHSCOPE_API_KEY = $kv["apiKey"]
  }

  if ($kv["openAiCompatible"]) {
    $env:QWEN_BASE_URL = $kv["openAiCompatible"].TrimEnd("/")
  }
}

if (-not $env:QWEN_MODEL) {
  $env:QWEN_MODEL = "qwen3.7-plus"
}

if (-not (Test-Path -LiteralPath (Join-Path (Get-Location) "node_modules"))) {
  Write-Host "Installing dependencies (first run)..."
  npm install
}

Write-Host "Starting QuotePilot on http://localhost:3000"
Write-Host "Model: $env:QWEN_MODEL"
node server.mjs

