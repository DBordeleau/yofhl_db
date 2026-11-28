-- A flashback header names a season and week, so only one published episode may hold each: see
-- docs/adr/0013-episodes-keep-the-snapshots-they-aired-with.md. Drafts can still share a week.
-- If two published episodes already share one, the migration stops before changing anything; unpublish one of them
-- or fix its week by hand first.
DO $$
DECLARE shared text;
BEGIN
    SELECT string_agg(format('%s week %s (%s)', season, week, slugs), '; ' ORDER BY season, week) INTO shared FROM (
        SELECT season, week, string_agg(slug, ', ' ORDER BY slug) AS slugs FROM league.coachs_corner_episodes
        WHERE published_at IS NOT NULL AND season IS NOT NULL AND week IS NOT NULL
        GROUP BY season, week HAVING count(*) > 1
    ) weeks;
    IF shared IS NOT NULL THEN
        RAISE EXCEPTION 'Published episodes that share a season and week: %. Nothing was changed; unpublish all but one of each, or fix their weeks, first.', shared;
    END IF;
END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX "coachs_corner_one_published_week" ON "league"."coachs_corner_episodes" USING btree ("season","week") WHERE "league"."coachs_corner_episodes"."published_at" is not null;
