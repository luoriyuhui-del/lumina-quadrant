# Lumina Quadrant 2.0 — 阿里云 2核2G（宝塔面板）保姆级部署手册

> 本手册专为 **阿里云 2核2G 云服务器 + 宝塔面板（BT Panel）** 定制。全程尽量通过宝塔图形界面操作，仅在必须执行脚本处使用宝塔内置「终端」，实现：
> 1. **无损停掉旧项目（WeatherVision 观象台）**，保留原数据随时可一键恢复；
> 2. **本地打包 + 宝塔上传 + 云端零编译秒启**，彻底避免 2G 内存编译 OOM 卡死；
> 3. **域名与微信小程序审核前（纯 IP）→ 过审后（宝塔 Nginx 一键免费 HTTPS）** 平滑无缝切换。

---

## 阶段一：在宝塔面板安全停掉旧项目，腾出内存与 80 端口（不丢数据！）

> **核心原则**：只「停止」运行、释放内存和 `80` 端口，**不要卸载软件、不要删除数据库、不要勾选删除 Docker 数据卷**，这样以后想恢复 WeatherVision 随时 1 分钟就能切回来。

### 1. 检查并停止旧项目的 Docker 容器（如有）
1. 登录宝塔面板，点击左侧菜单 **「Docker」**。
2. 分别查看 **「Compose」** 和 **「容器」** 列表：
   - 如果看到 WeatherVision 相关项目/容器，点击右侧操作栏的 **「停止」**（切勿点“删除卷”）。
   - 如果容器之前配了开机自启，可以在宝塔「终端」执行下面命令关闭自启（防止服务器重启后自己拉起来抢 `80` 端口）：
     ```bash
     docker update --restart=no <旧容器名1> <旧容器名2>
     ```

### 2. 检查并停止宝塔托管的站点、Nginx 与旧后端服务
1. 点击左侧 **「网站」**：
   - 查看 **「PHP项目 / 静态」**、**「Node项目」**、**「Java项目」**、**「Python项目」**、**「反向代理」** 几个标签页，如果看到 WeatherVision 对应的站点或后端服务，点击状态列的开关将其 **「停用 / 停止」**。
2. 点击左侧 **「软件商店」→「已安装」**：
   - 找到 **Nginx** → 点击右侧 **「设置」** → 点击 **「停止」**（⚠️ 审核期间纯 IP 直连需要把 `80` 端口让给 Lumina 容器；等域名过审后再重新启动宝塔 Nginx 做 HTTPS 反代！）。
   - 如果「已安装」里还有 **MySQL**、**Redis**、**PM2 管理器** 且此时没有其它在跑的网站依赖它们，也一并点 **「设置」→「停止」**（只是停止进程腾出 300MB–600MB 内存，**不要点卸载**，数据会完好保留在磁盘里）。

### 3. 在宝塔内置「终端」确认 80 端口和内存已释放干净
点击宝塔左侧菜单 **「终端」**，粘贴下面命令回车：

```bash
free -h && df -h / && ss -tlnp | grep -E ':80 |:443 '
```

**看到以下结果就代表清理成功：**
- `free -h` 中 `available` 可用内存明显回升（通常回到 `1.1Gi ~ 1.5Gi` 左右）；
- `df -h /` 根目录可用磁盘空间建议至少剩 `5G` 以上；
- `ss -tlnp | grep -E ':80 |:443 '` **没有任何输出**（说明 `80` 端口已彻底空闲！）。

---

## 阶段二：给 2核2G 云主机挂 2G Swap 防 OOM（宝塔界面 10 秒搞定）

> 下面两种方式 **二选一** 即可（推荐方式 A，纯鼠标点击）：

