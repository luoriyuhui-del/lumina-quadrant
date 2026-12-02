#!/usr/bin/env bash
# 开发启动脚本。
#
# 为什么需要它：本机的运行环境会注入 SERVER__PORT（注意是两个下划线），
# Spring Boot 会把它规范化成 server.port，而环境变量的优先级高于 application.yml，
# 导致端口每次都被随机改写（50535、23276……），甚至撞上已被占用的端口。
# 命令行参数的优先级最高，所以这里显式传 --server.port=8082。
set -euo pipefail
cd "$(dirname "$0")"
exec ./mvnw -q spring-boot:run -Dspring-boot.run.arguments="--server.port=8082"
