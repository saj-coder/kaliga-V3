# Kaliga V3 — 0.1.0

Experimental foundation. No production data or credentials. The only HTTP endpoints are GET / and GET /api/health. This is not a replacement for the live site.

1. The experimental D1 database ID is already configured in `wrangler.jsonc`. Do not add API tokens or user data.
2. Upload the contents of this directory to the root of the new private repository.
3. Connect the existing experimental Worker to that repository (Settings > Builds). Use `main` (or actual default branch), repository root, no custom build command and `npx wrangler deploy` as deploy command.
4. Verify the health endpoint. Migrations are deliberately NOT applied during deployment. Review and apply separately via Wrangler when ready.

The first migration is a draft multi-season schema for seasons, teams and matches; not the complete database. Existing UUIDs and field values must be retained during future migration. New records default to unpublished as a safety measure. Season-specific week/match limits, authentication, authorization, scoring, audits, file storage and data import remain to be implemented and tested. No production domain changes.
Initial Cloudflare deployment


