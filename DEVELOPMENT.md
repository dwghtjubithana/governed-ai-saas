# Local Development Setup

> **Project**: Governed AI - Autonomous AI Team Orchestration Platform

## Prerequisites

- Node.js 18+
- Docker (for PostgreSQL and Redis)
- npm
- LLM API keys (Anthropic Claude and/or OpenAI)

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Start infrastructure
docker run --name governed-ai-postgres -e POSTGRES_USER=governed -e POSTGRES_PASSWORD=governed -e POSTGRES_DB=governed -p 5434:5432 -d postgres:15
docker run --name governed-ai-redis -p 6382:6379 -d redis:7

# 3. Configure environment (see below)

# 4. Run migrations
cd apps/api && npx prisma migrate dev

# 5. Start services
npm run start:dev --workspace apps/api  # Terminal 1
npm run dev --workspace apps/web        # Terminal 2
```

---

## 1. Install Dependencies

```bash
npm install
```

## 2. Start Infrastructure Services

### PostgreSQL (port 5434)

```bash
docker run --name governed-ai-postgres \
  -e POSTGRES_USER=governed \
  -e POSTGRES_PASSWORD=governed \
  -e POSTGRES_DB=governed \
  -p 5434:5432 \
  -d postgres:15
```

### Redis (port 6382)

```bash
docker run --name governed-ai-redis \
  -p 6382:6379 \
  -d redis:7
```

### MinIO for Artifact Storage (optional)

```bash
docker run --name governed-ai-minio \
  -p 9000:9000 \
  -p 9001:9001 \
  -e MINIO_ROOT_USER=minioadmin \
  -e MINIO_ROOT_PASSWORD=minioadmin \
  -d minio/minio server /data --console-address ":9001"
```

### Verify containers are running

```bash
docker ps
```

## 3. Configure Environment

Create/edit `apps/api/.env`:

```env
# Database
DATABASE_URL="postgresql://governed:governed@127.0.0.1:5433/governed?schema=public"

# Authentication
JWT_SECRET="local-dev-secret-change-in-production"
JWT_EXPIRES_IN="15m"

# Redis (for queues and pub/sub)
REDIS_HOST="127.0.0.1"
REDIS_PORT="6381"

# LLM Providers (at least one required for full functionality)
CLAUDE_API_KEY="sk-ant-api03-..."
CLAUDE_MODEL="claude-sonnet-4-20250514"
OPENAI_API_KEY="sk-proj-..."
OPENAI_MODEL="gpt-4o-mini"
LLM_PROVIDER="claude"  # Primary provider: "claude" or "openai"

# Web Search (for Phase 2 - Research capability)
TAVILY_API_KEY="tvly-..."  # Get from tavily.com
# or
SERPER_API_KEY="..."       # Get from serper.dev

# Artifact Storage (optional - defaults to local MinIO)
S3_ENDPOINT="http://127.0.0.1:9000"
S3_ACCESS_KEY="minioadmin"
S3_SECRET_KEY="minioadmin"
S3_BUCKET="governed-artifacts"
S3_REGION="us-east-1"

# Orchestrator Settings (Phase 2)
ORCHESTRATOR_MAX_PHASES=5
ORCHESTRATOR_PHASE_TIMEOUT_MS=300000
DEBATE_MAX_ROUNDS=5
```

## 4. Run Database Migrations

```bash
cd apps/api && npx prisma migrate dev
```

This creates all database tables defined in `apps/api/prisma/schema.prisma`.

## 5. Start the Application

### Option A: Run API and Web separately (recommended)

```bash
# Terminal 1 - API (http://localhost:3000)
npm run start:dev --workspace apps/api

# Terminal 2 - Web UI (http://localhost:3001)
npm run dev --workspace apps/web
```

### Option B: Run both together

```bash
npm run dev
```

## 6. Access the Application

| Service | URL |
|---------|-----|
| Web UI | http://localhost:3001 |
| API | http://localhost:3000 |
| API Docs (Swagger) | http://localhost:3000/api/docs |
| MinIO Console | http://localhost:9001 |

---

## Common Commands

### Docker Management

```bash
# Stop containers
docker stop governed-ai-postgres governed-ai-redis governed-ai-minio

# Start containers
docker start governed-ai-postgres governed-ai-redis governed-ai-minio

# Remove containers (data will be lost)
docker rm governed-ai-postgres governed-ai-redis governed-ai-minio

# View logs
docker logs governed-ai-postgres
```

### Database

```bash
# Run migrations
cd apps/api && npx prisma migrate dev

