# syntax=docker/dockerfile:1

# 阶段 1：构建 PC 桌面端（React 19 墨色/纸本编辑部 Web 2.0）
FROM node:22-alpine AS web-builder
WORKDIR /web

RUN corepack enable && corepack prepare pnpm@12.3.4 --activate

COPY frontend/package.json frontend/pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

COPY frontend/ ./
RUN pnpm build

# 阶段 2：复用小程序工程构建手机浏览器移动版 H5（清透 Bento 单手触控体验，挂载于 /m/）
FROM node:22-alpine AS mobile-builder
WORKDIR /mobile

RUN corepack enable && corepack prepare pnpm@12.3.4 --activate

COPY miniprogram/package.json miniprogram/pnpm-lock.yaml miniprogram/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile

COPY miniprogram/ ./
ENV VITE_H5_BASE=/m/
RUN pnpm build:h5

# 阶段 3：单容器轻量 Nginx 统一托管双端（零新增容器，内存占用仍仅 ~4MB）
FROM nginx:1.27-alpine AS runtime
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-builder /web/dist /usr/share/nginx/html
COPY --from=mobile-builder /mobile/dist/build/h5 /usr/share/nginx/html/m

EXPOSE 80

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=5 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null 2>&1 || exit 1
