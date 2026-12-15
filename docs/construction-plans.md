# Construction plans

Construction plans let a settlement wait for mined, refined or delivered materials before starting a building. They reuse the existing paid construction system at home and at external bases.

A visiting [supply crew](supply-runs.md#construction-stops) can stay to build once the freight is handled. Plan the structure before delivery. The usual admission check still requires workers, access and materials. See the [one-alloy floor example](verification-status.md#building-on-the-second-delivery).

The [full-night planner](power-networks.md#plan-for-a-full-night) can add a battery, its floor and a solar array in a small group. A full extension can also include multiple banks, panels, foundations and a cable route. All proposed cells must pass the normal placement rules and the entire group must fit the pending queue. After admission, each plan has its own ID and can be managed independently.

## Two-crew cabin

At a remote settlement, open **Residents & habitat → Two-crew cabin**. Review **Build sites** before approving either stage. The planner looks for a clear ground-level site near the landing dock. It tries the six orientations on the hex grid, checks the route to the entrance with the new walls in place and requires a separate route to an outside tank without passing through a door. Existing intact hull sections can reduce the quote.

| Stage | What the crew builds | Cost on the tested wreck |
| --- | --- | --- |
| Shell | Five interior floors, ten hull walls, one pressure door and two solar arrays | 38 alloy |
| Equipment | Two bunks, climate unit, life support, regulated vent, cable under the door, pipe through the wall, outside tank and its floor | 30 alloy and 4 components |

Each approval adds the displayed group of ordinary plans. Deliver materials and keep workers available. Return after the first stage finishes to approve equipment. The planner recognizes the floor pattern and entrance from actual construction, including pending jobs and plans. It can offer a missing shell order after cancellation. Keep unrelated pipes and devices clear of the proposed gas route. If a line is incomplete, inspect the individual orders before connecting it.

The two panels can produce 8 kW in clear daylight. The three powered devices together draw 7 kW. No bank or air shipment comes with the cabin. Inspect [night power](power-networks.md#plan-for-a-full-night), room pressure, oxygen, CO₂, heat and the [resident requirements](staffed-orbital-outpost-design.md) before assigning anyone. By default, the scrubber can still receive direct deliveries through the door. Use [Recycle only](atmosphere.md#recycle-only) to leave fresh supply to the outside tank and vent. [The first construction trial](verification-status.md#building-the-two-crew-cabin) measured both routes.

## Plan, supply, build

In Build mode, select a structure and click a legal tile. A map marker shows the pending plan. Its inspector reports placement, access or material shortages; pause, resume and remove controls stay in a collapsed panel.

A plan holds no supplies and assigns no crew. When local workers can reach the target and enough unheld, unclaimed materials are reachable at that site, it becomes an ordinary paid build job. Crew then collect and deliver the actual inputs before constructing anything. Selecting a structural material keeps its normal costs and physical properties.

The plan disappears when that paid job is admitted. Cancelling the job uses the existing physical refund and carried-cargo rules; it does not create a replacement plan. Removing or pausing a pending plan moves no supplies. Already admitted jobs are independent.

Plans are saved at their actual site and floor. They can wait while a remote site has no available local workers or active field work. Returning residents or expeditions still need real supplies and valid routes; home stock is never borrowed for a remote build.

## Placement and limits

Creation uses the same placement rules as an immediate construction order. The target must be installed and legal now, or become legal after the explicit paid-floor prerequisite described below. Planning does not mine terrain, clear piles, create stair/riser prerequisites or create unsupported decks. If placement or access changes later, the saved plan remains visible and waits for the obstruction to be resolved.

There are at most 256 pending plans per colony. A cell can hold one floor plan and one floor-requiring equipment plan; other same-cell combinations are rejected. Plans do not reserve cells against independent native work. An independently completed building is not silently counted as completion of a plan; a conflicting plan can be removed explicitly. Admission attempts rotate through pending plans, with at most four attempts per tick. Selected priority applies to the admitted job.

## Paid floor prerequisites

When Build places equipment that requires a habitat floor on clear bare terrain, it includes a separate paid floor plan using the selected construction material. The build description shows the additional floor cost. The floor must be physically completed before materials can be reserved for the equipment.

An existing floor plan or paid floor job is reused unchanged, including its material and priority. An actual floor needs no new floor plan. Creating both plans is atomic: a blocked target, exhausted plan capacity or invalid request creates neither half and spends nothing.

Inspect each plan separately to pause or remove it. Removing equipment leaves its floor plan intact. Removing or cancelling the floor leaves the equipment waiting for a real floor; no replacement is silently created. You can explicitly plan a new floor at that cell later. Installed upper decks still require actual support beneath the floor.

This applies to the equipment covered by the native habitat-floor rule. It does not create stairs, riser ports, terrain-clearing work or a general chain of prerequisites.

## Shared actions and observations

- `construction.plan`: `site`, `x`, `y`, `building`; optional `z`, structural `material`, `priority` (1, 3 or 5), and `foundation` (`alloy` or `composite`) for eligible equipment.
- `construction.plan.enable`: `plan` and `enabled`.
- `construction.plan.remove`: `plan`.

Player and local agent controls use these same actions. Existing `job.order` remains available for immediate paid construction. Plans have stable `construction-plan-N` IDs, detached `construction_plan` observations, actual-floor tile links and derived readiness. Named creation, enablement, removal and native-job handoff events retain transitions that could otherwise occur within one tick.

Save108 permits the floor/equipment pair while preserving the pending-plan fields introduced by save107. Original schema107 saves still reject paired targets before migration; older saves load without inventing floors or plans. Observation43 adds prerequisite links and the full list of plans at a tile while retaining the earlier first-plan link. The package version remains 0.1.15 while this checkpoint is unreleased.

## Verification scope

Checkpoint110 passes 70 distinct focused cases, including atomic creation, reused pending/paid floors, independent cancellation, native placement/support, original107 migration, paired saves and shared observations. One test setup lookup was corrected; game source did not change after readiness.

An original-stock colony completes the paid floor at tick10, reserves the battery at tick11, physically carries its inputs at tick16 and completes it at tick27 within a 60-tick cap. Exactly five alloy and one component are consumed; the new bank starts empty. Six exact save boundaries, both job-handoff events and observation reconstruction pass. A paused browser check verifies both plan markers, separate collapsed controls and removal of only the floor while the battery keeps waiting. This verifies the floor/equipment sequence, not resource extraction, an external voyage or habitation.

The following results describe checkpoint109.

All 74 focused cases pass: 38 new controller, save, interface and shared-action checks plus 36 affected construction and compatibility cases. A paused browser check verifies creation, the map marker, pause/resume and removal.

A bounded original-stock colony builds a second depot at tick11 and refines mined ore. At the tick91 budget stop, two new alloy remain with their hauler and the floor plan correctly still waits. The held 34 starter alloy stay untouched; total alloy is conserved, and the stopped save roundtrips exactly. This does not verify completion of the planned floor. The complete ordinary external-planet gather/process/build/export journey and sustained habitation remain separate unfinished milestones. See [verification status](verification-status.md) and the [roadmap](../ROADMAP.md#external-planet-development-and-base-building).
