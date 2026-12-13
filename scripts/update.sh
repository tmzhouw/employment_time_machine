#!/bin/bash

##############################################
# 自动更新部署脚本
# 用于服务器端安全更新代码、执行幂等索引迁移并重建应用容器
##############################################

set -euo pipefail

# 颜色输出
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
RED='\033[0;31m'
NC='\033[0m'

# 自动适配 docker compose (v2) 与 docker-compose (v1)
if docker compose version >/dev/null 2>&1; then
    DC="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
    DC="docker-compose"
else
    echo -e "${RED}❌ 未检测到 docker compose 或 docker-compose${NC}"
    exit 1
fi

echo -e "${BLUE}================================${NC}"
echo -e "${BLUE}天门用工监测 - 自动更新部署${NC}"
echo -e "${BLUE}================================${NC}"
echo ""

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$PROJECT_DIR"

# 读取 DB_USER（如 .env 存在）
DB_USER_VAL="${DB_USER:-employment_user}"
if [ -f .env ]; then
    ENV_DB_USER="$(grep -E '^DB_USER=' .env | tail -n 1 | cut -d '=' -f2- | tr -d '"' | tr -d "'" || true)"
    if [ -n "$ENV_DB_USER" ]; then
        DB_USER_VAL="$ENV_DB_USER"
    fi
fi

PREV_HEAD="$(git rev-parse HEAD)"

# 1. 拉取最新代码
echo -e "${YELLOW}📥 拉取最新代码...${NC}"
git pull --ff-only origin main

CHANGED_FILES="$(git diff --name-only "$PREV_HEAD" HEAD || true)"

# 2. 执行幂等性能索引迁移（老库不会重跑 init.sql）
if [ -f "db/migrations/07_perf_composite_indexes.sql" ] && docker ps --format '{{.Names}}' | grep -qx 'employment_db'; then
    echo -e "${YELLOW}🗄️  执行幂等 PG 复合索引迁移 (07_perf_composite_indexes.sql)...${NC}"
    docker exec -i employment_db psql -v ON_ERROR_STOP=1 -U "$DB_USER_VAL" -d employment_db < db/migrations/07_perf_composite_indexes.sql
    echo -e "${GREEN}✅ 数据库索引校验/创建完成${NC}"
fi

# 3. 重建并滚动拉起应用容器（Next.js standalone 产物打包在镜像内，必须 build）
if echo "$CHANGED_FILES" | grep -Eq '^(Dockerfile|docker-compose\.yml)$'; then
    echo -e "${YELLOW}🔨 检测到 Dockerfile / docker-compose.yml 变更，执行全量重建...${NC}"
    $DC build --no-cache app
    $DC up -d
else
    echo -e "${YELLOW}🔨 重建并滚动更新 app 镜像...${NC}"
    $DC build app
    $DC up -d app
fi

# 4. 如 nginx 配置有变更，重启 nginx 使其 entrypoint 同步最新配置并校验
if echo "$CHANGED_FILES" | grep -Eq '^nginx/'; then
    echo -e "${YELLOW}🌐 检测到 nginx 配置变更，重启并校验 nginx...${NC}"
    $DC restart nginx
    sleep 2
    docker exec employment_nginx nginx -t
    echo -e "${GREEN}✅ Nginx 重载校验通过${NC}"
fi

# 5. 等待服务就绪并健康检查
echo -e "${YELLOW}⏳ 等待应用健康检查...${NC}"
HEALTH_OK=0
for i in $(seq 1 15); do
    if curl -fsS http://localhost:3000/api/health >/dev/null 2>&1; then
        HEALTH_OK=1
        break
    fi
    sleep 2
done

if [ "$HEALTH_OK" -eq 1 ]; then
    echo -e "${GREEN}✅ 应用运行正常 (/api/health OK)${NC}"
else
    echo -e "${RED}❌ 应用启动超时或健康检查失败，最近 50 行日志:${NC}"
    $DC logs --tail=50 app
    exit 1
fi

# 6. 输出容器状态与内存占用快照
echo ""
echo -e "${YELLOW}📊 服务状态与内存快照:${NC}"
$DC ps
docker stats --no-stream --format "table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}" employment_app employment_db employment_nginx 2>/dev/null || true

echo ""
echo -e "${GREEN}================================${NC}"
echo -e "${GREEN}更新完成！${NC}"
echo -e "${GREEN}================================${NC}"
echo ""
echo -e "${YELLOW}📝 当前部署提交:${NC}"
git log -1 --pretty=format:"%h - %s (%cr) <%an>" --abbrev-commit
echo ""
