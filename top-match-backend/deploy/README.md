# Server deploy script

`deploy.sh` runs on the EC2 instance (`i-042c39cb0afb49dc9`), not in CI. GitHub Actions
invokes it over SSM; it is kept here so changes are reviewed and versioned.

## Install or update it on the server

The workflow runs whatever is at `/home/ec2-user/deploy.sh`, so copy this file there after
changing it:

```bash
aws ssm send-command --region ap-south-1 \
  --instance-ids i-042c39cb0afb49dc9 \
  --document-name AWS-RunShellScript \
  --parameters commands="curl -fsSL https://raw.githubusercontent.com/naveedstack/top-match/main/top-match-backend/deploy/deploy.sh -o /home/ec2-user/deploy.sh && chmod +x /home/ec2-user/deploy.sh"
```

That only works once the file is on `main` and the repo is public. Otherwise paste it over SSH:

```bash
scp top-match-backend/deploy/deploy.sh ec2-user@13.233.246.90:/home/ec2-user/deploy.sh
```

## What it does

```
deploy.sh <image-tag>   pull the tag, migrate, then swap the container
deploy.sh rollback      restart the image running before the last deploy, no migrations
```

Migrations run in a throwaway container **before** the live container is touched, so a failed
migration leaves the current API serving traffic. The previous image is recorded as an
immutable `repo@sha256:...` digest in `/home/ec2-user/topmatch-previous-image`, which is what
`rollback` uses.

## Files on the server, not in this repo

| Path | Holds |
|---|---|
| `/home/ec2-user/topmatch.env` | `DATABASE_URL`, `GEMINI_API_KEY`, `JWT_SECRET`, S3 and CORS settings |
| `/home/ec2-user/topmatch-previous-image` | Written by `deploy.sh`; read by `rollback` |

Caddy, DuckDNS and the security groups are managed by hand and are untouched by a deploy.

## Rollback caveat

`rollback` skips migrations, which is safe only while migrations are additive (new nullable
columns, tables, or enum values) — old code simply ignores them. After a destructive
migration, downgrade the database by hand before rolling the image back.
