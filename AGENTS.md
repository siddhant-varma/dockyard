# AGENTS.md — DockYard

Entry point for any coding agent. `CLAUDE.md` is the full reference; read it before changing code.

## Rules
- This repo is public. Never commit secrets, internal IPs, hostnames or usernames. gitleaks runs in pre-commit and CI.
- Never commit to `main`. Use a feature branch and open a PR. Merging to `main` deploys production.
- Database schema lives in `src/db/schema.ts` and is applied by `drizzle-kit push` at container start (`scripts/start.sh`). Before changing it, dry-run the push against a copy of production and review the SQL.
- Keep `CHANGELOG.md` (Unreleased) current in the same PR.

## Where things are
| What | Where |
|---|---|
| App (Next.js) | `src/app`, `src/lib` |
| DB schema | `src/db/schema.ts` |
| Health checks | `src/lib/health/checks/` (`/api/health`, `/api/health/deep`) |
| Image / startup | `Dockerfile`, `scripts/start.sh` |
| Production compose | `docker-compose.production.yml` |
| CI | `.github/workflows/` |

## Actions log
Newest first. Add one line per change that matters to the next agent.
- 2026-10-22: Production `DOCKYARD_MODE=server` (compose pass-through) and auth/GitHub-login flags baked on via CI build-args; `scripts/bundle-flags.baseline` updated (CI-003 closed).
- 2026-10-22: Phase CI cutover: production pulls `ghcr.io/siddhant-varma/dockyard`, CI deploys after publish (`deploy.yml`), `rollback.yml` added, Dokploy autoDeploy off.
- 2026-10-22: Startup schema push fixed (BUG-024): drizzle-kit has its full dependency tree in `/app/migrate`, `schema.ts` matches production, and a failed push is reported by the deep health `schema` check.
- 2026-10-16: Phase CI part 1: images built in GitHub Actions and pushed to GHCR. The healthcheck is liveness only. Kuma provisioning supports TOTP.

## Work done
- 2026-12-03 fix(billing): D55 traffic price fallback + typed period lookup (9d64b00, 1fa8091); security audit items confirmed already on main
- 2026-12-03 Added the AGENTS.md living sections (docs/agents-md).
- 2026-12-02 fix(hetzner): read server type name from pricing API shape
- 2026-12-02 fix(deps): clear npm audit high and critical advisories
- 2026-12-02 fix(metrics): count unconfigured projects as skipped, warn on real errors
- 2026-10-22 feat(deploy): production server mode, auth UI flags baked on (CI-003) (#36)
- 2026-10-22 chore(docs): bump docs submodule (Phase CI complete, BUG-024) (#35)
- 2026-10-22 ci: deploy from CI after publish, rollback workflow (CI-013, CI-015) (#34)
- 2026-10-22 ci: production pulls the GHCR image instead of building on the host (CI-009) (#33)
- 2026-10-22 fix(deploy): schema push works in the image; schema.ts matches production (BUG-024) (#32)

## Next planned
- Confirm 2026-12-03 18:04Z billing-calculator run succeeds (Loki, container dockyard-app).

## Blockers / owner decisions
- GitHub discovery module gets 401 every 5 min: token likely expired; owner rotates in Bitwarden.
