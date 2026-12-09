# Proposed monorepo (future phases)

```text
streamhub/
  apps/
    web/                 Next.js 14 App Router
      src/app/
      src/components/
      src/features/
      src/lib/
    api/                 NestJS
      src/auth/
      src/channels/
      src/videos/
      src/engagement/
      src/search/
      src/notifications/
      src/moderation/
      src/live/
      src/health/
    worker/              BullMQ and FFmpeg
      src/jobs/
  packages/
    database/            Prisma schema, migrations, client
    contracts/           shared validation and types
    ui/                  shared design components
  infra/
    nginx/
    docker/
  .github/workflows/
  docker-compose.yml
  README.md
```

This is a planned structure. Only `prisma/schema.prisma`, package files, `.env.example`, `README.md`, and `TREE.md` are delivered in Phase 1. No app services or deployment configuration are implied.
