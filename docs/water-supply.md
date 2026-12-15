# Ice extraction and water supply

Implemented September 16, 2026. Water now has a physical replenishment chain beyond the initial stores:

**Finite ice seam → mining → loose ice → depot → processor input → staffed processing → water output → depot → consuming machinery.**

The [floor water and recovery](floor-water.md) extension connects delivered water to tanks, puddles, pumps, faults and fire. The verified schema35 [closed plumbing](plumbing.md) extension adds another supply path: powered adapters can connect finished water output, storage and recipe inputs through finite pipes. The resource-production rules below remain in use; current acceptance is tracked in [verification status](verification-status.md).

## Reserves and extraction

New colonies have six exposed surface seams southeast of the habitat, at x17–18/y14–16. Each contains 12 ice, for 72 units total. Bare comet ice tiles also have finite 12-unit reserves. Terrain reserves are not inventory and cannot fund recipes or appear as available depot stock.

Use the existing **Extract** designation. Each completed seam order produces up to 6 ice in a pile at that tile and subtracts that amount from the reserve. Cancelling unfinished work leaves the reserve intact. Exhausted seams stay exhausted through saves and revisits. Buildings require extracting the remaining seam first; power cables may cross it.

Comet volatile deposits now yield **12 raw ice and 3 fuel** once, replacing their previous direct-water yield. Bare ice seams offer additional recoverable water without more fuel. All remote output uses the existing finite hold, cargo filters, physical hauling, return boarding and surface unloading. Ice is accepted by new shuttles by default. The comet approach window and expedition hazards still apply.

## Processing and shared demand

