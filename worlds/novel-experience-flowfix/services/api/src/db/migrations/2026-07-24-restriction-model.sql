-- Restriction model (2026-07-24, restriction-model spec): four-axis restriction
-- matching. Adds the venue-side attributes the matcher hard-gates / soft-prefers
-- on. Accessibility (accessibility_flags) + eligibility (min_age) already exist
-- from earlier migrations; this file adds exposure (activities) and dietary +
-- allergy capability (restaurants). Additive; app-level zod bounds the writes.
--
--   activities.exposure_tags          — hazards the activity CONTAINS (heights,
--                                        water, animals…) → HARD-EXCLUDE if the
--                                        user avoids one.
--   restaurants.dietary_options       — diets the venue can accommodate → the
--                                        user's diet is HARD-REQUIRED.
--   restaurants.allergy_accommodations— allergens the venue declares it caters
--                                        to → SOFT-PREFERRED (never excludes,
--                                        never messaged).
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS exposure_tags          TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS dietary_options        TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS allergy_accommodations TEXT[] NOT NULL DEFAULT '{}';

-- Backfill dietary_options from any diet slug already stored as a food_type
-- (the catalog tags vegetarian/vegan restaurants). Cuisine food_types
-- (italian, sushi…) are ignored — only the five diet slugs migrate.
UPDATE restaurants r
   SET dietary_options = sub.opts
  FROM (
    SELECT rht.restaurant_id,
           ARRAY(SELECT DISTINCT food_type
                   FROM restaurant_has_food_type x
                  WHERE x.restaurant_id = rht.restaurant_id
                    AND food_type IN ('vegetarian','vegan','halal','kosher','pescatarian')) AS opts
      FROM restaurant_has_food_type rht
     GROUP BY rht.restaurant_id
  ) sub
 WHERE r.restaurant_id = sub.restaurant_id
   AND array_length(sub.opts, 1) IS NOT NULL
   AND r.dietary_options = '{}';

-- Vegetarian is near-universal: nearly every sit-down restaurant can plate a
-- vegetarian dish, so hard-requiring it must still leave a broad pool
-- ("other restaurants can also have vegetarian dishes", operator 2026-07-24).
-- Tag every restaurant vegetarian-capable unless already tagged; the operator
-- un-tags the rare pure-meat exception in the admin UI. vegan/halal/kosher/
-- pescatarian stay conservative (only where explicitly tagged above).
UPDATE restaurants
   SET dietary_options = array_append(dietary_options, 'vegetarian')
 WHERE NOT ('vegetarian' = ANY(dietary_options));

-- exposure_tags + allergy_accommodations intentionally start empty — there is
-- no reliable source to infer them, and a WRONG exposure tag would falsely
-- exclude a safe activity. The admin PartnersTab is the tagging surface.
