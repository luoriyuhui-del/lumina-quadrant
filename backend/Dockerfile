# syntax=docker/dockerfile:1

FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder
WORKDIR /workspace

# 先拷贝 POM 并解析依赖，充分利用 Docker 构建层缓存
COPY pom.xml ./
RUN mvn -B -q dependency:go-offline || true

COPY src ./src
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre-alpine AS runtime
WORKDIR /app

RUN apk add --no-cache tzdata curl \
    && addgroup -S lumina \
    && adduser -S lumina -G lumina

ENV TZ=Asia/Shanghai

COPY --from=builder --chown=lumina:lumina /workspace/target/*.jar /app/app.jar

USER lumina
EXPOSE 8082

HEALTHCHECK --interval=15s --timeout=5s --start-period=35s --retries=5 \
  CMD curl -fsS http://127.0.0.1:8082/actuator/health || exit 1

ENTRYPOINT ["java", "-XX:+UseContainerSupport", "-XX:MaxRAMPercentage=75.0", "-Duser.timezone=Asia/Shanghai", "-jar", "/app/app.jar", "--server.port=8082"]
