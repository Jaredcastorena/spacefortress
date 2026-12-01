# Depot food sorting

Local development save97 and observation31 add optional food delivery rules to cargo depots. Open **Food sorting** in the depot inspector, choose a rule and Apply; Clear restores unrestricted food delivery within the depot's existing resource acceptance, capacity, room rules and limits. Stored food remains usable for meals and paid work even when it no longer matches the delivery rule.

## Rules

- Preparation selects any food, raw ingredients or prepared meals.
- Ingredient kinds apply only to raw food; untagged starter rations count as ration. Recipe and quality choices apply only to prepared meals. To exclude one entire group, use Preparation.
- Kind and recipe lists distinguish Any from Selected only; an empty selection admits none of that group. A legacy meal without a recipe matches Any recipes, but cannot match a selected recipe.
- Meal quality is an inclusive range from 1 to 4. Minimum freshness is an inclusive percentage from 0 to 100, calculated from the portion's accumulated age against its spoilage lifetime. Native temperature changes the aging rate; this rule does not cool food or extend its life.

Raw and prepared portions can share an inventory. Sorting selects actual matching portions, retaining their amounts, ages and complete meal provenance. Portion splitting does not invent permanent food item IDs. Physical tools and keepsakes retain their separate [item sorting](depot-item-filters.md) rules.

[Depot supply holds](depot-holds.md) independently block future outgoing use of selected resources, including food. Delivery sorting and withdrawal holds can be combined.

## Hauling and reservations

Matching food normally moves to a higher-priority depot. Food rejected by its current depot can move to an accepting depot of equal or lower priority; accepted portions stay behind. A destination's food rule is checked both when a haul is offered and before actual pickup. Aging or a changed rule can release an uncollected pickup. An already carried load uses ordinary physical rerouting or setdown; changing a rule does not teleport, delete or relabel food.

Selective reservations project the same current portion selection as pickup. Availability for a generic oldest-first consumer stops before a reserved portion instead of counting a different free portion as permission to take the reserved one. Typed ingredient requests apply that protection per kind. Personal meals and paid construction or care use the protected availability where selective food claims exist. Ordinary stores without selective claims retain their previous food behavior. Existing owned job materials and refunds remain physical supplies.

## Shared controls and observations

Players and local agents use `depot.food_filter` with `{site,x,y,z?,filter}`. A rule has exactly `preparation`, `kinds`, `recipes`, `minQuality`, `maxQuality` and `minFreshness`; null clears it. Lists are null for Any or arrays of distinct catalog IDs. Example:

```json
{"site":"surface","x":8,"y":10,"z":0,"filter":{"preparation":"prepared","kinds":null,"recipes":["basic_ration"],"minQuality":1,"maxQuality":4,"minFreshness":50}}
```

`storage.foodFilter` is optional. The detached `tile.derived.depotFoodFilter` observation reports the rule and matching/rejected quantities of actual stored food, excluding promised or carried quantities. Changes use the `depot_food_filter` system label. Named events include `depot.food_filter.changed` and `depot.food_filter.pickup_cancelled`. Save validation rejects malformed policies, incorrect owners and policies hidden in older schemas before migration.

See [verification status](verification-status.md) for the bounded checks and open gates. This checkpoint does not implement refrigeration, packaging, contamination or sustained settlement nutrition.
