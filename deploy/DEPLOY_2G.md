# Lumina Quadrant 2.0 — 2核2G 云服务器一键部署手册

> 本方案专为 **2核2G 入门云服务器** 定制：本地打包 `linux/amd64` 镜像 → 上传离线包 → 云端 `--no-build` 秒启，全栈 4 容器（MySQL 8 + Redis 7.2 + Spring Boot 21 + Nginx）内存压至 **~700MB–880MB**，彻底杜绝云端编译 OOM。

---

## 步骤 1：在云主机安全停掉旧项目（保留数据，随时可恢复）

```bash
# 查看端口与容器状态
free -h && df -h
ss -tlnp | grep -E ':80 |:443 '
docker ps -a --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"
docker compose ls
```

- **若旧项目是 Docker Compose 启动**：进入其目录执行 `docker compose down`（**不要加 `-v`**，即可保留全部数据库数据卷）。
- **若旧项目是宿主机 Nginx + 进程**：执行 `sudo systemctl stop nginx && sudo systemctl disable nginx`，再停掉旧项目后端进程。
- **验证 `80` 端口已空闲**：`ss -tlnp | grep ':80 '` 应无输出。

---

## 步骤 2：在本地 Windows 电脑一键打包导出

在项目根目录的 PowerShell 中执行（把 IP 替换为你自己的云主机地址）：

```powershell
.\deploy\build-and-export.ps1 -ServerHost "root@<你的云服务器IP>"
```

脚本会自动完成：
1. 以 `linux/amd64` 架构构建 `lumina-quadrant-backend:latest` 与 `lumina-quadrant-frontend:latest`；
2. 导出并流式压缩为 `deploy/dist/bundle/lumina-images.tar.gz`；
3. 自动把 `docker-compose.prod.yml`、`docker-compose.2g.yml`、`.env.prod.example`、`server-up.sh`（自动转为 LF 换行）、`Caddyfile.example` 全部打包整理好。

---

## 步骤 3：上传部署包到云服务器

直接复制上一步脚本末尾打印好的命令执行：

```powershell
ssh root@<你的云服务器IP> "mkdir -p /opt/lumina-quadrant"
scp -r .\deploy\dist\bundle\* root@<你的云服务器IP>:/opt/lumina-quadrant/
```

---

## 步骤 4：配置 `.env.prod` 并一键启动

登录云主机：

```bash
cd /opt/lumina-quadrant
chmod +x server-up.sh
cp -n .env.prod.example .env.prod
vim .env.prod
```

**无域名（审核期间纯 IP 先跑）推荐填写项**：

```dotenv
LUMINA_WEB_BIND_HOST=0.0.0.0
LUMINA_WEB_PORT=80

# 务必全部改成自己的强密码（不要留 change_me_*）
LUMINA_MYSQL_ROOT_PASSWORD=你的强密码1
LUMINA_MYSQL_PASSWORD=你的强密码2
LUMINA_REDIS_PASSWORD=你的强密码3
LUMINA_OWNER_PASSWORD=你的管理员密码

# 纯 HTTP 阶段必须为 false；上 HTTPS 后改为 true
SESSION_COOKIE_SECURE=false
LUMINA_CORS_ALLOWED_ORIGINS=http://<你的云服务器IP>

# 填入 DeepSeek Key 即启用真实 AI；留空则自动启用免费演示引擎
LUMINA_AI_API_KEY=
```

保存后执行首次一键启动（自动创建 2G Swap + 导入镜像 + 启动 + 打印实时内存）：

```bash
./server-up.sh --init-swap
```

> 确认 `http://<你的云服务器IP>/` 正常打开后，可以 `rm -f lumina-images.tar.gz` 释放云盘空间。

---

## 步骤 5：域名 & 微信小程序过审后，1 分钟切入正式 HTTPS

1. 将域名 A 记录解析到云服务器公网 IP，并确保云安全组放行 `80` 和 `443` 端口；
2. 在云主机安装轻量级 **Caddy**，参考 `Caddyfile.example` 写入 `/etc/caddy/Caddyfile` 并 `sudo systemctl reload caddy`；
3. 修改 `.env.prod` 中的 4 行配置：
   ```dotenv
   LUMINA_WEB_BIND_HOST=127.0.0.1
   LUMINA_WEB_PORT=18088
   SESSION_COOKIE_SECURE=true
   LUMINA_CORS_ALLOWED_ORIGINS=https://你的域名
   ```
4. 平滑重启容器（不丢任何数据）：
   ```bash
   ./server-up.sh
   ```
5. 在微信公众平台后台将 `https://你的域名` 加入 `request 合法域名`，本地构建小程序时指定 `VITE_API_BASE_URL=https://你的域名` 即可真机全功能畅玩！
