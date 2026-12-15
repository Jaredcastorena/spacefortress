# Water recovery

The **Water reclaimer** turns colony waste into a small, finite supply of usable water. It gives a supplied base another production option when imported water or local ice is scarce.

## Build and operate

- Install it on a habitat floor for **5 alloy, 1 component and 10 construction work**. A construction plan can include a separate paid floor prerequisite.
- Provide **3 kW**, breathable air above **40%**, and a room temperature of **5–45 °C**.
- Assign a crew member with **Production 2** or better. Each batch consumes **1 delivered waste** and requires **40 operator work** to produce **0.5 water**.

The ordinary hauling system supplies waste and collects water. A neighboring water intake can collect the output into plumbing instead. Neither output path creates additional water. The reclaimer competes with the nutrient recycler for the same finite waste supply.

Continuous, fixed-batch and stock-target orders use the existing production rules. Stock targets include physical water and promised production. A target of one water needs two batches if nothing else covers it. Supply routes, start conditions, staff availability, output space, maintenance and power can prevent new work. The inspector shows the recipe and requirements inside the existing hidden menu.

Changing a future order preserves already committed waste and progress. Pausing stops work without deleting the batch. Native dismantling retains the existing spill behavior. The construction-production mode remains limited to refineries and fabricators.

[Supply workshops](workshop-supplies.md) follows local water requests and an optional extra target. At home, [Supply workshops and flights](workshop-supplies.md#supply-workshops-and-flights) also covers shuttle cargo and maintained reserves. Each completed batch still consumes one waste and makes half a water.

## Heat and ownership

Waste does not yet track its bound water or chemical heat. This recipe therefore uses an explicit game conversion: recovered water enters at the existing **20 °C reference energy**. It then exchanges a finite amount of heat with the actual room before being sealed. Packet heat gained equals room heat lost, and the thermal packaging counters record that exchange.

This conserves the room/packet exchange relative to the introduced reference energy; it is not a closed chemical model of waste. The sealed water retains its actual heat during partial hauling, intake collection and save/reload. The existing breathing-mix packaging arithmetic is unchanged.

## Shared actions and saves

Players and agents use the existing `construction.plan`, `job.order`, production-order and machine controls. Definitions expose the new building, recipe and floor requirement. Observation/recording **46** adds the named `production.water.packaged` event with `entity`, `actor`, `job`, `room`, `amount`, `referenceHeat`, `heat` and `roomExchange`. Ordinary batch events identify the `waterReclaimer` recipe and finite input/output. These are observations, not inferred rewards or proof of chemical causality.

Colony save schema **111** retains the existing machine, job and inventory fields. Valid older colonies receive no machinery or resources during migration. Original schemas110 and earlier reject new reclaimer references in installed buildings, jobs and pending plans before migration. Current saves use the native strict construction, batch and packaged-water validators.

## Verification boundary

Checkpoint113 passes **72 distinct focused cases: 39 new and 33 affected**. Coverage includes finite operator work, order and environment blocks, room/packet heat, unchanged air processing, partial plumbing and haul claims, current and genuine older saves, hidden controls, rendering commands, shared actions and recording reconstruction/replay. Test setup corrections are documented in [verification status](verification-status.md#local-water-recovery).

Prepared fixtures and a one-tick completion boundary verify those mechanisms. They do not establish sustained external-base habitation or complete the ordinary gather/process/build/export journey. [Roadmap](../ROADMAP.md#external-planet-development-and-base-building) · [Production orders](production-orders.md) · [Plumbing](plumbing.md)