# Reset database (deletes all data)
cd apps/api && npx prisma migrate reset

# Generate Prisma client after schema changes
cd apps/api && npx prisma generate

# Open Prisma Studio (database GUI)
cd apps/api && npx prisma studio
```

### Testing

```bash
# E2E tests
npm run test:e2e --workspace apps/api

# Unit tests
npm run test --workspace apps/api

# Run specific test file
npm run test:e2e --workspace apps/api -- --testPathPattern=phase1
```

### Building

```bash
# Build API
npm run build:api

# Build Web
npm run build:web

# Build both
npm run build
```

---

## Project Structure

```
governed-ai-saas/
├── apps/
│   ├── api/                    # NestJS backend
│   │   ├── src/
│   │   │   ├── modules/        # Feature modules
│   │   │   │   ├── auth/
│   │   │   │   ├── organizations/
│   │   │   │   ├── projects/
│   │   │   │   ├── turns/
│   │   │   │   ├── agents/
│   │   │   │   ├── governance/
│   │   │   │   ├── artifacts/
│   │   │   │   ├── validation/
│   │   │   │   ├── notifications/
│   │   │   │   ├── audit/
│   │   │   │   ├── usage/
│   │   │   │   └── orchestrator/ (Phase 2)
│   │   │   └── prisma/
│   │   ├── prisma/
│   │   │   └── schema.prisma   # Database schema
│   │   └── test/               # E2E tests
│   │
│   └── web/                    # Next.js frontend
│       └── src/
│           ├── app/            # App router pages
│           └── lib/            # Utilities
│
├── docs/                       # Documentation
├── PROJECT_STATE.md            # Current project status
├── ROADMAP.md                  # Feature roadmap
├── IMPLEMENTATION_PLAN.md      # Code change details
└── DEVELOPMENT.md              # This file
```

---

## Current Features

### Platform Core (Phases 0-7)
- User registration and authentication (JWT)
- Organization and project management
- Autonomous 6-phase workflow orchestration
- Multi-agent execution with review + cross-verification
- Multi-format export (PDF, Excel, DOCX)
- Knowledge graph, user preferences, feedback
- Admin panel with feature flags, settings
- Dynamic load balancing across Claude, GPT-4o, Gemini

### Trading Lane (Phase 8.2)
- Strategy versioning with clone/promote/rollback
- Portfolio combinations with allocation weights
- Real backtest engine (Alpha Vantage market data, SMA/RSI/Breakout signals)
- Paper trading simulator (BullMQ tick loop, position management)
- Live trading (MetaApi SDK + REST Bridge connectors)
- Risk controls (daily loss, drawdown, max positions)
- Trading dashboards with equity charts and position tables
- Connector setup wizard (MetaApi or REST Bridge)

### Sports Betting Lane (Phase 8.2)
- Paper betting engine (event generation, probabilistic settlement)
- Live betting (Betfair Exchange API + REST Bridge connectors)
- Betting risk controls (daily loss, drawdown, exposure, min edge)
- Betting dashboards with bankroll charts and bet tables
- Bookmaker setup wizard (Betfair or REST Bridge)
- Lane-aware deployment dispatch

---

## Troubleshooting

### Port already in use

```bash
# Check what's using a port
lsof -i :5434  # PostgreSQL
lsof -i :6382  # Redis
lsof -i :3000  # API
lsof -i :3001  # Web

# Kill process using port
kill -9 $(lsof -t -i :5434)
```

Change ports in `.env` if needed.

### Prisma can't find DATABASE_URL

Run Prisma commands from the `apps/api` directory:
```bash
cd apps/api && npx prisma migrate dev
```

### Docker container already exists

```bash
docker rm governed-ai-postgres governed-ai-redis
```

Then recreate the containers.

### LLM calls failing

1. Check API keys are set in `.env`
2. Verify keys are valid (not expired)
3. Check rate limits on your account
4. System falls back to basic validation if no keys configured

### WebSocket not connecting

1. Ensure API is running on port 3000
2. Check CORS is enabled in `main.ts`
3. Verify Redis is running (used for pub/sub)

### Build errors

```bash
# Clear node_modules and reinstall
rm -rf node_modules apps/*/node_modules
npm install

# Clear Prisma cache
rm -rf apps/api/node_modules/.prisma
cd apps/api && npx prisma generate
```

---

## Getting Help

- Check [PROJECT_STATE.md](./PROJECT_STATE.md) for current status
- Check [ROADMAP.md](./ROADMAP.md) for planned features
- Check [IMPLEMENTATION_PLAN.md](./IMPLEMENTATION_PLAN.md) for code details