| Property | Ice processor |
| --- | --- |
| Construction | 6 alloy + 1 component, 10 work, habitat floor |
| Power | 3 kW from connected wiring |
| Recipe | 2 ice → 2 water |
| Labor | 20 Production work, physical adjacent operator |
| Storage | Existing two-batch input buffer and 12-unit output buffer |
| Orders | Continuous, fixed batches, shared stock target or [Supply workshops](workshop-supplies.md). At home also [Supply workshops and flights](workshop-supplies.md#supply-workshops-and-flights) |

In the development build, a seam or a volatile deposit yields solid ice at its extraction tile's temperature, capped at 0 °C. A colder comet therefore yields colder freight. Mined ice keeps its heat through hauling, storage and flight. Stacks mix by mass and energy. The inspector shows how cold a pile is and how much energy the processor still needs.

Two conditions finish the batch. An operator must deliver 20 labor, and the batch must reach the energy of two liquid water units at 0 °C. Each staffed, powered tick puts up to 1.95 kJ of the machine's 3 kJ electrical allocation into the batch. The existing equipment heat reaches the compartment. Two units of solid ice starting at 0 °C need 160 kJ to melt, so the standard heater alone needs at least 83 operating ticks. Optional [surplus heating](power-networks.md#surplus-ice-heating) adds up to 1.95 kJ per tick once the ice is loaded. Ice below 0 °C must warm first. The output water retains its final energy.

The batch holds onto work and heat through pauses and save/load. Dismantling returns the partly processed feedstock with the heat it actually received. A different processor only needs to supply the remaining heat, along with its own filtration work. Sealed feedstock remains insulated between uses.

No starting processor or extracted ice is granted. The recipe needs delivered ice, power, an operator and output space. It does not require a breathable room or impose its own room-temperature range; workers still follow normal suit, recovery and safety rules.

Existing consumption recipes remain unchanged: hydroponics and medical/atmosphere production use water, and nutrient recycling uses a fractional amount. Depot hauling provides their original input path. The plumbing extension adds a finite alternative: an intake collects unclaimed finished water, and an outlet fills the consumer's unreserved desired input capacity. It preserves haulers' pickup/delivery claims and still requires an operator and other ingredients. Stock targets keep counting available and promised output through the normal production system; sealed pipe reserves do not silently become available depot stock.

Power loss, pause, worker recovery and maintenance preserve committed ingredients and progress. Rejected or full depots can prevent ice pickup or leave processed water in output. Full output halts new processing. Dismantling returns unfinished ice and completed water as loose supplies. The machine adds industrial hum, room heat and maintenance demand through existing definitions, and is incompatible with designated living, care and crop rooms.

## Automatic heating

Inspect an installed ice processor and expand **Automatic heating**. Choose **Enable automatic heating** to free the operator once the batch has all 20 work units. This is useful when the ice is very cold and the same worker needs to tend crops or move supplies.

- A worker still has to load two real ice and do the initial work. The switch starts off. You can also turn it on while a worker is waiting for an already prepared batch to melt.
- Once the labor is done, the processor can heat that batch without an operator. It uses its normal 3 kW allocation. The ice gains up to 1.95 kJ per powered tick. The panel shows how much heat and labor remain.
- [Daylight only](power-networks.md#daylight-only-work), battery reserves, loss of power, fire, service and manual pauses can interrupt the heater. [Surplus heating](power-networks.md#surplus-ice-heating) and stored heat can help with the same batch. The regular heater can use batteries, so check night coverage first.
- Once the ice melts, a worker must return to release two water. Until then the paid batch stays inside the machine, even across a save or a change of settings. Turning the setting off during a cold wait returns heating to the operator.

In the [relay trial](verification-status.md#ice-heating-during-a-supply-flight), the operator worked in hydroponics during the wait. The two water reached storage five ticks after the operator finished the batch.

## Ending a finite production run

Use a fixed batch order to bound water or air production. Changing its count to zero lets an already started batch finish; **Pause production** stops work immediately and preserves that batch. When planning a final water reserve, include those unfinished transformations: an active ice batch will produce two water, while an active atmosphere batch has committed one water that will be consumed. Check the actual remaining supplies after the batches finish. See [production orders](production-orders.md) for the shared controls.

## Inspection and future agents

The hidden tile inspector shows seam quantity and next extraction yield. The hidden Colony inspector shows depot water, depot ice, remaining surface reserve and intact processor count. These counts describe current stores and structures; they are not an estimate of time until depletion or a guarantee of accessible supply. The main resource bar has no new ice entry.

- Tile `deposit={resource:'ice',remaining}` fields retain their stable tile IDs and use the `geology` change label.
- Each site's observation includes `waterSupply`, labeled `water` in deltas.
- `job.order` handles extraction and construction; existing production, depot, cable and cargo actions handle the rest.
- Definitions expose processor cost/recipe and seam capacity/extraction quantity.
- `resource.extracted` identifies the tile, worker, job, output and remaining seam quantity. `deposit.depleted` marks the last extraction.
- All staffed production now emits `production.batch.started` with committed inputs, alongside the existing completion marker. Small inventory/progress changes remain in structured tick records.

The interface and recordings remain local, optional and independent of saves/RNG. See [simulation interface](simulation-interface.md).

## Saves and verification

Save schema **24** originally introduced this supply system and accepted earlier supported versions. Version 23 migration adds reserves only on eligible unoccupied terrain, skipping structures, piles, cables and designated/reserved job locations. It preserves existing inventories, crew, work progress and depleted reserve records; adds no extracted ice or water; expands only unrestricted depot filters; and enables shuttle ice when the old shuttle accepted water. Selective depot policies and water-excluding shuttle policies stay unchanged. Pending comet volatile orders keep their progress and receive the updated raw-ice yield when completed. Current saves never reseed terrain on load. This describes the original migration, not the current schema number; see verification status.

The original sixteen focused tests cover physical construction, finite extraction/cancellation, depot delivery, processing/operator requirements, power interruption, all four water-consuming recipe families, storage rejection/congestion, stock targets, dismantling, real comet transport, migration with occupied terrain and unfinished extraction, deterministic continuation, malformed reserves/batches, and structured action/event records. This historical coverage does not establish that the later plumbing changes pass integration.

Isolated Firefox verified seam and processor drawings, extraction through a player control, processing, recipe/pause controls, water summary, stable labels, event records and schema-24 save/reload. Screenshots were inspected; no scoped application errors occurred.

## Remaining scope

This extends finite supply; it does not make the colony self-sufficient forever. Supplied water tanks, floor recovery and [closed plumbing/reservoirs](plumbing.md) are implemented and verified in their documented scopes. Renewable collection, wastewater treatment, contamination, drinks/thirst, passive ice melting/sublimation, phase-change heat accounting and generated water geology remain unfinished. Extracted ice is an abstract sealed commodity, with no ambient spoilage. Surface reserve placement and the current comet are authored; generated worlds and broader travel remain part of the full game backlog.
