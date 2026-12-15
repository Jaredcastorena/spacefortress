# Automatic bed tending

An existing cultivated fungalcap or sunberry bed can have a standing tending order. Open the bed inspector and expand **Automatic tending** to choose watering, harvesting or both, then set the work priority. Unconfigured beds keep their manual controls.

The order uses ordinary Production jobs. Crew must reach the bed, fetch real supplies and finish the work. It never creates food or water, advances growth, plants a replacement or bypasses work access and supply holds.

## Water and harvest rules

- Automatic watering requests the existing **0.5 water** dose when moisture is at most **1 water**, leaving room within the bed's 1.5-water capacity. Delivered water still takes six Production work. If another source fills the bed during delivery, normal watering returns any excess physically.
- Automatic harvesting waits for **100 biomass** and uses the crop's ordinary work and yield. Harvest takes precedence when a bed is both mature and dry. Food remains at the bed for ordinary hauling or personal pickup.
- Each order has at most one linked job. Other work on the cell must clear first. A missing worker, route or supply leaves the order waiting.
- Growth keeps its existing temperature, daylight and finite-moisture rules. See [cultivation](cultivation.md) for the crop requirements.

Orders address the actual site and floor and pin the original planting's identity. An order does not silently switch to a different plant after fire, removal or replanting. Inspect a replacement bed and explicitly configure its tending. A removed bed retains a compact control for deleting its obsolete order.

## Pause, cancellation and custody

Pausing an order prevents future jobs. Removing it deletes the instruction. Both preserve already admitted work, carried supplies and paid materials, so a worker may finish the current task.

Cancelling the linked job through the normal job control also pauses future tending. Resume the order explicitly to request work again. Automatic native cancellation still follows the existing rules for invalid targets and physical refunds.

Changing watering, harvest or priority settings preserves current work. New priority applies to future jobs. The colony retains at most **256** tending orders and rotates scheduling attempts, admitting at most four attempts per tick.

## Shared controls and saves

Players and local agents use `cultivation.configure`, `cultivation.enable` and `cultivation.remove` through the shared action dispatcher. The catalog describes their arguments; definitions expose supported crops, the watering dose and threshold. No new external service is involved.

Save schema **118** adds an optional order registry. Older colonies receive no new orders or supplies. Original schema117 and earlier reject the new fields before migration. Current saves validate policy identities, installed targets, settings and native job links while allowing obsolete plant references to be reconciled normally.

Observation/recording **55** exposes each order, its target and linked job, plus detached state and the next kind of work. Named `cultivation.order.configured`, `.enabled`, `.removed`, `.scheduled`, `.completed` and `.stopped` events describe transitions. Existing planting, watering, harvest and cargo events retain the physical details.

## Verification scope

Checkpoint122 passes **98 distinct focused and affected cases: 64 new and 34 existing**. Checks cover native finite tending, saved continuation, holds, cancellation, plant replacement, site/floor identity, action parity, observations and hidden controls. A prepared mature bed completes native harvesting followed by paid watering within an 80-tick cap; another check removes the policy while its worker carries water and verifies that the existing job still finishes. A genuine schema117 planted-bed save retains its exact previous-build continuation.

The first gate passed97 cases. One test omitted environmental water exports from its conservation equation; accounting for those exports and checking held depot stock explicitly made that case pass. Runtime source remained unchanged. Prepared beds and affected upstairs work do not establish ordinary base startup, a complete upstairs living journey or sustained settlement. [Verification status](verification-status.md) records the scope.
