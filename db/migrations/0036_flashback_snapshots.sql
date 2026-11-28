-- Flashback snapshots: Publish copies the team snapshot and player snapshot of each past week a flashback cuts to,
-- keyed by week, so a flashback's monitor shows that week as it aired. See
-- docs/adr/0012-flashbacks-copy-their-source-at-publish.md. Null for episodes with no flashback cuts.
ALTER TABLE "league"."coachs_corner_episodes" ADD COLUMN "flashback_snapshots" jsonb;