- **方式 A（宝塔图形界面，推荐）**：
  1. 宝塔左侧 **「软件商店」** → 搜索并安装官方免费插件 **「Linux 工具箱」**；
  2. 打开 **「Linux 工具箱」** → 切到 **「Swap / 虚拟内存」** 标签；
  3. 填入 `2048` MB → 点击 **「确定」**，看到 Swap 变为 `2048 MB` 即完成。
- **方式 B（终端脚本自动建）**：
  什么都不用先做，阶段五执行 `./server-up.sh --init-swap` 时脚本会自动检测并创建 2G Swap。

---

## 阶段三：确认阿里云安全组 & 宝塔防火墙已放行 80 端口

1. **阿里云控制台**：进入 ECS 实例 → **「安全组」→「配置规则」→「入方向」**，确认已放行：
   - `80/80`（审核期纯 IP 访问 Web）
   - `443/443`（后续域名 HTTPS 访问，可顺手一起放行）
2. **宝塔面板**：点击左侧 **「安全」** → 确认系统防火墙里的 `80`（和 `443`）处于放行状态。
3. **安全铁律**：**切勿**对外放行 `3306`（MySQL）、`6379`（Redis）、`8082`（Java 后端）！我们的 Docker 配置已将其锁死在容器内网。

---

## 阶段四：通过宝塔「文件」上传本地离线部署包（无需命令行 scp）

猫猫已经在你本地电脑的以下目录把所有文件打包整理好啦：

```text
d:\Github-repos\lumina-quadrant\deploy\dist\bundle\
├── lumina-images.tar.gz       ← 本地打好的前后端 linux/amd64 生产镜像离线包
├── docker-compose.prod.yml    ← 生产主编排文件
├── docker-compose.2g.yml      ← 2核2G 专属内存瘦身 + 日志轮转覆写文件
├── .env.prod.example          ← 环境变量模板
├── server-up.sh               ← 云端一键导入 & 启动脚本（已转 LF 换行）
└── Caddyfile.example          ← 备用 Caddy HTTPS 模板（宝塔用户可忽略）
```

### 上传步骤（纯宝塔鼠标操作）
1. 打开宝塔左侧 **「文件」**；
2. 在顶部路径栏输入 `/opt` 回车，点击左上角 **「新建」→「新建目录」**，名称填 `lumina-quadrant`，然后双击进入 `/opt/lumina-quadrant`；
3. 点击左上角 **「上传」** → 将本地 `deploy\dist\bundle\` 文件夹里的 **全部 6 个文件** 拖进上传窗口，点击 **「开始上传」** 等待全部 100% 完成。

### 图形化配置 `.env.prod`（告别 vim！）
1. 在宝塔「文件」`/opt/lumina-quadrant/` 列表中，找到 `.env.prod.example`；
2. 勾选或点右侧菜单 **「复制」**，粘贴到当前目录后，将副本重命名为 **`.env.prod`**；
3. 双击打开 **`.env.prod`**，用宝塔自带编辑器修改以下几处关键配置，然后点左上角 **「保存」**：

```dotenv
# 1) 审核期间通过公网 IP 直接暴露 80 端口
LUMINA_WEB_BIND_HOST=0.0.0.0
LUMINA_WEB_PORT=80
LUMINA_IMAGE_TAG=latest

# 2) 把下面 4 个 change_me_* 全部改成你自己的强密码（否则启动脚本会拒绝启动！）
LUMINA_MYSQL_ROOT_PASSWORD=替换成你的强密码1
LUMINA_MYSQL_DATABASE=lumina_quadrant
LUMINA_MYSQL_USER=lumina
LUMINA_MYSQL_PASSWORD=替换成你的强密码2
LUMINA_REDIS_PASSWORD=替换成你的强密码3
LUMINA_REDIS_ENABLED=true
LUMINA_OWNER_USERNAME=owner
LUMINA_OWNER_PASSWORD=替换成你的管理员登录密码

# 3) 纯 IP HTTP 阶段必须为 false（否则浏览器无法写入登录 Cookie）
SESSION_COOKIE_SECURE=false

