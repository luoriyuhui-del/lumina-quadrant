<#
.SYNOPSIS
    在本地 Windows 电脑为 2核2G 云服务器构建 linux/amd64 镜像并导出可上传部署包。
.DESCRIPTION
    1. 强制以 linux/amd64 架构构建 lumina-quadrant-backend 与 lumina-quadrant-frontend 镜像；
    2. 通过 docker save + .NET GZipStream 流式压缩生成 deploy/dist/lumina-images.tar.gz；
    3. 自动整理云端所需的 Compose、环境变量示例、启动脚本与 Caddyfile 至 deploy/dist/bundle/；
    4. 打印可直接复制执行的 scp 上传命令。
.EXAMPLE
    .\deploy\build-and-export.ps1
    .\deploy\build-and-export.ps1 -ServerHost "root@<你的云服务器IP>" -Tag "v2.0"
#>
param(
    [string]$Tag = "latest",
    [string]$Platform = "linux/amd64",
    [string]$ServerHost = "root@<你的云服务器IP>",
    [string]$RemoteDir = "/opt/lumina-quadrant",
    [switch]$SkipBuild,
    [switch]$IncludeBaseImages
)

$ErrorActionPreference = "Stop"

# PowerShell 5.1 中外部命令（如 docker buildx 进度/warning）写入 stderr 会在 ErrorActionPreference=Stop 时误抛异常
# 因此统一通过此包装器执行原生 CLI，仅以退出码判定成功或失败
function Invoke-Native {
    param(
        [Parameter(Mandatory = $true)][scriptblock]$ScriptBlock,
        [Parameter(Mandatory = $true)][string]$ErrorMessage
    )
    $prev = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        & $ScriptBlock
        if ($LASTEXITCODE -ne 0) {
            throw "$ErrorMessage (exit code: $LASTEXITCODE)"
        }
    } finally {
        $ErrorActionPreference = $prev
    }
}

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$DistDir = Join-Path $PSScriptRoot "dist"
$BundleDir = Join-Path $DistDir "bundle"
$TarPath = Join-Path $DistDir "lumina-images.tar"
$GzPath = Join-Path $BundleDir "lumina-images.tar.gz"

$BackendImage = "lumina-quadrant-backend:$Tag"
$FrontendImage = "lumina-quadrant-frontend:$Tag"

Write-Host "==> [1/4] 检查 Docker 环境..." -ForegroundColor Cyan
Invoke-Native -ScriptBlock { docker info *> $null } -ErrorMessage "Docker 未运行，请先启动 Docker / Rancher Desktop。"

New-Item -ItemType Directory -Force -Path $DistDir | Out-Null
New-Item -ItemType Directory -Force -Path $BundleDir | Out-Null

