# Grain milling and flour meals

Build a **Grain mill** to process harvested siltgrain into raw silt flour. Haulers deliver the actual grain, an operator mills it, and the flour leaves through ordinary output hauling. A galley can then use it for flatbread or combine it with livestock curd for pastry.

The mill costs **4 alloy and 1 component**, takes **10 construction work**, and requires a habitat floor. Operating it requires **2 kW**, a Production worker, breathable air of at least **40%**, and **5–35 °C**.

## A finite processing step

One batch takes **2 raw siltgrain** and produces **2 raw silt flour** after **16 Production work**. Milling preserves the amount and age of every ingredient lot. It neither refreshes old grain nor creates additional portions, and prepared meals cannot be used as grain.

Use the existing production inspector to enable the mill and choose continuous work, a finite batch order or a stock target. A stock target counts the selected raw flour and its committed deliveries and output. Production links and depot filters retain exact food identity; other food cannot satisfy a flour target. Output still needs physical hauling before another machine can consume it.

Existing power, staffing, environment, access and reservation rules apply. Work interruptions retain the paid batch; spoilage and cancellation use ordinary production custody. No processing happens without actual ingredients and work.

## Cooking with flour

Both new meals produce two prepared portions in the galley. Each also consumes **0.25 water**.

| Meal | Raw ingredients | Production skill | Work |
| --- | --- | ---: | ---: |
| Flour flatbread | 2 silt flour | 0 | 20 |
| Curd pastry | 1 silt flour and 1 nutrient curd | 3 | 28 |

Existing grain flatbread and the other earlier meals remain available with their original ingredients and requirements. The new recipes use ordinary cooking quality and comfort rules. As with other meals, cooking retains the oldest ingredient age. See [flora, livestock and cooking](food-and-ecology.md) for farming, curd production and meal progression.

## Controls, saves and observations

Construction, recipe selection, production orders and hauling use the existing shared player/agent actions. Definitions expose the milling recipe and new meals. The mill appears through the existing folded industry inspector, with an original local isometric machine drawing.

Save schema **119** admits grain mills, raw flour and the new meal recipes. Older saves retain their actual crop and cooking work, lots, ages and quantities; migration grants no mill, ingredients or new orders. Original schema118 and earlier reject future milling identities before migration. Current saves validate raw grain input and committed batches, raw flour output, orders and delivery metadata.

Observation/recording **56** exposes the new definitions. The named `production.food.processed` event records the workstation, worker, job, recipe and detached input/output lots, alongside normal production and hauling events. This labels the transformation without changing randomness or simulation behavior.

## Verification scope

Checkpoint123 passes **101 distinct focused and affected cases: 35 new and 66 existing**. Synthetic current-save fixtures required maintenance and power-cache corrections; runtime source stayed unchanged during verification.

The focused checks cover exact mixed-age conversion, invalid inputs, ordinary production constraints, stock targets, shared controls, current saves and genuine schema118 continuation. A prepared native chain constructs a paid mill, delivers grain, mills it, delivers flour and cooks flatbread, with physical food/water accounting and identical continuation from an in-flight save.

That chain uses an existing supplied kitchen and wiring, relabels two finite starting food portions as grain, and has fixed caps of 60 construction ticks and 160 processing/cooking ticks. It establishes that these systems work together within that setup. Ordinary colony startup, sustained settlement and broader pressing, fermentation and nutrient processing remain open. See [verification status](verification-status.md) for the completed test scope.
