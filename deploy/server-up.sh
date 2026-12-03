#!/usr/bin/env bash
set -euo pipefail

# Lumina Quadrant 2.0 — 2核2G 云服务器一键导入与启动脚本
# 用法：
#   chmod +x server-up.sh
#   ./server-up.sh               # 常规导入镜像并启动
#   ./server-up.sh --init-swap   # 首次运行推荐：若无 Swap 则自动挂 2G Swap 防 OOM

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

INIT_SWAP=false
for arg in "$@"; do
  case "$arg" in
    --init-swap)
      INIT_SWAP=true
      ;;
    -h|--help)
      echo "用法: $0 [--init-swap]"
      exit 0
      ;;
    *)
      echo "❌ 未知参数: $arg"
      exit 1
      ;;
  esac
done

echo "==> [1/6] 检查 Docker 与 Compose..."
command -v docker >/dev/null 2>&1 || { echo "❌ 未检测到 docker，请先安装 Docker Engine。"; exit 1; }
docker compose version >/dev/null 2>&1 || { echo "❌ 未检测到 docker compose v2 插件。"; exit 1; }

if [ "$INIT_SWAP" = true ]; then
  echo "==> [2/6] 检查 Swap 缓冲..."
  if [ -n "$(swapon --show 2>/dev/null || true)" ]; then
    echo "✅ 已存在 Swap，跳过创建："
    swapon --show
  else
    echo "⚙️  正在创建 2G Swap 文件 (/swapfile)..."
    SUDO=""
    if [ "$(id -u)" -ne 0 ]; then SUDO="sudo"; fi
    $SUDO fallocate -l 2G /swapfile 2>/dev/null || $SUDO dd if=/dev/zero of=/swapfile bs=1M count=2048 status=progress
    $SUDO chmod 600 /swapfile
    $SUDO mkswap /swapfile
    $SUDO swapon /swapfile
    if ! grep -q '/swapfile' /etc/fstab; then
      echo '/swapfile none swap sw 0 0' | $SUDO tee -a /etc/fstab >/dev/null
    fi
    echo "✅ 2G Swap 已启用！"
  fi
else
  echo "==> [2/6] 跳过 Swap 初始化（首次部署2G服务器推荐加 --init-swap）"
fi

echo "==> [3/6] 校验 .env.prod 配置..."
if [ ! -f ".env.prod" ]; then
  echo "❌ 未找到 .env.prod！请先执行："
  echo "   cp .env.prod.example .env.prod && vim .env.prod"
  exit 1
fi

if grep -q 'change_me_' .env.prod; then
  echo "❌ 检测到 .env.prod 中仍有默认占位密码 (change_me_*)！"
  echo "   为避免公网裸奔被扫，请先修改全部 change_me_* 密码后再启动。"
  exit 1
fi

echo "==> [4/6] 检查并导入离线镜像包..."
if [ -f "lumina-images.tar.gz" ]; then
  echo "📦 正在导入 lumina-images.tar.gz（耗时约 10~30 秒）..."
  gzip -dc lumina-images.tar.gz | docker load
  echo "✅ 镜像导入完成。"
else
  echo "ℹ️  当前目录未发现 lumina-images.tar.gz，将直接使用本机已存在的镜像。"
fi

echo "==> [5/6] 启动 Lumina Quadrant 2.0 (2G 瘦身模式，跳过云端编译)..."
docker compose --env-file .env.prod -f docker-compose.prod.yml -f docker-compose.2g.yml up -d --no-build

echo "==> [6/6] 等待后端与前端健康检查就绪..."
for i in $(seq 1 40); do
  BACKEND_STATUS=$(docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}running{{end}}' lumina-quadrant-prod-backend-1 2>/dev/null || echo "starting")
  FRONTEND_STATUS=$(docker inspect --format='{{if .State.Health}}{{.State.Health.Status}}{{else}}running{{end}}' lumina-quadrant-prod-frontend-1 2>/dev/null || echo "starting")
  if [ "$BACKEND_STATUS" = "healthy" ] && [ "$FRONTEND_STATUS" = "healthy" ]; then
    echo "✅ 所有核心容器均已 Healthy！"
    break
  fi
  printf "   [%02d/40] backend=%s frontend=%s\n" "$i" "$BACKEND_STATUS" "$FRONTEND_STATUS"
  sleep 3
done

echo ""
echo "=== 容器状态 ==="
docker compose --env-file .env.prod -f docker-compose.prod.yml -f docker-compose.2g.yml ps

echo ""
echo "=== 实时内存与 CPU 占用 ==="
docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}" \
  $(docker compose --env-file .env.prod -f docker-compose.prod.yml -f docker-compose.2g.yml ps -q)

echo ""
echo "🎉 启动完成！提示：如果导入完成且空间紧张，可删除 lumina-images.tar.gz 释放磁盘空间。"