# 4) OpenAI 兼容大模型配置：
#    - 填上你的 DeepSeek API Key 即开启真实 LIVE AI；
#    - 留空则自动切换为零成本启发式演示引擎（不花一分钱也能完整体验）
LUMINA_AI_ENABLED=true
LUMINA_AI_BASE_URL=https://api.deepseek.com/v1
LUMINA_AI_API_KEY=
LUMINA_AI_MODEL=deepseek-chat
LUMINA_AI_TIMEOUT_SECONDS=45
LUMINA_AI_RATE_LIMIT_PER_HOUR=30
LUMINA_AI_DEMO_RATE_LIMIT_PER_HOUR=10
LUMINA_AI_GLOBAL_DAILY_LIVE_LIMIT=300
LUMINA_AI_MAX_TOKENS=1500
LUMINA_AI_DEMO_FALLBACK=true

# 5) 填入你的公网访问来源（必须与浏览器地址栏完全一致，末尾不加斜杠）
LUMINA_CORS_ALLOWED_ORIGINS=http://<你的云服务器IP>
LUMINA_AUTH_RATE_LIMIT_ENABLED=true
```

---

## 阶段五：在宝塔「终端」一键导入镜像并启动！

### 1. 确保宝塔里已安装 Docker（如已装跳过）
- 点击宝塔左侧 **「Docker」**，如果提示尚未安装，按页面提示一键安装 Docker 与 Docker Compose 即可。
- **阿里云国内机房防超时小贴士**：点击 **「Docker」→「设置」→「加速 URL」**，确保已配置有效的国内镜像加速地址（因为还需要拉取官方基础镜像 `mysql:8.0` 和 `redis:7.2-alpine`；如果遇到拉取超时，可随时让猫猫帮你把这两个官方镜像也一起打进本地离线包上传！）。

### 2. 一键导入镜像并启动 2G 瘦身栈
1. 在宝塔 **「文件」** 页面停留在 `/opt/lumina-quadrant` 目录；
2. 点击顶部工具栏的 **「终端」** 按钮（会自动打开并定位到 `/opt/lumina-quadrant`）；
3. 复制粘贴下面 2 行命令回车：

```bash
chmod +x server-up.sh
./server-up.sh --init-swap
```

脚本会自动依次完成：
1. 检查 Docker & Compose 版本；
2. 检查/自动补齐 2G Swap；
3. 校验 `.env.prod` 无残留 `change_me_*` 弱密码；
4. 自动执行 `gzip -dc lumina-images.tar.gz | docker load` 导入本地打好的前后端镜像；
5. 以 **`--no-build`（零编译）** + **2G 内存瘦身配置** 启动全部 4 个容器；
6. 等待后端和前端健康检查全部变 `healthy`，并自动打印实测内存占用表！

### 3. 验收与清理临时压缩包
1. 浏览器打开 **`http://<你的云服务器IP>/`**，测试：
   - 首页是否秒开；
   - 点击 **「一键进入演示工作台」**，检查今日待办、四象限、趋势页、AI 功能是否全部正常；
2. 回到宝塔 **「Docker」→「容器」**，可以看到 4 个 `lumina-quadrant-prod-*` 容器稳稳运行，总内存通常在 `700MB ~ 880MB`；
3. 确认运行正常后，可以在宝塔 **「文件」** `/opt/lumina-quadrant/` 中删掉 `lumina-images.tar.gz`，把磁盘空间立刻省回来（镜像已经导入到 Docker 里了，删除压缩包不影响运行）。

---

## 阶段六：等域名 & 微信小程序审核通过后，1 分钟切入「宝塔 Nginx 一键免费 HTTPS」

> 既然服务器用着宝塔面板，**不需要另外折腾 Caddy**，直接用宝塔原生 Nginx 一键套免费 SSL 证书最稳、最好维护！