Push-Location $RepoRoot
try {
    $env:LUMINA_IMAGE_TAG = $Tag
    $env:DOCKER_DEFAULT_PLATFORM = $Platform

    # docker-compose.prod.yml 使用 ${VAR:?required} 强制注入密钥（缺失即启动失败），
    # 但 Compose 构建时仍会解析全文，缺变量会直接报错。这里仅为「解析/构建」注入占位值，
    # 占位值不会写进镜像，也不会随 bundle 上传，真实密钥仍由服务器的 .env.prod 提供。
    foreach ($envName in @("LUMINA_MYSQL_ROOT_PASSWORD", "LUMINA_MYSQL_PASSWORD", "LUMINA_REDIS_PASSWORD", "LUMINA_OWNER_PASSWORD")) {
        if ([string]::IsNullOrEmpty([Environment]::GetEnvironmentVariable($envName))) {
            [Environment]::SetEnvironmentVariable($envName, "build-only-placeholder")
        }
    }

    if (-not $SkipBuild) {
        Write-Host "==> [2/4] 正在本地构建 $Platform 生产镜像 ($BackendImage, $FrontendImage)..." -ForegroundColor Cyan
        Invoke-Native -ScriptBlock { docker compose -f docker-compose.prod.yml build } -ErrorMessage "Docker 镜像构建失败。"
    } else {
        Write-Host "==> [2/4] 跳过镜像构建 (-SkipBuild)，直接导出已有镜像..." -ForegroundColor Yellow
    }

    $ImagesToSave = @($BackendImage, $FrontendImage)
    if ($IncludeBaseImages) {
        Write-Host "==>     额外纳入基础镜像 mysql:8.0 与 redis:7.2-alpine (-IncludeBaseImages)..." -ForegroundColor Cyan
        $ImagesToSave += @("mysql:8.0", "redis:7.2-alpine")
    }

    Write-Host "==> [3/4] 导出并流式 gzip 压缩镜像包 ($($ImagesToSave -join ', '))..." -ForegroundColor Cyan
    if (Test-Path $TarPath) { Remove-Item -Force $TarPath }
    if (Test-Path $GzPath) { Remove-Item -Force $GzPath }

    Invoke-Native -ScriptBlock { docker save -o $TarPath @ImagesToSave } -ErrorMessage "docker save 失败，请检查镜像是否存在：$($ImagesToSave -join ', ')"

    # 使用 .NET GZipStream 流式压缩，不依赖外部 gzip.exe 且内存占用极低
    $inStream = [System.IO.File]::OpenRead($TarPath)
    try {
        $outStream = [System.IO.File]::Create($GzPath)
        try {
            $gzipStream = New-Object System.IO.Compression.GZipStream($outStream, [System.IO.Compression.CompressionLevel]::Optimal)
            try {
                $inStream.CopyTo($gzipStream)
            } finally {
                $gzipStream.Dispose()
            }
        } finally {
            $outStream.Dispose()
        }
    } finally {
        $inStream.Dispose()
    }
    Remove-Item -Force $TarPath

    Write-Host "==> [4/4] 整理云端部署文件到 deploy/dist/bundle/ ..." -ForegroundColor Cyan
    Copy-Item -Force (Join-Path $RepoRoot "docker-compose.prod.yml") $BundleDir
    Copy-Item -Force (Join-Path $RepoRoot "docker-compose.2g.yml") $BundleDir
    Copy-Item -Force (Join-Path $RepoRoot ".env.prod.example") $BundleDir
    Copy-Item -Force (Join-Path $PSScriptRoot "server-up.sh") $BundleDir
    Copy-Item -Force (Join-Path $PSScriptRoot "Caddyfile.example") $BundleDir

    # 强制确保上传的 server-up.sh 为 LF 换行符，防止 Linux 执行时报 \r 错误
    $ServerUpDest = Join-Path $BundleDir "server-up.sh"
    $RawSh = [System.IO.File]::ReadAllText($ServerUpDest, [System.Text.UTF8Encoding]::new($false))
    $LfSh = $RawSh -replace "`r`n", "`n"
    [System.IO.File]::WriteAllText($ServerUpDest, $LfSh, [System.Text.UTF8Encoding]::new($false))

    $SizeMb = [Math]::Round((Get-Item $GzPath).Length / 1MB, 1)
    Write-Host ""
    Write-Host "✅ 打包完成！镜像包大小：${SizeMb} MB" -ForegroundColor Green
    Write-Host "产物目录：$BundleDir"
    Write-Host ""
    Write-Host "下一步：将部署包上传到云服务器并一键启动：" -ForegroundColor Yellow
    Write-Host "  1) 在云服务器上建目录：ssh $ServerHost `"mkdir -p $RemoteDir`""
    Write-Host "  2) 上传全部部署文件：  scp -r `"$BundleDir\*`" `"${ServerHost}:${RemoteDir}/`""
    Write-Host "  3) 登录云主机配置并启动："
    Write-Host "     ssh $ServerHost"
    Write-Host "     cd $RemoteDir && chmod +x server-up.sh"
    Write-Host "     cp -n .env.prod.example .env.prod && vim .env.prod"
    Write-Host "     ./server-up.sh --init-swap"
} finally {
    Pop-Location
}
