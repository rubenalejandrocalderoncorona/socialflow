# SocialFlow — Postiz Fork

A customised fork of [Postiz](https://github.com/gitroomhq/postiz-app), an open-source social media scheduling tool. This fork adds per-organisation OAuth credentials stored in the database (the **API Credentials** settings page), so on-premise deployments no longer need provider keys hard-coded in environment variables.

---

## Local development setup

### Prerequisites
- Docker Desktop
- Node.js 20+
- pnpm (`npm i -g pnpm`)

### Steps

```bash
# 1. Clone and enter the repo
git clone https://github.com/rubenalejandrocalderoncorona/socialflow.git
cd socialflow

# 2. Copy the env template and fill in your values
cp .env.example .env
# Edit .env — at minimum set FRONTEND_URL, NEXT_PUBLIC_BACKEND_URL, DATABASE_URL, REDIS_URL

# 3. Start infrastructure (Postgres, Redis, Temporal)
docker compose -f docker-compose.dev.yaml up -d

# 4. Install dependencies
pnpm install

# 5. Run all services in parallel
pnpm run dev:backend    # terminal 1 — NestJS API on :3000
pnpm run dev:orchestrator  # terminal 2 — Temporal worker
pnpm run dev:frontend   # terminal 3 — Next.js on :4200
```

Open http://localhost:4200.

---

## Current production state (Orange Pi 5 Plus server)

| Item | Detail |
|---|---|
| Host | Orange Pi 5 Plus, ARM64, 15 GB RAM, 428 GB NVMe |
| Access | Cloudflare tunnel → `https://postiz.04071970.xyz` |
| Image | Custom build from this repo (`postiz-custom:latest`) |
| Compose file | `~/docker/postiz-stack/docker-compose.yml` |
| Data volumes | `postiz-stack_postgres-volume`, `postiz-stack_postiz-uploads` |
| Temporal | Full stack (Elasticsearch + Postgres + UI) in same compose |

The app is a single container (`postiz-custom:latest`) built from `Dockerfile.dev`. nginx inside the container listens on port 5000 and proxies to the Next.js frontend (:4200) and NestJS backend (:3000). The host maps `4007 → 5000`; Cloudflare tunnels `postiz.04071970.xyz → localhost:4007`.

### Rebuild and redeploy after a code change

```bash
# 1. On your Mac — rsync source to server (skip node_modules, dist, uploads)
rsync -av --exclude='node_modules' --exclude='.git' --exclude='dist' \
  --exclude='uploads' --exclude='apps/backend/uploads' \
  --exclude='apps/frontend/.next' \
  -e "ssh -o ProxyCommand='/opt/homebrew/bin/cloudflared access ssh --hostname %h'" \
  ./ racc@ssh.04071970.xyz:~/docker/postiz-stack/src/

# 2. On the server — rebuild image
ssh <server>
cd ~/docker/postiz-stack/src
docker build -f Dockerfile.dev -t postiz-custom:latest .

# 3. Restart only the app container (data containers stay up)
cd ~/docker/postiz-stack
docker compose up -d --force-recreate postiz
```

---

## Migration guide — moving to a new server (VPS or cloud)

This covers a full live migration with zero data loss.

### What needs to move

| Data | Where it lives |
|---|---|
| User accounts, posts, settings, credentials | `postiz-stack_postgres-volume` (Docker volume) |
| Uploaded media files | `postiz-stack_postiz-uploads` (Docker volume) |
| App config | `~/docker/postiz-stack/.env` |
| Compose + dynamic config | `~/docker/postiz-stack/` directory |

Temporal's own Postgres (`temporal-postgresql`) only stores workflow execution history — it can be left behind; Temporal will re-initialise on the new server.

---

### Step 1 — Dump the Postiz database

On the **old server**:

```bash
# Dump into a compressed SQL file
docker exec postiz-postgres pg_dump \
  -U postiz-user -d postiz-db \
  | gzip > /tmp/postiz-db-$(date +%Y%m%d).sql.gz
```

### Step 2 — Export uploaded media

```bash
# Copy the uploads volume out to a tar archive
docker run --rm \
  -v postiz-stack_postiz-uploads:/data \
  -v /tmp:/backup \
  alpine tar czf /backup/postiz-uploads-$(date +%Y%m%d).tar.gz -C /data .
```

### Step 3 — Transfer files to the new server

```bash
scp /tmp/postiz-db-*.sql.gz /tmp/postiz-uploads-*.tar.gz  user@new-server:/tmp/
```

Also copy the stack files:

```bash
scp -r ~/docker/postiz-stack user@new-server:~/docker/postiz-stack
# The .env is included — update MAIN_URL / FRONTEND_URL / NEXT_PUBLIC_BACKEND_URL
# to the new server's domain before starting anything.
```

### Step 4 — Prepare the new server

```bash
# On the new server — start only the database containers first
cd ~/docker/postiz-stack
docker compose up -d postiz-postgres postiz-redis
# Wait for postiz-postgres to be healthy
docker compose ps
```

### Step 5 — Restore the database

```bash
# Restore the dump into the new Postgres container
gunzip -c /tmp/postiz-db-*.sql.gz \
  | docker exec -i postiz-postgres psql -U postiz-user -d postiz-db
```

### Step 6 — Restore uploaded media

```bash
docker run --rm \
  -v postiz-stack_postiz-uploads:/data \
  -v /tmp:/backup \
  alpine tar xzf /backup/postiz-uploads-*.tar.gz -C /data
```

### Step 7 — Build the custom image on the new server

```bash
cd ~/docker/postiz-stack/src
docker build -f Dockerfile.dev -t postiz-custom:latest .
```

Or push the image to a registry (e.g. GHCR or Docker Hub) from the old server and pull it on the new one:

```bash
# Old server
docker tag postiz-custom:latest ghcr.io/<your-user>/socialflow:latest
docker push ghcr.io/<your-user>/socialflow:latest

# New server
docker pull ghcr.io/<your-user>/socialflow:latest
# Then update image: in docker-compose.yml to match
```

### Step 8 — Update .env and start everything

```bash
# Edit .env on the new server — update these three lines to the new domain:
# MAIN_URL=
# FRONTEND_URL=
# NEXT_PUBLIC_BACKEND_URL=

cd ~/docker/postiz-stack
docker compose up -d
```

### Step 9 — Point DNS / Cloudflare tunnel to the new server

- If using Cloudflare Tunnel: install `cloudflared` on the new server, run `cloudflared tunnel login`, create a new tunnel or re-run the existing token, add the `postiz.<domain>` public hostname pointing to `http://localhost:4007`.
- If using a VPS with a public IP: update the DNS A record to the new IP. Cloudflare proxy will handle HTTPS automatically.

### Step 10 — Verify and decommission the old server

```bash
# Smoke-test on the new server
curl -s -o /dev/null -w "%{http_code}" http://localhost:4007
# Expect 307

# Once confirmed working, tear down the old stack
# (on old server)
docker compose down   # does NOT remove volumes unless you add -v
```

---

## Notes on future cloud migration

- **Managed Postgres** (RDS, Supabase, Neon): replace `DATABASE_URL` in `.env` with the cloud connection string. Skip the `postiz-postgres` container entirely. Run the dump/restore steps above to seed the cloud DB.
- **Object storage** (S3, R2, Backblaze): set `STORAGE_PROVIDER=cloudflare` (or `s3`) and the relevant keys in `.env`. Existing uploads can be synced with `rclone` or the AWS CLI before switching the env var.
- **Managed Redis** (Upstash, ElastiCache): replace `REDIS_URL`. No data migration needed — Redis only holds ephemeral job queues.
- **Temporal Cloud**: replace `TEMPORAL_ADDRESS` with the Temporal Cloud endpoint and remove the self-hosted Temporal containers from the compose file.