### 1. 把 80 端口还给宝塔 Nginx
1. 在宝塔「文件」打开 `/opt/lumina-quadrant/.env.prod`，修改以下 4 行并保存：
   ```dotenv
   LUMINA_WEB_BIND_HOST=127.0.0.1
   LUMINA_WEB_PORT=18088
   SESSION_COOKIE_SECURE=true
   LUMINA_CORS_ALLOWED_ORIGINS=https://你的正式域名
   ```
2. 在 `/opt/lumina-quadrant` 打开宝塔「终端」执行平滑重启（数据库数据完全保留）：
   ```bash
   ./server-up.sh
   ```

### 2. 启动宝塔 Nginx 并配置站点 + 免费 HTTPS
1. 宝塔左侧 **「软件商店」→「已安装」** → 找到 **Nginx** → 点击 **「设置」→「启动」**；
2. 宝塔左侧 **「网站」→「添加站点」**：
   - 域名填你的正式域名（确保域名 DNS 已 A 记录解析到你的云服务器公网 IP）；
   - PHP 版本选 **「纯静态」**，不创建数据库、不创建 FTP，点确定；
3. 点击刚建好站点右侧的 **「设置」→「SSL」→「Let's Encrypt」**，勾选域名一键申请免费证书，申请成功后开启右上角 **「强制 HTTPS」**；
4. 点击站点设置里的 **「反向代理」→「添加反向代理」**：
   - 代理名称：`lumina`
   - 目标 URL：`http://127.0.0.1:18088`
   - 发送域名：`$host`
   - 点击确定保存；
5. **【最关键一步：保障 AI 复盘 SSE 流式逐字输出不卡顿 + 双层反代真实 IP / HTTPS 协议透传】**
   在刚建好的反向代理右侧点击 **「配置文件」**，在 `location ^~ /` 块内补上以下配置后点击保存：
   ```nginx
   proxy_http_version 1.1;
   proxy_buffering off;
   proxy_cache off;
   proxy_read_timeout 300s;
   proxy_set_header X-Real-IP $remote_addr;
   proxy_set_header X-Forwarded-For $remote_addr;
   proxy_set_header X-Forwarded-Proto $scheme;
   ```
   > **双层反代防 IP 塌缩提醒**：切入「宝塔 Nginx → `127.0.0.1:18088` → 容器 Nginx」拓扑后，需确保 `18088` 仅绑定 `127.0.0.1`，并在容器 `frontend/nginx.conf` 中补充 `set_real_ip_from 172.16.0.0/12; set_real_ip_from 127.0.0.1; real_ip_header X-Real-IP; real_ip_recursive on;` 同时保留上游 `X-Forwarded-Proto`，防止所有公网用户被塌缩成 Docker 网关 IP 共用限流桶或 Cookie 漏标 `Secure`。

### 3. 微信小程序真机接入
1. 登录微信公众平台 → 开发管理 → 开发设置 → 服务器域名 → 将 `https://你的正式域名` 添加到 **`request 合法域名`**；
2. 本地构建小程序发布包时，在 `miniprogram/.env.production` 写入 `VITE_API_BASE_URL=https://你的正式域名`，执行 `corepack pnpm build:mp-weixin`，用微信开发者工具上传提审即可真机全功能畅玩！

---

## 附：日常常用运维指令速查（都在宝塔「终端」执行）

```bash
cd /opt/lumina-quadrant

# 查看 4 个容器运行状态与实时内存占用
docker compose --env-file .env.prod -f docker-compose.prod.yml -f docker-compose.2g.yml ps
docker stats --no-stream

# 查看后端实时日志（按 Ctrl+C 退出）
docker logs -f --tail=100 lumina-quadrant-prod-backend-1

# 临时停掉 Lumina（保留所有用户数据，方便切回 WeatherVision）
docker compose --env-file .env.prod -f docker-compose.prod.yml -f docker-compose.2g.yml down
```
