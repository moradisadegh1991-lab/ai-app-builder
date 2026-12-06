<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project Roadmap & Resume Protocol

- The active product roadmap and progress tracker lives at `docs/WORLD_CLASS_ROADMAP.md`.
- Whenever the user asks to continue or pick up the next remaining task, read `docs/WORLD_CLASS_ROADMAP.md` first, start from the first unchecked `[ ]` task listed under **ایستگاه فعلی**, verify with `npm run typecheck`, `npm test`, and `npm run build:selfhost`, then check off `[x]` and update the checkpoint table before committing.

## Post-Merge Live Service Update Protocol

- The live production service `ideaapp-live-web.service` runs on this same host from `/opt/ideaapp-live/current/.next/standalone` (port `127.0.0.1:3100`, user `ideaapplive`, group `ideaappsvc`, PostgreSQL DB `ideaapp_live`).
- After every merge/push to `main` that changes application code or database migrations:
  1. If new SQL migrations exist in `drizzle/`, take a backup into `/var/backups/ideaapp-live/` (`chmod 600`) and apply pending migrations to `ideaapp_live` as `ideaapp_live_owner` (ensuring `ideaapp_live_app` has required table/function grants).
  2. Run `npm run build:selfhost` and stage `.next/standalone`, `drizzle/`, and `package.json` into a new release directory `/opt/ideaapp-live/<short-sha>` owned by `root:ideaappsvc` with `chmod -R u=rwX,g=rX,o=` (preserving `+x` on `esbuild`), keeping the previous release directory for instant rollback.
  3. Atomically switch `/opt/ideaapp-live/current` to the new release, run `systemctl restart ideaapp-live-web.service`, and verify `systemctl is-active ideaapp-live-web.service`, `http://127.0.0.1:3100/api/health` (`ok: true`), `/showcase`, and `/api/showcase/preview/toman-shop` (Tailwind v4 + CSP). Never print secrets from `/etc/ideaapp-live/*.env`.
