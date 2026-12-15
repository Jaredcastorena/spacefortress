# Structured simulation interface and recordings

Save 161 and observation/recording 108 add [Automatic heating](water-supply.md#automatic-heating). Send `production.auto_heat` with `site`, `x`, `y`, optional `z` and boolean `enabled`. The ice processor stores `machine.autoHeat` only when enabled. The independent `machine.iceAwaitingUnload` flag marks a fully prepared batch melted outside an operator stroke. Both flags are sparse true. Existing saves open with the switch off.

When either flag is set, `derived.autoHeat` reports the phase, remaining heat and labor, rated power and status. Changes use `auto_heat`. Events `production.auto_heat.configured`, `production.auto_heat.released`, `production.auto_heat.applied` and `production.ice.ready` identify the setting, operator handoff, electrical input and completed melt. Only `production.batch.completed` records the resulting water. Follow `inventory.transferred` to verify delivery.

Save 160 and observation/recording 107 add [flight cost protection](standing-supplies.md#protect-home-reserves-from-flight-costs). Pass optional boolean `protectServiceReserve` to `supply.policy.configure`. The order stores true only when enabled. Older orders keep cargo-only limits. Existing trips and manual supply runs are unaffected.

For a protected policy, `preview.serviceReserve` and `supply.policy.checked.serviceReserve` report resources with both a positive home minimum and an outstanding service cost. Each entry includes `minimum`, `service`, `required`, `reachable` and `missing`. The map is empty when no flight costs overlap a minimum. The booking check can return `service_reserve` when a payable flight would breach the floor. Existing empty-load, capacity and `departure_supplies` checks still take precedence. The supply policy observation uses `supply_policies` changes. A workshop planning a future flight counts the higher of this route’s applicable floor and the shared replenishment target.

Observation/recording 106 adds [stock source priority](extraction-stock.md#prioritize-one-seam) without changing save 159. `extraction.configure` and `extraction.area` retain their arguments. Use `priority` 5, 3 or 1 for High, Normal or Low. Priority now also orders eligible sources inside a matching site, resource, mineral and target group. Reconfigure one cell to change its priority. Area commands preserve existing orders.

Stock orders expose `derived.stockSources` alongside `stockDemand`. The fields `selected`, `active`, `ready`, `depleted`, `bestPriority` (null when none are ready), `higherReady` and `candidate` describe that group and the inspected order. Ready counts idle candidates before testing demand. A covered order can be ready and still report `waiting_stock`. Changes use `extraction_orders`. On stock jobs, `extraction.order.scheduled` adds `stockSelection` with `priority`, `readyAtStart` and `higherAtStart` from the beginning of the scheduling pass. The event’s `stockDemand` reflects previous admissions in that pass. Use order IDs and the stopped, scheduled and completed events to follow a handoff.

Save 159 and observation/recording 105 add [Meter breathing mix](atmosphere.md#meter-breathing-mix). Use `life_support.meter_air` with `{site,x,y,z?,enabled}` for a scrubber. The boolean switch persists as `machine.meteredAir: true` only while selected. It can coexist with `recycleOnly`. Older saves start with metering off. Equipment under airlock control rejects the switch.

On the scrubber, `derived.lifeSupport` adds `meteredAir`, `meterState` (off, limited, bypass or suspended) and `maxAirPerTick`. The last value reports the current ceiling before stock and room demand. Readings and switch deltas use `life_support`. A real change emits `life_support.meter.changed` with entity, previous and next selections, stored air and tick. With metering selected, `atmosphere.supplied` includes the three meter fields as used after filtering and recycling. Use its amount and heat to measure actual supply. A later observation can already show a different state.

Save 158 and observation/recording 104 add [Daylight only](power-networks.md#daylight-only-work). The shared action `production.daylight` takes `{site, x, y, z?, enabled}`. A powered staffed workshop stores `machine.daylightOnly: true` while the schedule is active. Disabling the schedule removes the field. Earlier saves retain their previous behavior.

On a configured workshop, `derived.productionDaylight` reports `enabled`, `daylight`, `holding`, `nextTransition`, `ticksUntilChange` and `ratedKW`. The holding flag describes the schedule alone. Look at power allocation and production eligibility for actual operation. Changes use `production_daylight`. Edits emit `production.daylight.configured`. A boundary crossing emits `production.daylight.changed` per configured workshop with its planet, transition, local state and time to the next change. Actual energy use and work remain separate records.

Save 157 and observation/recording 103 add [Refill a depot](workshop-supplies.md#refill-a-depot). A player or local agent selects a single output through `production.links` and chooses the `depotSupply` mode of `production.order`. For example, with an installed ice processor at (9, 8) and a cargo depot at (12, 9), the following orders request two extra water. The link action replaces both lists. Here the processor may collect ice from any suitable source.

```js
const producer = { site: 'surface', x: 9, y: 8, z: 0 };
const depot = { x: 12, y: 9, z: 0 };
const links = api.act('production.links', { ...producer, inputs: null, outputs: [depot] });
if (links.ok) api.act('production.order', { ...producer, mode: 'depotSupply', limit: 2 });
```

The `depotSupply` definition maps producer buildings to resources. The order accepts an integer limit from 0 to 1000. The existing order field persists the mode and extra quantity. Earlier saves retain their orders and reject the new mode in older versions.

Read `derived.production.depotSupply` on the producer. Changes use `depot_supply`. The report identifies `resource` and `depot`. Its `required` quantity adds `minimum`, `crew`, `extra` and `requests`. Coverage adds `available` after claims, `transit`, `output` and `promised`. The positive difference is `shortfall`. The amount requested now is `missing`, bounded by `space` and zero when blocked. Check `blocked` first for `choose_depot`, `missing_depot`, `withdrawal_hold`, `not_accepted` or `full`. A missing or unselected destination has no measured inventory. Existing batch, transfer, consumption and supply events record physical changes.

Observation/recording 102 adds a [dedicated air depot](workshop-supplies.md#a-dedicated-air-depot). Save 156 is unchanged. Use `production.order` mode `air` with `production.links`. The processor's single output position and the scrubber's single input position must match, including floor. Give the input link `kind: "stock"`. The order also works away from home.

The `lifeSupportSupply` definition is now schema 2. A processor with exactly one output link exposes `derived.production.lifeSupportSupply.route`. Deltas use `life_support_route`. The route has the depot entity ID in `depot`, qualifying refill demand in `requests`, haulable stock in `available` and any unfilled depot reserve plus crew buffer in `minimumGap`. The fields `transit`, `output` and `promised` distinguish deliveries to storage, unclaimed finished output and planned yields. `missing` gives the additional producible quantity for this route, limited by depot space. `blocked` is null, `missing_depot`, `withdrawal_hold`, `not_accepted` or `full`. Read the parent `missing` for total production demand. Use `inventory.transferred` and `atmosphere.supplied` to distinguish predictions from actual deliveries and injection.

Save 156 and observation/recording 101 add [suit allowances](expedition-logistics.md#planning-for-suit-refills) to `freight.load`. For a surface load with `topUpAir: true`, optionally supply a `suitPlan`. Its three fields are required. The crew list contains one or two distinct living people at home. Exposure is a whole number from 0 to 600 ticks per person. The home minimum is a number from 0 to 1000.

```js
const items = { air: 10, food: 4, water: 2, alloy: 2 };
const suitPlan = { crewIds: ['crew-0', 'crew-6'], exposureTicks: 40, homeAirMinimum: 18 };
const quote = api.previewFlightSuits(items, suitPlan);
if (quote.ok && quote.shortfall === 0 && quote.topUp > 0) {
  api.act('freight.load', { items, topUpAir: true, suitPlan });
}
```

A valid quote gives `oxygen`, `projectedOxygen`, `refillNow`, `refillProjected`, `currentTarget`, `target` and the home freight budget. Compare `homeAirAfter` with `homeAirMinimum`. The `shortfall` includes this minimum. An air quote can succeed when capacity, a busy berth or other resources will block the order. Read the action result. The preview never reserves goods.

The stored `job.flightSuitPlan` carries the submitted fields and the ordered list of oxygen readings taken at admission. The active plan is visible at `site:surface.derived.flightAir.suitPlan`. The event `freight.suit_air.reserved` identifies the job, crew, exposure, levels, projected and current costs, stock aboard, service share, cargo air and total pickup. Changes use `flight_service`. Older saves reject a plan. An existing base-only job keeps its original target.

Save 155 and observation/recording 100 add an optional Boolean `topUpAir` to [manual home loading](expedition-logistics.md#loading-flight-air-with-cargo). A request such as `freight.load({items:{air:10,food:4,water:2,alloy:2},topUpAir:true})` reserves cargo and the shortfall to 10 service air together. The default is false. The flag applies only at home. The ordinary freight limit still applies to the manifest.

While the home shuttle is usable, `site:surface.derived.flightAir` reports `target`, `aboard`, `inProgress`, `topUp`, `reachable`, `cargoAir`, `required` and `shortfall`. The observation uses an empty draft. Add the air in your draft to `topUp` and compare the result with `reachable`. The interface shows this combined estimate. Other materials and access are rechecked at admission.

An active combined order stores `job.flightAir` as the service share of `job.cost.air`. It creates no extra inventory owner. Older saves reject this field. The system label is `flight_service`. The event `freight.ordered` reports the original cargo and a separate `flightAir`. Pickup and staging report the actual combined parcels. Completion emits `shuttle.supplies.loaded` with reason `freight_air_top_up` and `freight.loaded` for the respective quantities and heat.

Save 154 and observation/recording 99 add the [crew supply buffer](depot-reserves.md#crew-supply-buffer). Both control paths use `supply.crew_buffer` with `{site,x,y,z,count}`. Omit `z` for deck zero. An integer from 1 to 64 configures this stockpile or dock. Zero removes the setting. Repeating a count leaves state unchanged.

An enabled tile stores `crewBuffer` and exposes `derived.crewBuffer` with `count`, `maximum`, `source` (`stock` or `imports`) and `resources`. Each of `food`, `water` and `air` reports numeric `target`, `available` and `haulable`. Changes use system `crew_buffer`. The event `supply.crew_buffer.changed` reports the tile, source and previous and new counts (`before` and `after`). A released claim emits `supply.crew_buffer.pickup_cancelled` with crew, source, requested items and reason (`buffer_changed` or `pickup_recheck`). Saves predating 154 load with the buffer off and reject an injected field.

Save 153 and observation/recording 98 add [lichen cutting](nutrient-recycling.md#cutting-lichen). Use `job.order` with `{site,x,y,z,kind:"cutLichen"}` and omit the building. The local agent API exposes `definitions().lichenCut`. A lichen entry in the tile’s `derived.flora` includes `cut` with plant eligibility, message, code, minimum biomass, biomass cost, work and waste output. Ordinary field authority, access and competing jobs still apply. Lichen stays ineligible for food gathering.

A pending job stores the native plant identity and remaining Production work. The live patch supplies the biomass. `flora.lichen.cut` records plant, tile, worker, job, biomass before and after, amount cut and waste deposited. A stage change is a second observation of the same cut. Grazing can invalidate unfinished work and produce an automatic `job.cancelled`. Follow `inventory.transferred` for actual shipments and `production.batch.started` and `production.batch.completed` for processing.

Observation/recording 97 adds [depot pest control](food-and-ecology.md#depot-pest-control). Colony save 152 stays unchanged. Where relevant, read `entities["site:"+site].derived.pestControl`. This snapshot includes live `pests`, `exposedFood`, `coveredFood`, `readyTraps`, `pending`, individual `traps`, `status`, `message` and an optional `proposal`. Each trap reports its coordinates, accessible `bait` in food units, `inRange` pest count and condition (`ready`, `broken` or `no_bait`). Bait is shared. Avoid summing it across traps.

For a ready offer, send `construction.trap.plan` with exactly `{site, proposal: report.proposal.key}`. The same command is available through `planTrap`. A changed offer returns `trap_changed`. Read again before issuing a new command. The plan uses the ordinary construction queue and can exist before any tibble arrives. No payment or capture occurs on planning. Status can also be `planned`, `covered`, `no_bait`, `no_depot` or `no_space`.

Site changes use system `pest_control`. The named events are `pest.arrived` (entity, origin and target), `construction.trap.planned` (target tile, depot, created plan IDs and cost) and `pest.bait_spent` (trap, pest, food and per-depot source amounts). The existing `pest.captured` event describes the same payment. Count the bait once. Actual ration loss remains in `pest.fed` and hatching in `pest.born`.

Save 152 and observation/recording 96 add [climate heat boost](temperature-and-climate.md#heat-boost). Send `climate.heat_boost({site,x,y,z,enabled})` with a Boolean setting. Omitted `z` targets the landing deck. Only enabled boosts store `climate.heatBoost: true`. Older saves keep ordinary climate behavior.

Read `derived.climateBoost` on the tile for `enabled`, `allocatedKW`, `limitKW`, `reason` and `heatToSafe`. The shortfall measures heat needed to reach 5°C at current capacity. It is null outside a room and zero at or above 5°C. It says nothing about excessive heat, oxygen, pressure or residence eligibility. Circuit `climateBoosts` lists preview loads by entity and kW. Use `definitions().climateBoost` for the limits.

A changed setting produces `climate.heat_boost.changed`. Each paid transfer produces `climate.heat_boost.applied` with the unit, circuit, room, energy in kJ, heat added, target and immediate before/after temperatures. The normal thermostat, gas transfer and boundary exchange may change the final temperature later that tick. The setting and derived values use the `climate_boost` change system. The electrical and thermal ledgers already include the transfer.

Save 151 and observation/recording 95 add [priority tank deliveries](gas-networks.md#priority-delivery). Send `gas.prioritize_air({site,x,y,z,amount})` with a whole number from 1 to 80 to set or replace the remaining amount. Zero clears it. The deck defaults to zero. Airlock-owned controls reject edits. Earlier saves have ordinary hauling. Only an installed gas tank machine can store `priorityAir`, a positive remaining quantity through 80. Partial deliveries can leave fractional values. An exhausted setting is omitted.

Read `derived.airPriority` on a tank for `remaining`, `storedAir` in its input buffer, `incomingAir` and `available`. Availability checks equipment condition, enabled state, fire and airlock control. Check routes, workers, stock and buffer space separately. The change system is `gas_priority`.

- `gas.priority.changed` records a changed request. Repeating the current amount has no effect.
- `gas.priority.assigned` marks a pickup chosen before a routine build. Ordinary haulers can deliver without this event.
- `gas.priority.delivered` reports the actual deposit, previous and remaining amount, actor and completion flag. The inventory transfer is the same physical movement. Use `gas.loaded` for subsequent admission to the gas network.
- A booked construction stop can include `airHaul` with the visiting crew ID, tank entity, amount remaining and phase (`ready`, `pickup` or `delivery`). The original deadline stays fixed.

Observation and recording 94 extend [night power planning](power-networks.md#plan-for-a-full-night). Save 150 is unchanged. On a site entity, read `derived.nightPower` by circuit. If a small group fits, `proposal` retains that choice and `expansion` may offer the whole shortfall. If only a full extension fits, it occupies `proposal`. A full offer has `fullCycle: true`, a nominal `chargeTicks` estimate (null without surplus), and placements that may include cable. A placement with `floor: true` adds a separate foundation plan.

Send `construction.power.plan({site, circuit, proposal})` with the exact key of the chosen offer. The simulation recomputes both choices. A stale key queues nothing. The event `construction.power.planned` includes `fullCycle` and `chargeTicks` for a full extension. The `power_planning` change reports pending work. Use `power.battery.transferred` to measure actual charge and discharge.

Save 150 and observation/recording 93 add [independent scrubber recycling](atmosphere.md#recycle-only). Send `life_support.recycle_only` with `{site,x,y,z,enabled}`. The deck defaults to zero. Only the installed scrubber machine stores `recycleOnly: true`. An absent flag permits refills. Earlier saves preserve their previous supply behavior.

On the tile, `derived.lifeSupport` reports `recycleOnly`, `makeUpEnabled`, `operating`, `storedAir` and `incomingAir`. Incoming air includes assigned pickups and carried deliveries once each. The refill setting describes permission. Only `atmosphere.supplied` confirms injection from a scrubber. Observe `gas.released` for a vent.

The `life_support` changes include mode and readings. A real switch emits `life_support.recycle_mode.changed` with the unit ID, previous and next flags, stored air and tick. Whenever a working unit converts CO₂ or filters smoke, `atmosphere.recycled` records its tile ID, room ID, `co2Converted`, `oxygenProduced`, `smokeFiltered`, `recycleOnly` and tick. Repeating a setting emits no change event.

Observation and recording 92 add `derived.cabin` on remote settlement sites. The [two-crew cabin](construction-plans.md#two-crew-cabin) reports `stage` (shell, equipment or complete), `status` (ready, pending, blocked or installed), anchor and message. When ready, `proposal` contains cost, placements, steps from the dock to the entrance and a key. Send `construction.cabin.plan` with the plain site ID in `site` and the exact current key in `proposal`. A stale quote returns `cabin_changed`.

The `construction.cabin.planned` event carries the anchor tile ID, site, stage, placement list, created plan IDs and cost. The outside tank's floor gets a separate plan ID. Follow the normal job events to verify completion. The `cabin_planning` changes describe offers and construction status. Use room readings for habitability. Save 149 and region 3 are unchanged.

Observation and recording 91 expose [external gas supply](gas-networks.md#external-gas-supply) in the remote site’s `derived.gasFeeds` when rooms exist. Each row gives the room ID, anchor, volume, status, message, vent demand and a proposal when ready. Pass the plain site ID, exact room ID and unchanged `proposal.key` as `{site, room, proposal}` to `construction.gas.plan`. The dispatcher checks the current proposal again. A changed route or duplicate returns `gas_feed_changed` without adding any plans.

The `gas_planning` changes describe available routes. The `construction.gas.planned` event records the room as `entity`, site, circuit, placements, created plan IDs, cost and demand in kW. Use `construction.plan.started` and `job.completed` for paid work, then `gas.loaded`, `gas.transferred` and `gas.released` for physical supply. Save 149 and region 3 are unchanged.

Observation and recording 90 add `door.threshold.stepped_aside` for a completed [Quick seal](atmosphere.md#leakage-and-doors) step. The door tile ID is both `entity` and `from`. The record includes the crew ID in `actor`, the destination tile in `to`, `site`, `tick` and a `reason` of `habitat` or `exterior`. This records one crew member moving. Use `door.threshold.changed` for the last occupant leaving and `atmosphere.door.vented` to measure gas loss. Save 149 and the existing `door.mode` command are unchanged.

Save 149 and observation/recording 89 add [automatic debris cover](staffed-orbital-outpost-design.md#working-through-a-debris-pass). Use `expedition.debris_cover({enabled: true})` to enable the policy for all wrecks. Passing `false` removes the optional colony field `debrisCover`. Older saves start with it absent. The command leaves the current supply order in effect.

Each wreck's `site:<id>.derived.debrisCover` exposes `enabled`, the plain `site` ID, `period`, absolute `nextPass`, `ticksUntil` and a detached `crew` list. Each visitor has a stable ID, name, `protected`, `atDock`, `routeSteps` and `coverIn`. These are current estimates. A missing dock route yields null for both numbers. A protected floor can still be cold or empty of air. The countdown always points to the next future pass, even in the observation immediately after an impact.

The `debris_cover` change group tracks policy and forecast deltas. `expedition.debris_cover.changed` records actual setting changes. `wreck.debris.cover` records each diverted work turn with a pass tick, worker, job, tile IDs, destination type, movement status and reason. At impact, `wreck.debris.sheltered` records physical protection when the policy is enabled. It can include residents already under cover. `wreck.debris.exposure` continues to record actual hits. Protection alone does not prove that a diversion caused it.

Observation and recording 88 add [night power planning](power-networks.md#plan-for-a-full-night). Save 148 is unchanged. On a remote settlement site with active loads, read `derived.nightPower` on the site entity. Match entries by `circuit`. Each entry gives local daylight and night durations, demand, storage and solar gaps, equipment counts, a status and an optional proposal.

To accept an offer, send `construction.power.plan({site, circuit, proposal})` with the plain site ID and the exact string from `proposal.key`. Read `proposal.placements` and `proposal.cost` before acting. The command recomputes the offer. Changed locations, cost or sizing invalidate the old key. The player uses the same command. On acceptance, `construction.power.planned` links the circuit, placements, total cost and new plan IDs. The usual plan and foundation events still identify each physical job. Observation changes use `power_planning`. Track subsequent payments and energy transfers separately.

Observation and recording 87 add `power.battery.transferred` when the grid changes a bank’s charge. Save 148 is unchanged. The record identifies the bank by `entity`, the site by `site` and the local circuit by `circuit`. Each transfer has `direction` (`charge` or `discharge`), a positive `amountKJ`, `beforeKJ` and `afterKJ`. Use the bank’s tile ID for comparisons across rewiring, since circuit membership and identifiers can change.

The [destination power](power-networks.md#destination-power) display reads the site’s `circuits`, `derived.daylight` and `derived.batteryCoverage`. A circuit’s discharge preview is the positive part of `used - output`. Queries, preview refreshes and unchanged charge produce no transfer events. A bank can supply the last complete tick of a load and then show too little power for another. Compare the event with the energy ledger for work done during that tick.

Save 148 and observation 86 add [construction stops](supply-runs.md#construction-stops). Both `supply.start` and `supply.policy.configure` accept optional `buildWait` in whole ticks from 0 through 240. Zero or omission disables the stop. Only positive durations persist on the order and the booked run. A later policy edit cannot change that trip.

During the `building` phase, `colony.derived.supplyRun.constructionStop` reports `deadline`, `remaining`, ready plan IDs in `plans` and paid job IDs in `jobs`. Changes use `supply_construction`. Track `supply.construction.started` and `supply.construction.ended` for the visit. An end reason of `work_clear` can also mean the last plan was paused or removed. Match `construction.plan.started` to `job.completed` by job ID and target to verify actual construction.

Save 147 and observation 85 add [combined workshop and flight water](workshop-supplies.md#supply-workshops-and-flights). The shared `production.order` takes `mode: "waterDispatch"` and an integer extra target `limit` from 0 to 1000 on a home ice processor or water reclaimer. The agent definition is `workshopWater.homeFlightMode`. Older saves reject injected orders of this kind. Existing `water` orders stay local.

For a combined order, `derived.production.workshopWater.flight` gives the dock budget. Its service cost is zero. Changes use `water_dispatch` with the more specific `flight_preparation` and `home_reserve_production` labels for the matching subrecords. With a single output depot, the optional `route` record gives the stable depot ID, outstanding linked requests, available stock, minimum gap, transit, output, promises, shortage and any blocker. Changes use `workshop_water_route`. Overall `missing` takes the largest of the site, dock and route gaps. Inspect it directly even if site availability exceeds site demand.

Save 146 and observation 84 add `maintainReserve` after `prepareNext` in [standing supply orders](standing-supplies.md#replenish-home-reserves). The shared action `supply.policy.configure` accepts a boolean. Only true persists. Omission or false clears the setting. The configuration event includes the updated order. Legacy saves reject injected flags.

The optional `maintenance` record under `derived.production.dispatchDemand` or `derived.production.lifeSupportSupply.flight` gives the enabled order’s `policyId`, shared home `target` and physical `inbound` product. Changes within that record use `home_reserve_production`. The outer `policyId` identifies a flight and can be null while replenishment is active. The outer `reserve` includes the higher applicable export requirement and the outer `target` includes outstanding service and cargo. Both forecasts refer to the same inbound freight already included in `transit`.

Save 145 and observation 83 add optional `prepareNext` to [`supply.policy.configure`](standing-supplies.md#prepare-next-shipment). Only the value `true` persists on the standing order. Omitting the option or sending `false` clears it. Older saves reject injected preparation fields.

For participating home workshops, `derived.production.dispatchDemand.nextTrip` or `derived.production.lifeSupportSupply.flight.nextTrip` describes the current `runId`, `site`, `phase`, fuel held for return (`returnFuel`) and incoming home freight for this product (`inbound`). That amount is included in `transit`. The shuttle remains busy. Changes within `nextTrip` use the `flight_preparation` label. The normal dispatch checks still decide whether a new shipment can be booked.

Observation 82 adds `colony.derived.supplyRun.airBudget` during home loading and preparation for an enabled standing order. Save 144 is unchanged. The [air panel](standing-supplies.md#breathing-mix) uses this same projection. Changes under `airBudget` use the `flight_service` label.

- `remaining` subtracts `aboard` and `committed` from `required`. Committed parcels can be reserved, carried or staged.
- `shortfall` subtracts `reachable` from `remaining`. Reachable stock already excludes outgoing claims. `lifeSupportIncoming` reports those home deliveries separately.
- `afterRefillShortfall` assumes the additional `lifeSupportMissing` is drawn first from that same reachable stock. Both available stock and shortages have a lower bound of zero.

`job.supply.picked_up` adds `role` (`assigned` or `helper`) and `sourceRemaining` in resource units after the pickup. This lets a recording distinguish a loader taking their own supplies from a helper delivering them.

Save 144 and observation 81 add an optional `scope` to [`logistics.assistance`](job-supplies.md#shuttle-loading-teams). Use `{"enabled":true,"scope":"shuttle"}` to restrict help to departure supplies and freight loading or unloading. Omitting the scope selects `all`. The default stays off. Disabling removes both policy fields and leaves carried goods with their owners.

`definitions().jobSupplyScopes` lists the options. Read `colony.derived.jobSupplyScope` alongside `jobSupplyAssistance`. Each job’s `derived.supplies` reports current eligibility and custody. Policy changes include `previousScope` and `scope` on `logistics.job_supplies.changed`. In shuttle mode, `job.supply.approach` records the actor, job, site, source index, movement, number approaching this tick and quantity remaining. Only `job.supply.picked_up` and `job.supply.staged` record the corresponding parcel transfers. These changes use the `job_supplies` system label.

Save 143 and observation 80 add an optional `haulWait` argument to `supply.policy.configure`. Omit it or send zero to disable [waiting for haulers](standing-supplies.md#wait-for-haulers). Otherwise use an integer from 1 through `interval - 1`. The player binding accepts it after `returnPlan`. Old orders acquire no wait state.

An enabled, unbooked order can store `haulPending: true`. Its inclusive deadline is `updatedAt + haulWait`. The regular `nextTick` remains separate. Read `colony.derived.supplyPolicies[].haulDeadline` while pending. This value is derived and absent outside the window. The existing `supply_policies` change label covers the settings, order and derived status.

The events `supply.policy.haul_wait.started` and `supply.policy.haul_wait.ended` include the order, destination, selected crew IDs, deadline and scheduled check. End reasons are `retry`, `expired`, `paused`, `edited` and `removed`. A retry emits the normal `supply.policy.checked` with `haulRetry: true` and the actual result. Only a successful check starts a run.

Save 142 and observation 79 add [ice processor heat storage](power-networks.md#ice-processor-heat-storage). Send `production.heat_storage` with `site`, `x`, `y`, optional `z` and boolean `enabled`. Agents and player controls share this command. Read `definitions().heatStorage` for capacity, charge rate, heat fraction and transfer limit.

The installed machine owns optional `heatStorage: true` and positive `iceStoredHeat` in kJ, up to 160. Switching off removes only the flag. Older saves start empty and disabled. Circuit `heatStores` lists charging allocations by entity and kW. Tile `derived.heatStorage` exposes stored energy, capacity, planned electrical input, net charge and passive release for the next tick, plus the reason for waiting. Breakers and fuses can change that plan before payment.

Deltas use the `heat_storage` system. Events under `production.heat_storage` identify the processor. `configured` reports the switch and retained heat. `charged` records electrical input, storage change and rejected heat with its recipient. `released` records both sides of the heat transfer. `removed` reports heat leaving a dismantled store. A transfer cannot complete the recipe by itself.

Save 141 and observation 78 keep [departure demand](dispatch-production.md#while-a-trip-is-loading) active while an enabled standing trip loads at home. The existing `production.order` modes `dispatch` and `air` expose the same optional `activeService` object under `derived.production.dispatchDemand` and `derived.production.lifeSupportSupply.flight`, respectively. Its fields are `runId`, `site`, `phase`, `required`, `aboard`, `committed` and `remaining`. Phase follows the supply run. Read the departure stage to distinguish boarding from loading during preparation.

For this case `busy` remains true, `policyId` identifies the booking, `service` and `target` equal remaining service need, and `cargo` and `reserve` are zero. `missing` subtracts available and promised coverage. Use `flight_service` for changes within the active breakdown. The forecast is derived. The loader checks prior electrical previews under their original rules before refreshing affected surface demand without spending energy.

Save 140 and observation 77 extend [pressure doors](atmosphere.md#leakage-and-doors). Send `door.mode` with `site`, `x`, `y`, optional `z` and `mode` set to `auto`, `quick`, `open` or `closed`. Bound airlock doors reject manual changes with reason `airlock_controlled`. Earlier saves retain their old modes and timers. Only schema 140 onward accepts `quick`.

The `doors` label covers tile fields `doorMode` and `doorUntil`. At a saved tick an occupied Quick seal door has a deadline two ticks ahead, keeping it open through the next flow calculation. A clear threshold has a zero deadline. A broken door stays physically open. Read `door.mode.changed` for manual mode transitions and `door.threshold.changed` for changes in Quick seal occupancy during movement. The latter includes `occupied` and the physical `open` state.

For all pressure doors, `atmosphere.door.vented` records each actual transfer from a room to space after outgoing flow limits. It includes the door entity, source room, destination, mode, open state, tick, amount, gas mixture, heat and smoke. This transfer is already in the site loss counters. Internal exchange and other vent paths do not generate this event.

Save 139 and observation 76 add [surplus ice heating](power-networks.md#surplus-ice-heating). Send `production.surplus_heat` with `site`, `x`, `y`, optional `z` and boolean `enabled`. Only enabled ice processors store `machine.surplusHeat`. Earlier saves default to off. Tile changes use `surplus_heat`.

Read `derived.surplusHeat` for the setting, maximum and planned kW, estimated heat per tick and any wait reason and message. A circuit’s optional `iceHeaters` lists estimated allocations by entity. The event `production.surplus_heat.configured` reports the setting. Use `production.surplus_heat.applied` for actual energy delivered, the batch heat before and after, waste heat and its recipient.

Save 138 and observation 75 add [automatic standby and night coverage](power-networks.md#automatic-workshop-standby). Use `production.standby` with `site`, `x`, `y`, optional `z` and boolean `enabled`. Only an opted-in staffed workshop stores `machine.productionStandby: true`. Read `derived.productionStandby` for enabled, holding, reason, message and ratedKW. Changes use `production_standby`. Events `production.standby.configured`, `production.standby.entered` and `production.standby.exited` distinguish a setting change from a change in readiness. Exiting standby does not guarantee an allocation.

Site `derived.batteryCoverage` lists each circuit’s ID, current demand in kW, usable kJ, upcoming night ticks, covered ticks, energy gap in kJ and first limit (`charge`, `rate` or null). These read-only estimates use the `power` label. They assume the present load without future generation.

Save 137 and observation 74 add [installed thermal wear](mineral-laws.md#installed-thermal-wear). Read `derived.materials.floor.thermal` or `derived.materials.structure.thermal` after the first sample. Each reading gives `temperature` in °C, `remaining` in percent, `reason` (null, `shock` or `fatigue`) and `failedAt` (the one-based heating or cooling leg, or null). The `material_thermal` label covers layer state and repair selection.

Use `job.order` with `kind: "repair"` and `repairLayer: "floor"` or `"structure"` without a building argument. This also pays to bond an implicit alloy layer. Watch `construction.material.installed` with `retrofit: true` and the events `construction.material.thermal.wear_started`, `construction.material.thermal.failed` and `construction.material.thermal.repaired`.

Save 136 and observation 73 extend [extraction stock targets](extraction-stock.md#keep-a-pure-mineral-in-stock). For `extraction.configure` and `extraction.area`, set `stock.mineral` to a mineral ID only when `mode` is `stock` and the resource is `ore`. Omission preserves total stock. Read the registry in `definitions().extractionStock.minerals` and current coverage in `derived.stockDemand`.

Save 135 and observation 72 add [incoming ore sorting](ore-composition.md#keep-seams-separate). Set `depot.ore_filter` with a mineral ID, `pooled`, `mixed` or null in `filter`. Inspect `storage.oreFilter` and `derived.depotOreFilter`. The `depot_ore_filter` label and events `depot.ore_filter.changed` and `depot.ore_filter.pickup_cancelled` distinguish rule edits and pickup releases.

Save 134 and observation 71 preserve [ore composition](ore-composition.md) by physical slot and report current refinery blends, operator efficiency and remaining labor. Existing actions still request counts. Grade information belongs to physical inventory, transfer records and sale receipts.

Save 133 and observation 70 add [mineral laws](mineral-laws.md). Use `definitions().minerals` and the read-only `analyzeLattice(symbols)`. Existing production, equipment, reclamation and building actions accept the new recipes or material IDs. Inspect `derived.extraction.assay`, `derived.production.minerals`, and crew `derived.tool`. Mineral processing emits `production.minerals.converted` on completion. Extraction and assisted cutting events identify the seam.

Save 132 and observation 69 add [workshop supply orders](workshop-supplies.md). Use `production.order` with mode `water` on an ice processor or water reclaimer and mode `air` on an atmosphere processor. Limit is the whole extra target from 0 to 1000. The corresponding `definitions()` and tile `derived.production` fields are `workshopWater` and `lifeSupportSupply`. The latter includes a flight forecast on the surface. Consumer IDs identify local machine tiles.

Local save 131 and observation 68 add [Supply flights](dispatch-production.md) to `production.order` with `mode: "dispatch"` and zero limit on home atmosphere processors, farms and fuel synthesizers. The tile’s `derived.production.dispatchDemand` exposes resource, policyId, service, cargo, reserve, target, reachable, transit, promised, missing and busy. The forecast grants no reservation. Existing production order and batch events remain in use.

Local save130/observation67 adds `logistics.assistance {enabled:boolean}`, `definitions().jobSupplies`, colony policy and job custody observations, and named pickup/staging events. [Shared paid-job supplies](job-supplies.md) starts off without initializing an absent saved policy. All256 distinct focused, affected and native cases pass.

Local save129 and observation66 permit ordinary paid job sources to use `kind: "output"`. Existing actions retain their arguments; `definitions().constructionOutputs` describes source priority and route eligibility. Named `construction.output.reserved`/`construction.output.released`, inventory transfers and item moves preserve actual ownership. [Rules](construction-output.md).

Local save128 and observation65 add `mode: "stock"` with strict `stock: { resource: "ore" | "ice", target: 1..1000 }` to `extraction.configure` and `extraction.area`. Counts are omitted; other modes reject stock settings. Detached order `stockDemand` and the `extraction_orders` label expose usable coverage and missing quantities. [Stock-target rules](extraction-stock.md).

Local save127 and observation64 permit `mode: "construction"` in `extraction.configure` and `extraction.area`, with count omitted. A detached `site.derived.constructionExtraction` budget uses `construction_extraction`; compact order summaries retain `extraction_orders`. Scheduling records the demand summary while ordinary mining/haul/production/build events preserve physical work. [Rules and scope](construction-extraction.md).

Local save126 and observation63 add `reactor.reserve {site,x,y,z?,enabled,startAt,stopAt}`. Optional tile `reactorReserve` and detached `derived.reactorReserve` use the `reactor_reserve` label. Named configuration/removal/start/stop events distinguish player edits and committed automatic transitions. Previews never advance the latch. [Rules and scope](reactor-reserve.md).

Local save125 and observation62 add optional root `seasonCalendar`, shared `definitions.seasons` and site `derived.season`. `planetary_seasons` labels the annual state; `environment.season.changed` records one actual quarter transition per planet. Existing temperature records expose physical exterior changes. No new command, RNG draw or migration grant is introduced. [Rules and scope](planet-seasons.md).

Local save124 and observation61 add `crew.shift {crew,shift:any|day|night}`. Optional `workShift` and scheduled leisure `shiftRest` retain configuration and downtime ownership. Crew `derived.workShift` and `crew_work_shift` labels expose actual local duty; named configuration, duty, rest and release events preserve short transitions. [Rules and scope](crew-shifts.md).

Local save123 and observation60 add `depot.reserve {site,x,y,z?,resource,minimum}`; zero clears the selected minimum. Optional `storage.withdrawalReserves` and detached `derived.depotReserves` use `depot_withdrawal_reserves`. Events `depot.reserve.changed` and `depot.reserve.pickup_cancelled` distinguish policy edits and released promises. Source budgets retain actual metadata and already-paid/carried custody. [Rules and scope](depot-reserves.md).

Local save122 and observation59 add `production.power_reserve {site,x,y,z?,pauseAt,resumeAt}` and `production.power_reserve.clear {site,x,y,z?}`. Optional machine policies and detached `derived.productionPowerReserve` use the `production_power_reserve` label. Events `production.power_reserve.configured`, `.removed` and `.changed` record physical circuit measurements and before/after policies. Native tick decisions produce no extra replay command. [Rules and limits](production-power-reserve.md).

Local save102 and observation36 add `item.reclaim {item,site,x,y,z?}` and `production.reclaim_cancel {site,x,y,z?}`. Optional machine `reclaimItem` restricts one future reclamation batch to an exact identity; it is demand, not a public-stock reservation. Tile `derived.itemReclamation` exposes item, recipe, pending flag, actual stage, owner, carrier and blocked reason. `item_reclamation` labels changes. Named `production.reclamation.selected/cancelled/committed` events retain the selector transitions; existing `tool.reclaimed` records the actual consumed item and yield. [Rules](item-reclamation.md).

Local save101 and observation35 add `item.relocate {item,site,x,y,z?}` for exact public tool/keepsake relocation through normal hauling. Arrival holds the same item on the actual destination cell. The action returns a job ID for existing priority/cancel controls. Job `derived.relocation` exposes item, target, actual stage, owner, carrier and destination status; `item_relocation` labels its changes. Named `item.relocation.ordered/picked_up/staged/completed/cancelled` events retain item/job IDs and actual owner transitions. [Rules](item-relocation.md).

Local save100 and observation34 add `item.hold` with `{item,enabled}`. Optional item `withdrawalHold:true` follows physical identity; clearing removes it. Detached `derived.pickupHold` distinguishes public-source blocking from existing cargo/work ownership. `item_withdrawal_holds` labels item-policy deltas; `item.hold.changed` and `item.hold.pickup_cancelled` preserve semantic transitions. [Individual holds](item-holds.md).


Local save99 and observation33 add `reclaim_alloy_tool` and `reclaim_composite_tool` to the existing `production.recipe` catalog. `production.order` accepts batch/continuous reclamation and rejects stock targets. `tool.reclaimed` carries `{entity,actor,recipe,item,output}`: the consumed ID, operator, recipe, full original tool metadata and fixed recovered resources. Existing machine/item deltas expose custody and removal; observations do not imply a training reward. [Tool reclamation](tool-reclamation.md).


Local save98 and observation32 add `depot.hold` with `{site,x,y,z?,resource,enabled}`. Optional `storage.withdrawalHolds` and detached `derived.depotHolds` expose actual held stock; `depot_withdrawal_holds` labels deltas. Named hold-change and pickup-release events preserve transitions. Players and agents share the same source rules and owned-supply exceptions. [Supply holds](depot-holds.md).

Local save97 and observation31 add `depot.food_filter` with explicit site/floor and an exact rule or null. Optional `storage.foodFilter` and detached `derived.depotFoodFilter` report actual stored matching/rejected portions; changes use `depot_food_filter`. Named configuration and pickup-release events preserve transitions between ticks. Player and agent paths share the action and selective portion reservations. [Food sorting rules](depot-food-filters.md).

Local save96 and observation30 add `depot.item_filter` with explicit site/floor, tools or keepsakes, and a resource-specific rule or null. Optional `storage.itemFilters` and detached `derived.depotItemFilters` use the `depot_item_filters` label. Matching/rejected counts cover actual stored identities, excluding reserved/carried owners. Named `depot.item_filter.changed` and `depot.item_filter.pickup_cancelled` events distinguish policy changes from released uncollected claims. [Rule shapes and custody](depot-item-filters.md).

Local save95 and observation/recording29 add `area.traffic` with `{area,traffic}` (`normal`, `prefer`, `avoid`). Optional area fields appear in `crew_area` entities; affected tiles expose `derived.crewTraffic` as `{policy,cost,areaIds}` with the `crew_traffic` label. `crew.area.traffic_changed` records configuration changes. Physical route `cost` remains separate from preference `trafficCost`; no preference grants access or changes actual movement speed. [Traffic rules](crew-areas.md#traffic-preferences).

Local save94 and observation/recording28 add `area.create`, `area.rename`, `area.paint`, `area.room`, `area.remove`, `crew.areas` and `crew.shelter`. Full area geometry appears once in stable `area-N` entities of type `crew_area`; colony `crewAreas` contains `{schema,areaIds}`. Crew observations retain optional `areaPolicy` and detached `derived.crewAreas`/`derived.shelter`. The `crew_areas` label covers area/policy diagnostics. Named `crew.area.*` and `crew.shelter.*` events distinguish designation, released work, physical cargo set-down and actual shelter handling; in-transit transitions have no invented tile. [Exact behavior and limits](crew-areas.md).

Local save93 and observation/recording27 add `production.conditions({site,x,y,z,conditions})`. Optional `machine.productionConditions` stores AND resource rules; tile `derived.productionConditions` exposes actual available amounts, each result, combined `met` and physical `committed` status. Changes use `production_conditions`. Typed `.changed`, `.pickup_cancelled` and `.blocked` events identify configuration or actual released work; `production.batch.started.conditions` retains the pre-extraction admission assessment for configured machines. [Exact fields and counting](production-conditions.md).

Local save92 and observation/recording26 add `production.links({site,x,y,z,inputs,outputs})`. Optional `machine.supplyLinks` retains chosen routes; tile `derived.productionLinks` exposes detached availability and hold diagnostics. `production_links` labels raw and derived changes. Typed `production.links.changed` and `production.links.pickup_cancelled` events distinguish configuration and released uncollected claims from actual inventory movement. [Route fields and rules](production-links.md).

Local save91 and observation/recording25 add `supply.policy.configure({site,crewIds,targets,homeReserve,interval,enabled})`, `supply.policy.enable({policy,enabled})` and `supply.policy.remove({policy})`. Optional root `supplyPolicies` records orders; `colony.derived.supplyPolicies` exposes detached stock, incoming cargo, home exportability, manifests and blockers. The definitions expose `supplyPolicies.resourceOrder`. Typed `supply.policy.*` events distinguish assessments from completed physical trips. [Standing orders](standing-supplies.md).

Local save90 and observation/recording24 add `supply.start({site,crewIds,items})` and `supply.cancel({})`. Optional `colony.supplyRun` retains the latest order; `colony.derived.supplyRun` exposes detached stage/blocker diagnostics. Native freight completion and actual crew return establish delivery and completion. Stopping automation preserves physical jobs and travel for manual control. [Supply runs](supply-runs.md).

Local save89 and observation/recording23 extend `trade.order({offer})` with `export-food`, `export-ore` and `export-ice`. Shared definitions expose the same offer IDs as player controls. Trade diagnostics include buy/sell direction, finite payout stock and pending `missingFood`/`foodSpoiled`. Expanded visitors and exchanges use `catalog:2`; their `receipt` contains food lots or exported ice heat where applicable. These are historical outward-transfer observations, not usable colony inventories. `trade.exchanged` records the same detached receipt and existing ownership references; chronicle validation uses the shared catalog. Older catalog1 records retain their original shape. [Trading](trade.md).

Local save88 and observation/recording22 add optional persistent `colony.chronicle` and compact `colony.derived.chronicle`. Supported semantic milestones create detached typed `chronicle-N` entries whether training recording is enabled or disabled. Recorded semantic events include a `chronicle` ID when they create an entry. `crew.death.recorded` marks existing cleanup recognition with actual crew/site/tile and no inferred cause. The bounded ledger keeps durable type totals, first visits and death identities after older details roll off. Read-only UI filters do not dispatch gameplay actions. [World chronicle](world-chronicle.md).

Local save87 and observation/recording21 add `expedition.onward({site})`. Per-site `derived.expedition.onward` reports destination readiness while a remote mission is working or boarding. `colony.derived.expedition.onward` reports a pending plan's readiness or an active flight's `from`, `to`, `phase`, `route` and `remaining`. Events `expedition.onward.planned`, `.departed`, `.arrived` and `.cancelled` retain direct route IDs. Departure includes actual consumed fuel/food/air, freight moved into service stores, suit refill heat, passengers and retained home fuel. Existing resume and recall commands cancel plans or route home. [Travel contract](direct-travel.md).

Local save86 and observation/recording20 add `colony.derived.trade` and optional `colony.trade` history. `trade.contact` schedules a finite visitor. `trade.order({offer})` reserves one physical exchange, with `components` and `cells` as offer IDs. Generic jobs use `kind: trade`, the offer ID in `building` and a stable `tradeVisit` reference. Payment movement retains job/source, worker and destination identities. `faction:tether-exchange` exposes reputation, and an active `trade-visit-N` entity exposes the vessel’s remaining stock and received payment. Events are `trade.contacted`, `trade.arrived`, `trade.exchanged`, `trade.departed` and `trade.diverted`. Completed exchanges have stable `trade-exchange-N` IDs in persistent history.

Local save85 and observation/recording19 expose the sealed dry mix in each physical inventory as `packagedAir[slot]` with `total`, `heat` and `kelvin`. Crew observations expose `derived.suitGas` with `oxygen` in gas units, `heat` and `kelvin`, or null for an empty suit. Each suit point stores 0.1 units of pure oxygen. Gas-temperature changes use the `gas_heat` system. An `inventory.transferred` record includes `airHeat` for the amount actually moved. The `production.air.packaged` event identifies the room, operator, job, quantity, reference and final energy, and `roomExchange` (positive when the room heats the batch). `atmosphere.supplied` identifies the delivered gas and heat from the scrubber’s buffer to its room.

Local save84 and observation/recording18 add `packagedIce[slot]` with the same mass, phase, kelvin and heat fields as packaged water. Actual ice shipments include `iceHeat`. The `resource.extracted` event reports `iceHeat` and `iceKelvin` when a miner recovers ice. Extraction previews use the current tile temperature. A committed processor exposes `iceProcessing` on its production diagnostics. The `production.ice.heated` event identifies the operator, job, paid allocation, heat added, previous heat, new heat and melting target. Ice inventory energy and per-slot diagnostics use the `ice_processing` system label.

Local save83 and observation/recording17 expose packaged water on each physical owner entity. `packagedWater[slot]` contains `total`, `heat`, `liquid`, `ice`, `phase` and `kelvin`. Slots use existing inventory addresses, including `carry`, `machine.input`, `sources.0` and `shuttle.freight`. Empty slots are omitted. Water diagnostics and raw `_waterHeat` changes use the `packaged_water` system label. Ordinary `inventory.transferred` events include `waterHeat` when the shipment contains water.

Save82 and observation/recording16 add [finite paid gas compression](gas-compression.md). Site `gasWork` and `thermal.compression` changes classify as `gas_compression`; existing player/agent controls remain shared. The event and ledger contract is described below. Earlier version notes retain their historical introduction points.

Local save78 and observation/recording12 add finite gas heat. Rooms expose `gasThermal`, total `heat` and derived `heatCapacity`; node state contains `heat`, with derived temperature (null when empty). Gas transfer events include `heat`; mixture exchange includes `forwardHeat` and `backwardHeat`. The site thermal ledger includes `gasInitial`, `gasLoaded` and `gasVented`. Existing controls and costs remain shared by players and agents. [Thermal rules](gas-heat.md).

Local save77 adds `expedition.surveyed {planetId, x, y, crewIds?}`. The shared player/agent command requires a launched satellite, validates the crew and shuttle, checks projected storage, and prepares one persistent sector before normal supplied loading. First arrival consumes a 6-alloy/2-component dock kit. `world.sector.prepared`, existing expedition records and `expedition.kit.deployed` identify the planet, sector, route, actual site and physical owners. Observation/recording11 adds canonical `definition` metadata on site entities and site-aware animal/pasture/body targets. Preparation or inspection is not proof of arrival or successful settlement.

Local save76/region3 adds `satellite.launch {site, x, y, z?}` and generic `job.order` kind `launchSatellite`. Both reserve 6 alloy, 2 components, 1 cell and 2 fuel for 16 engineering work at an actual ground shuttle or settled dock. Delivered completion emits `satellite.launched`; requesting work or inspecting the atlas cannot unlock a survey. `definitions().satellite` exposes the recipe/work and `definitions().worldBiomes` exposes biome definitions. [Procedural map and satellite rules](procedural-maps.md).

Observation/recording10 adds stable `planet:<planetId>` entities with detached `derived.survey` metadata. Satellite registry/planet changes classify as `planetary_survey`; tile `biome` and `temperatureOffset` classify as `environment`, and `basin` as `liquids`. The launch event identifies the planet, physical target, crew, job, finite cost, material owner and saved launch position/tick. Atlas selections stay outside simulation state; the atlas accessor returns no generated sector previews while locked. Prior recording versions are not rewritten.

Local schema75 derives room pressure and oxygen partial pressure from actual gas, volume and room heat. Existing observations expose the updated values; actions, IDs and observation/recording schema9 stay unchanged. Old saves retain every physical quantity while derived readings update. [Room pressure](room-pressure.md) documents finite targets and thermal limits.

Local schema74 adds `power.fuse` (`site,x,y,z?,enabled,direction,rating`) and supplied `job.order` kind `replaceFuse`. Protection observations retain actual-floor IDs and expose immediate blow predictions and last committed flow. Events `power.fuse.changed`, `power.fuse.blown`, `power.fuse.replaced` identify configuration, overload and paid work. Observation/recording schema9 remains unchanged. [Fuse rules](fuses.md).

Local schema73 extends `power.breaker` with optional `rating` (4/8/16/32), plus `overload` and `wet_fault_and_overload` modes. Optional `z` continues to select the actual floor. Definitions expose breaker ratings and the three-tick delay. `derived.electrical` reports planned/signed contact flow, last delivered flow/tick, effective rating and counter state. `power.breaker.overload.changed` records counter transitions; overload `power.breaker.tripped` events identify attempted throughput and effective rating. Only final settled transfers spend energy/fuel or damage wet wiring. Observation/recording9 is unchanged. [Rules and scope](breaker-overloads.md).

Local schema72 adds `population.contact {}` and `population.respond {offer, accept}`. Player and agent commands share validation; stale offers and malformed arguments reject without changing the colony. `colony.derived.population` exposes detached roster, candidate, timing, landing and current food/air/bunk warnings. Definitions include `recruitment` timing constants. Events are `population.offer.opened`, `population.offer.declined`, `population.offer.expired`, `population.arrival.accepted`, `population.arrival.blocked`, `population.arrival.diverted` and `crew.arrived`. Landing events identify the real pad and stable offer/person IDs. Ordinary work, meals and care retain their existing events. Observation/recording9 is unchanged. [Recruitment](recruitment.md).

Local schema71 adds `depot.limit` with `site`, `x`, `y`, optional `z`, `resource`, and `limit` (integer 0–320 or null to clear). Successful changes emit `depot.limit.changed` with the canonical tile entity, site, resource, previous cap and new cap. Depot tile observations expose `derived.depot` totals and `derived.depot.resources` with each resource’s stored, reserved, incoming, used, limit and free quantities. Observation/recording9 remains unchanged. Intake caps do not remove existing supplies or block reservation refunds.


A surface herd warning emits `herd.quiet` when two or more living bristlebacks stop clicking during the 90 seconds before a debris forecast, and `herd.calling` when that marker appears or the herd falls below two. The forecast tile, impact and supplies are unchanged. Observation/recording 9 is unchanged.

Local schema70 orders power-cell installation through `power.discharge_cell`. Optional `x`, `y` and `z` select one surface battery; omitted coordinates choose a reachable bank with 100 kJ free. The action reserves one cell and creates a `chargeCell` hauling job. `power.cell.installed` identifies the actor, job, bank and 100 kJ only after that work finishes. Cancellation returns the cell. Observation/recording9 is unchanged.

Local schema69 adds `fuelSynthesizer` to building definitions and the existing `job.order` construction path. Its generic `production.enable`, `production.order` and `production.priority` controls retain optional `z`. Read the building/recipe definitions and production readiness for required cells, water, skill and environment. Existing `production.batch.started` and `production.batch.completed` events identify `recipe: "fuelSynthesizer"`, actor, job, full tile owner and input/output amounts. Fuel remains in the machine output until physically hauled. Observation/recording9 is unchanged.

Implemented September 16, 2026, following the user's request to clearly mark small simulation interactions for eventual AI training. This is a local environment interface and recorder. No model, training service, network endpoint or external dependency is involved.

## Planet hierarchy and catalog versions

Save schema68 and later admit the original region schema1 catalogs and the new region schema2 catalog. Existing saves retain their four or six physical sites and exact metadata; only newly generated schema2 worlds have three planets/eight sites. `definitions().region.planets` maps stable IDs to name, home site and, for schema2, system-map position, color and label. Every site retains its `planetId`; routes keep canonical `from: "surface"`, destination, round-trip fuel and per-leg time. Discover actual IDs through definitions/actions.

Planet/site map selection is transient UI state. It does not alter saves, RNG, discovery, inventory or simulation commands. Grouped navigation and surveys use the same catalog; map transit is drawn only when both endpoints are visible. All generated landing/derelict grids retain the existing vacuum-settlement `kind: "wreck"` rules. The map hierarchy alone does not imply travel; development save87 adds the separately supplied direct-travel command described above.

The local constructor supports `createGame(seed, {regionSchema: 1})` for explicit reproducibility of the prior six-site new-world catalog; the player new-colony path defaults to schema2. Validation dispatches from stored region schema and rejects schema2 on pre68 saves, mixed catalogs and changed metadata. Observation/recording9 stays unchanged with additive catalog data.

## Engineering equipment

`definitions().toolKinds` describes each tool family and its supported job kinds. `alloy_kit` and `composite_kit` produce physical `engineering_tool` items through the tool workshop. Existing `crew.tools.equip`, `crew.tools.cancel` and `crew.tools.release` actions share one work-tool slot across mining tools and engineering kits. The existing `repair_pick` recipe ID is retained and now repairs either family.

Engineering kits affect build, remove, repair, service and cable/gas-pipe/water-pipe repair or removal jobs. They do not speed mining, production, medical work or suppression. Crew `derived.tool` includes `kind` and detached `appliesTo` job kinds; its multiplier describes supported work. The optional internal work-specific status also reports applicability and an effective multiplier. `tool.crafted` and `tool.repaired` include kind; `tool.used` includes kind and workKind. Stock forecasts match type/material and committed repairs retain the original item properties.

Schema67 admits engineering items and recipe commitments; prior hex saves preserve quantities and identities. Old schemas cannot carry these new item/recipe fields. Observation/recording9 remains unchanged with additive fields.

## Structural materials

`job.order` accepts optional `material: "alloy" | "composite" | "sunwire" | "frostglass"` only for `kind: "build"` and `building: "floor" | "wall" | "door"`. Omission means alloy. Positional player bindings retain `site, x, y, kind, building, z, material`; adding material does not change the floor argument. Repair uses the installed structure's material automatically.

`definitions().materials` exposes shared tool and structure properties; `definitions().structuralMaterials.buildings` lists eligible building IDs. Tile `derived.materials` reports independent `floor` and `structure` layers, including implicit alloy, conductivity and applicable repair/damage properties. Installation/removal events are `construction.material.installed` and `construction.material.removed`, with actual-floor entity, actor, job, layer, material and paid cost or refund. Structural job creation/completion includes material selection; structure damage includes material and raw incoming amount.

Schema66 stores sparse tile `materials` and structural-job `material`, validates paid work/cost and preserves older saves without stock changes. Floors conduct heat only between adjacent stacked compartments in this model. Gaps and openings retain independent paths; utility overlay damage is not reduced by the wall's material. Observation/recording9 remains unchanged with additive fields.

## Seeded region and dynamic destinations

Save schema65 stores canonical `region` metadata and each physical site's `kind`. `definitions()` exposes the current sites, region and settlement IDs. Query `actions()` for state-dependent site enums; do not hardcode the original four IDs. New games add `outcrop-<seed token>` and `derelict-<seed token>` sites. Older saves retain the original catalog without adding physical state.

The colony observation exposes `region`; site observations include definition, initial survey and outpost state. Initial surveys describe extractable starting deposits, not current inventory. Expedition preparation, departure, arrival and return context includes a stable `route` ID. Route fuel covers both legs; route travel is per leg. Physical resources, depletion, buildings and inhabitants stay in mutable site state across saves and visits. Observation/recording9 remains unchanged with additive fields.

## Crew hazard positions

`fire.exposure` adds `target`, the actual-floor tile ID, for both crew and animals. `wreck.debris.exposure.target` now also includes a nonzero floor. Crew fire injury, sealed-room protection and docked-shuttle immunity use the occupant’s full position. Ground tile IDs and damage formulas retain their existing form; save64 and observation/recording9 are unchanged.

## Mining tools

`crew.tools.equip` accepts `crew`, `source` (`stock`, `drop`, or `output`) and physical `item` ID. It reserves the item and creates a native walking request; no inventory moves until arrival. `crew.tools.cancel` releases a pending claim; `crew.tools.release` puts the equipped tool on its owner’s actual floor. A crew member can hold one tool and one keepsake.

`production.recipe` adds `alloy_pick`, `composite_pick` and `repair_pick` at a tool workshop. Repair accepts a worn tool plus one alloy, preserves its ID/maker/material/quality/creation tick and restores condition after paid operator work. Repair uses continuous or batch orders; stock targets are rejected. Committed batches retain their original recipe when selection changes.

Crew `derived.tool` exposes condition, multiplier, broken state and pending pickup. Item records have `kind: "mining_tool"`, material, quality, condition and stable identity. Events include `tool.crafted`, `tool.pickup.planned`, `tool.pickup.cancelled`, `tool.equipped`, `tool.released`, `tool.used`, `tool.broken` and `tool.repaired`. Save schema64 stores these items and claims; observation/recording9 remains unchanged with additive fields.

## Physical item and meal locations

`item.pickup.planned` and `item.owned` identify the actual-floor source; `item.released` identifies the actual-floor destination for manual release and death. `meal.prepared.entity` identifies the workstation’s floor. Item `location` and prepared-meal `locations` use the same canonical tile ID: ground remains `tile:site:x:y`, other floors append `:z`. No saved fields or observation-version changes accompany this address correction. Shared release preserves the pocket when the owner has no local tile; the action envelope reports `code: "simulation_rejected"` with `reason: "missing_owner_tile"`.

## Stair flame propagation

`fire.ignited` adds `cause: "stair_spread"` and `connection: "vertical-N"` when a mature source ignites a fitting through a stair opening. `parent` identifies the source fire and `target` remains the actual-floor tile entity. No action bypasses fuel, oxygen or wetness checks. The existing `vertical.hatch` action controls intact hatch containment, while `job.order` with `kind: "extinguish"` uses normal delivered water and work. New flames burn from the following tick. This adds no saved fields or recording version.

## Extraction on declared floors

`job.order` with `kind: "mine"` accepts optional `z`. Omission targets ground. The tile's optional `derived.extraction` reports `source`, `kind`, `work`, `output` and (for reserves) `remaining`, without changing state. Shared player controls use the same source rules. `no_extractable_material` rejects an empty or covered source; route and labor requirements remain physical.

`deposit.arrived` identifies the tile, orbital-debris source, impact number, resource, incoming amount, retained reserve, loose overflow and lost material. `resource.extracted` identifies the worker, job, output and source kind; `deposit.depleted` names the resource. Ore is a finite unmined reserve until extraction produces haulable inventory. Observation/recording9 remains unchanged; fields are additive. Schema63 admits impact ore and upper mining. Schema62 migration preserves existing physical state.

## Plant work on declared floors

`job.order` now accepts `plant`, `waterPlant` and `gather` with optional `z`; omitted `z` stays ground. Build `planter` through the same command on an existing habitat floor for two alloy and one fertilizer. Planting consumes one matching raw food portion and requires Production work; watering transfers half a water unit into finite bed moisture. Prepared meals cannot propagate crops. Supply reservations, saved generations, job events, harvest output and player diagnostics retain the actual floor. Upper plant IDs use the existing floor suffix, including `job.created.plant`.

Sunberry growth uses the shared overhead sunlight model. Planter absorption transfers available liquid into the existing cultivation ledger; destruction returns retained moisture at the bed's tile. Schema62 admits these new jobs and buildings, with unchanged observation/recording9. Genuine61 state migrates without physical changes.

## Hazard response on declared floors

`job.order` accepts `kind: "extinguish"` with optional `z`; omitted `z` remains ground. Automatic `fire.response` is a site-wide policy that schedules each fire on its actual floor. `maintenance.auto` accepts the equipment's floor and schedules repair/service there. Suppression costs two delivered water; repair/service costs one delivered alloy. Engineering duty and reachable routes/supplies are required. Existing job, fire and damage events use the actual tile ID. Schema61 persists these upper response jobs; observation/recording9 is unchanged.

## Airlocks on declared floors

Airlock controllers can now be built through normal paid jobs on declared upper floors. The six airlock commands accept optional z; their X/Y equipment references use the controller’s floor. Ownership, queue/cycle state, rescue parties, cargo, movement, event IDs and inspection retain that floor. Approaches can use declared stairs. Each assembly remains on one floor, with two controlled doors and a finite isolated gas circuit.

Omitted z preserves the landing-floor commands and entity IDs. Upper controller and ownership IDs use the existing tile-ID floor suffix. Configuration positions, chamber cells, owned nodes and traveler destinations remain explicit x/y/z; one assembly’s hardware and owned pipes must share its controller floor. Undeclared and mixed-floor references reject before state changes. Schema60 accepts upper assemblies; earlier schemas reject future upper-controller state and jobs before migration.

An exposed upper walkway must have low measured pressure before outer release. A stair opening in the chamber or a gas riser attached to its owned circuit invalidates the enclosure, including a disabled riser that could later open. Power risers remain independent. Upper-floor airlocks do not establish ordinary upstairs endurance.

## Solar observations and availability

Solar tile `derived.solar` reports `daylight`, `exposed`, `blockedBy` (a full position or null), `reason`, `output` and `status`. Reasons are `damaged`, `cable_damaged`, `cable_off`, `night`, `blocked` and `generating`, in that precedence. `output` describes generation within the panel’s own circuit. A disabled or broken cable isolates that circuit; its generation is curtailed, without supplying neighboring equipment. Cable status does not erase generated/curtailed energy. Player inspection uses the same exposure rules. Observation/recording schema9 remains unchanged; this is an additive field.

`power.solar.availability.changed` records a status transition with the panel entity, previous/current status, reason, blocking tile entity or null, and `availableOutput`. It describes available generation, not energy produced. Preview, refresh, save migration and validation cannot add generated energy. Save schema59 validates the old power model before recalculating derived availability for older saves.

## One set of gameplay controls

The job.order action now accepts optional z for basic building, repair, service, dismantling and patient treatment/feeding/hygiene. Material reservation, worker selection, physical delivery, completion, cancellation and occupied boundaries use full positions. Crew walking follows usable declared stairs; it cannot invent a connection. Other unsupported upper work families reject explicitly. This makes 28 actions with optional deck targeting. A paid job.order build with building stairwell now creates the next empty deck and landing only when construction completes; other targeted actions require an existing declared cell. Schema55 persists declared floors and links.

Eleven colony controls also accept optional z: depot filters/priorities, production recipe/order/priority/enable, maintenance policy, room purpose, bunk ownership, pasture gates and pressure doors. Job release, priority changes, haul claims and occupancy checks use the full position. Staffed production now schedules and routes workers on the selected floor, consuming delivered inputs. Meal pickup, bunk recovery, downtime and finite suit refills also use actual-floor positions. Medical cot selection, treatment, bedside feeding/hygiene and rescue also execute within a declared floor. Hauling and rescue records retain actual deck IDs. Vertical hauling uses declared stairs; upper airlock execution is now supported as described above. Together with the sixteen equipment commands, 27 actions expose deck targeting. Other upper work families and airlock/crew actions retain explicit boundaries.

Sixteen equipment controls accept optional z: gas valves/pumps/vents/extractors, water valves/pumps/intakes/outlets/tanks, reactor controls/reset, radiators, climate, cable switching, power priority and breaker controls/reset. Omission targets deck zero; undeclared decks reject without mutation. Existing positional player bindings retain their argument order. These controls do not create floors; paid stairs extend canonical saves beyond the landing deck. Other action families continue rejecting z until their domain callers are converted.

`src/controls.js` registers the named action catalog. The browser's gameplay controls and `window.spacefortress.act(id, args)` use the same dispatcher, argument validation and underlying simulation rules. An agent cannot gain free resources or teleport workers through this interface. Autonomous simulation jobs still use internal functions; their outcomes appear in tick records and semantic events.

The vertical.hatch action sets auto/open/closed on an existing declared stairwell by site and connection ID. Closing requires both landings to be clear. Damaged stairs block walking while their broken hatch remains an environmental opening. Typed vertical.hatch.changed and vertical.traversed records retain connection IDs and actual endpoints, including a carried patient. Paid stair construction is available through job.order with building stairwell. It costs6 alloy and1 component with12 work, includes the upper landing, and supports up to8 decks. Cancellation before completion creates no deck; schema55 saves retain completed links. Floor extension above deck zero requires support immediately below. Schema56 adds connection-owned repair/remove jobs through job.order at either landing. Repair costs1 alloy/8 work; removal costs1 alloy/12 work, runs from below, seals the opening and returns3 alloy while retaining the floors. Both endpoints are reserved. Completion rechecks clear landings and routes for upstairs crew. Events vertical.damaged, vertical.blocked, vertical.repaired and vertical.removed identify the shared connection; jobs expose their connection ID. The browser floor chip and Page Up / Page Down select installed floors. UI-only view state is absent from saves and observations; tile commands carry explicit z through the shared dispatcher. Changing floors clears selection and invalidates held clicks. Selecting a stair landing exposes vertical.hatch controls.

Action families include physical job orders/cancellation/priorities, labor and routines, bunk ownership, animal post assignment/care policies, keepsake collection/release, room purposes, climate, production, depot filters/priorities, power/cables/cells, doors, maintenance, expedition preparation/recall/cargo, and signal choices. `simulation.step` advances 1–300 deterministic ticks. All browser agent actions pause realtime advancement first; further agent steps explicitly advance time. UI camera/menu navigation, playback speed and save-file operations are not gameplay decisions in this catalog.

```js
const game = window.spacefortress;
game.actions();      // Stable action IDs, descriptions, argument schemas
game.definitions();  // Building costs, recipes, resources and shuttle fits
game.observe();      // Detached structured observation; no mutable state reference

game.recording.start();
game.act('housing.assign', {
  site: 'surface', x: 12, y: 7, crew: 'crew-0'
});
game.act('simulation.step', { ticks: 20 });
game.recording.stop();
const ndjson = game.recording.export();
```

Action parameter objects reject unknown fields, invalid types, missing arguments, unsupported values, unknown crew/jobs and out-of-bounds coordinates. Conditional job targets distinguish buildings, shuttle fits and patient IDs. Success uses `code: "applied"`; rejections use `unknown_action`, `invalid_arguments` or `simulation_rejected`, with a human-readable message. When an underlying simulation rule supplies a stable rejection code, the dispatcher additionally returns it as `reason` while retaining `code: "simulation_rejected"`. Successful job orders return a job ID. Success means the designation/control change was accepted, not that construction, recovery or travel has finished.

For Node-based local experiments, import `createGame` from `src/simulation.js`, `executeAction` from `src/controls.js` and recording helpers from `src/telemetry.js`. Use this dispatcher for external decisions; direct state edits are marked `external` and do not contain a player/agent intent.

## Animals on connected floors

`husbandry.assign`, `husbandry.transport` and `husbandry.butcher` accept optional `z` (0–7, default0). The destination must exist on the surface colony; assignment preserves ordinary animal access, while escort uses a handler's path and keeps both actors together. No command moves an animal instantly.

`husbandry.treat`, `husbandry.dispatch` and `husbandry.discard` derive the actual post or carcass floor. Care and collection jobs reserve and deliver their original finite supplies there. Animal movement, post, transport, treatment, product and carcass events identify the actual floor. Save schema58 validates these positions; older schemas still reject future upper-animal state before migration.

## Utility connections between floors

Use `job.order` with `kind: "build"`, `building: "powerRiser" | "gasRiser" | "waterRiser"` and the lower endpoint's `site`, `x`, `y`, `z`. Both adjacent habitat floors and matching cable/pipe endpoints must already exist. Construction costs two alloy/eight work and claims both endpoints; blocked completion retains its material.

`utility.configure` accepts `{site, connection, enabled}`. Connection IDs are `utility-N`; the same command serves player and agent controls. Either endpoint can order `repair` (one alloy/six work) or `remove` (five work/refund one alloy) with the matching riser building. Maintenance jobs expose `utilityConnection`.

Typed records include `utility.constructed`, `utility.repaired`, `utility.removed`, `utility.damaged` and `utility.isolation.changed`; gas/water transfer records include the connection ID. Save schema57 stores `site.utilityLinks` and `tile.risers`. Risers contain no stored gas, water or energy. Existing endpoint valves, cable controls and damage rules still apply; stair hatches are independent.

## Freight, residence and return actions

**v0.1.2 development preview — save schema 38.** These shared bindings, detached readings and recorded transitions have bounded acceptance, including genuine freight and resident controls. The complete fresh-colony endurance/resupply/care/pickup journey remains unfinished. Check the current catalog for precise fields; accepting an action does not mean its shipment or journey has finished.

| Action | Arguments | Effect |
| --- | --- | --- |
| `expedition.launch` | `{site, crewIds?}` | Explicit one or two IDs; one is allowed only for an already established wreck under schema 38. Omission still selects two. |
| `expedition.surveyed` | `{planetId, x, y, crewIds?}` | Plan a supplied first landing or return visit to a surveyed sector. First landing consumes a delivered dock kit; omitted crewIds selects two eligible crew. |
| `freight.load` | `{items}` | Creates physical surface loading work while the shuttle is present and idle. |
| `freight.unload` | `{site, items?}` | Creates physical unloading work at the usable present berth. Omitting `items` requests all current freight. |
| `job.cancel` | `{job}` | Cancels a freight job through normal physical restitution/carry rules. |
| `expedition.return_crew` | `{crewIds}` | Selects one or two distinct known living people physically at the destination, subject to visitor/residence and shipment constraints. |
| `outpost.residents` | `{site: 'wreck', crewIds}` | Supplies the complete ordered resident roster, with zero to seven distinct known IDs. Additions require a measured operational habitat and at least one living return passenger. |

A freight `items` object must be nonempty and contain only known resource names with finite positive amounts; keepsake counts are integers. Unknown fields, metadata, nonfinite values and malformed rosters reject before mutation. Resource identity/age comes from the reserved physical inventory. UI manifest drafts and return checkboxes do not act until submitted.

Living remote residents cannot be removed by editing the resident list, even after a return seat is selected. Pickup clears their residence at actual departure. Explicit cleanup of surface or deceased entries remains possible. The arrival list, return list, persistent residence and physical site remain distinct. Initial exploration, comet and solar flights still require two. A one-person outbound request is valid only for an already established wreck; it preserves normal paid fuel, service loading and physical boarding. No voluntary empty return, automatic replacement or free supply action is introduced.

`definitions().outposts` publishes supported `sites` and `commissioningReserves`. The reserve numbers are current admission guards, not endurance estimates. See the [outpost guide](staffed-orbital-outpost-design.md) and [expedition logistics](expedition-logistics.md) for physical prerequisites, accepted bounded controls and the unfinished sustained fresh-colony journey.

## Entity identities and observations

Observation/recording schema version **11** retains the `{schemaVersion, grid, tick, entities}` shape, adds canonical site definitions, and scopes animal/pasture/body readings to actual sites. Planet entities and survey state remain available. Crew shipment and need targets, personal pickup claims, medical beds and home bunks are `{x,y,z}` objects (nullable fields retain null); job sources include `z`. Home bunks always belong to surface, independently of the owner’s current site. Animal posts also use explicit positions. Carcass tile owners include z; crew/job owner variants remain ID-only, and their derived carcass position includes z. Airlock configuration, route endpoints, door positions and nullable party/queue/traveler destinations use `{x,y,z}`; owned nodes include `z`, and chamber cell keys are `"x,y,z"`. The configure action still accepts ground coordinate pairs. Rooms now include `z`; each local `"x,y"` cell belongs to that room deck. Ground room IDs stay unchanged; a nonzero room deck adds a suffix. Full multi-deck command and entity identity support remains pending. This shape change requires consumers to honor the header version. Existing schema1–10 exports remain unchanged; do not mix records across versions. Pasture entities include `z` and `{x,y,z}` cells. Ground pasture/plant IDs retain their format; nonzero decks append `:<z>`. Animal birth/grazing and pest feeding/capture events retain the physical deck. Room-purpose markers include `z`, and outpost readiness dock coordinates include `z`. Room purposes, occupants, comfort and readiness use each room’s actual deck. Debris forecast targets are nullable `{x,y,z}` positions; site damage incidents include `z`. Ground tile/event IDs remain unchanged. Tile observations, electrical branch diagnostics, gas/water transfers and fire/reactor/damage/breaker/wet-short events can distinguish a nonzero deck with `tile:<site>:<x>:<y>:<z>`. Other event producers and command targeting still require conversion before additional decks are playable. IDs are stable within a colony/recording and scoped to that episode:

| Entity | ID | Contents |
| --- | --- | --- |
| Colony | `colony` | Tick, seed/RNG state, available resources, expedition/departure/shuttle state, saved satellites, objectives, hazards and narrative log |
| Planet | `planet:<planetId>` | Canonical planet definition and detached `derived.survey` unlock/launch metadata; added in observation10 |
| Site | `site:surface` | Site metadata, circuits, energy/atmosphere/heat ledgers, designations, incidents |
| Tile | `tile:surface:12:7` | Terrain, structure/condition, inventories, machines/orders, cable/power, storage and maintenance |
| Compartment | `room:surface:7,7` | Floor cells, gases, heat and derived room purpose/readiness, comfort, temperature and breathability |
| Crew | Existing ID, such as `crew-0` | Position, needs, work/recovery intention, skills, labors, memories, relationships, medical/sanitation state, housing/preference, and derived current/home comfort and personal work readiness |
| Job | Existing ID, such as `job-1` | Kind, target, worker, priority, progress, blocked reason, reserved and delivered materials |
| Meal batch | `meal-job-1` | Cook, quality, creation tick, remaining food and all inventory/portion locations; may be split between owners |
| Item | `item-1` | Maker, style, quality, creation tick and physical owner/slot; see [possessions](possessions.md) |
| Creature | Existing creature ID | Species, position, health, feeding, husbandry and derived pasture/post reachability and breeding/transport status |
| Fire | `fire-1` | Target tile, intensity, age, response retry and obstruction; suppression jobs reference this ID |
| Brood | `brood-1` | Carrier, mate, start tick and development progress; disappears on birth/loss |
| Pasture | `pasture:surface:4:15` | Enclosed bristleback-accessible cells and lichen; derived physical region |

Room IDs use the lowest floor cell in row-major order, not a volatile room-array index. A split or merge may add/remove IDs or change cells under a retained anchor; room identity is not a claim that topology stayed unchanged. Pasture IDs likewise use the lowest accessible cell and can change during splits/merges. Tile IDs survive structure replacement. New persistent fields automatically enter observations and deltas; new derived information needs an explicit observation addition.

Coordinates are local tile integers. A simulation tick is the game's abstract one-second step; wall-clock playback speed is separate. Needs/condition generally use 0–100; skill XP, resource units, recipe work, energy in kJ, power in kW, and room temperature in °C retain their simulation definitions. Gas and thermal mass are game abstractions. Human text (`activity`, `status`, `blockedReason`, memory text) supplements structured IDs, values and paths.

The colony grid is `hex-odd-q-v1`: flat-top hexes with integer column X and row Y. The six directions are `n`, `ne`, `se`, `s`, `sw`, `nw`; use the shared [geometry helpers](../src/geometry.js) for neighbors, steps and tile distance.

The current interface exposes the full prototype state, including remote sites and RNG. It is not a fog-of-war observation boundary. Before training a player-equivalent agent in a future game with hidden information, introduce a versioned visibility filter. Derived room comfort alone is not a reward function.

Visible crew buttons and the selected inspector have `data-entity` labels. Gameplay inspector buttons/forms have `data-simulation-action` labels matching catalog IDs. Agents do not need screen coordinates to use the structured interface.

### Crew breathing and suit transfers

Crew breathing is allocated once per site before crew actions or movement. Occupants share safe room oxygen for their bodily demand before optional suit charging; real suit stores cover shortages. Oxygen, pressure, smoke and exhaled-gas limits remain enforced. An empty suit alone does not cause injury when the current breath was fully supplied.

When suit oxygen is used, a suit receives oxygen, or demand goes unmet, recording emits `crew.air.allocated` with stable `entity`/`actor` crew IDs, a site ID, and these game-scale oxygen amounts:

| Field | Meaning |
| --- | --- |
| `roomOxygen` | Oxygen consumed from the compartment for breathing |
| `suitOxygen` | Oxygen consumed from the crew member's suit for breathing |
| `refillOxygen` | Oxygen transferred from the compartment into the suit |
| `unmetOxygen` | Remaining bodily demand after available room and suit supply |

These are measured allocations, not rewards. Normal room-only breathing remains visible through existing room and atmosphere counters. Allocation records are transient and do not add saved resources or alter simulation results when recording is enabled.

### Depot suit refill event

Each positive transfer emits `crew.suit.refilled`. `entity` and `actor` identify the crew member; `site` identifies the site; `target` is the supplying tile ID; `slot` is `stock` or `imports`. `air` is the physical breathing mix consumed, `oxygen` is the gas amount added to the suit, and `ventedInert` is the unused inert gas. `from` and `to` are suit percentages. Zero transfers emit no refill event.

These transfers appear separately from `crew.air.allocated.refillOxygen`, which measures room-to-suit charging. Existing `simulation.step` performs the same automatic recovery for players and local controllers. Observations and recording expose the physical result without adding a saved supply or a new control.

### Outpost and transport readings

The colony's derived shuttle location and expedition return IDs complement each crew member's `derived.residence` and `derived.expedition.selectedForReturn`. A site's `derived.shuttle` distinguishes an intact terminal from a craft that is physically there. `site.derived.expedition.crewLimits` exposes `{min, max, defaultCount}` for outbound selection; `colony.derived.expedition.crewLimits` is null when there is no active destination.

- `site.derived.freight`: `site`, `location`, `present`, `usable`, `capacity`, detached `onboard`/`salvage` inventories, `claimed`, `reserved`, `free`, active `job` ID and `blocked`. Reserved freight represents actual job source/material/carry owners; a job's requested cost is not another inventory.
- `site.derived.outpost`: founding history and registered residents for the supported wreck, otherwise null.
- `site.derived.habitat`: the pure readiness result for the registered roster, otherwise null. Fields include `site`, `crewIds`, `ready`, stable `blockers`, dock condition, measured `rooms`, bunk assignments, local available/required provisions with owner sources, current power circuits and individual crew/care conditions. An empty roster reports that a proposed selection is required.

The UI can call the same pure readiness helper for a complete proposed roster before stationing it. It checks actual paths, room gas/temperature, current utility allocation and unpromised local supplies. Neither observation nor a readiness call reserves stock, claims a bunk, emits an event or advances time. Onboard freight and surface stock cannot count as local resident provisions. Returned item/meal locations retain their physical `shuttle.freight`, dock `imports`, job, carry and storage slots.

### Crew work readiness

Each crew entity exposes `derived.work = {available, blockers, minimumSuitOxygen}`. This comes from the same pure `workReadiness` function used by runtime assignment. `blockers` contains every matching stable code in the order below; an empty list means personal work eligibility passes. `minimumSuitOxygen` is the existing temperament-dependent limit (35 for cautious crew, 25 otherwise).

| Code | Current personal constraint |
| --- | --- |
| `dead` | Health is not positive. |
| `thermal_stress` | Absolute thermal stress has reached the work limit of 45. |
| `immobile` | Mobility prevents independent movement. |
| `rescuing` | The crew member is committed to a rescue. |
| `assigned_medical_cot` | A medical cot is assigned. |
| `off_duty` | The off-duty routine is selected. |
| `in_transit` | The crew member is aboard a travelling shuttle. |
| `busy_intent` | An existing intention occupies the crew member. |
| `carrying` | A carried inventory is already assigned. |
| `assigned_job` | A work assignment already exists. |
| `low_suit_oxygen` | Suit oxygen is below the personal work limit. |
| `hungry` | Hunger is below 35. |
| `fatigued` | Energy is below 25. |

Readiness describes the current tick. A particular job also needs the enabled labor, site/path, supplies and skill requirements. An ongoing intention is available in the crew's existing `intent` field, so a controller can distinguish seeking air, rest and hauling. These readings do not change assignment rules, resources, RNG, saves or recording behavior.

### Workstation crew readiness

Tile `derived.production` retains `eligibleCrewIds` for local living crew with enabled Production and the required recipe skill. It now also exposes:

| Field | Meaning |
| --- | --- |
| `crewReadiness` | Detached `{id, available, blockers, minimumSuitOxygen}` readings from the same personal work rules listed above, for each qualified crew member. |
| `availableCrewIds` | Qualified crew whose current personal work reading is available. It does not predict routes, boarding, airlock traversal or endurance. |

Existing machine, recipe, material and busy reasons retain precedence. If those pass but nobody is personally ready, `blockedCode` is `operators_unavailable`. A mutually assigned operator at this exact workstation can continue when `assigned_job` is the only personal blocker; they still do not appear available for a new assignment. No other personal constraint is ignored. These diagnostics change no assignment rules, costs, save fields or observation schema.

## Local recording and export

Open **… → Start recording**. Stop and export from the same menu. Export produces newline-delimited JSON (`.ndjson`) with:

1. A `header`: recording schema version, game save version, seed, complete initial game state, and normalized initial observation.
2. Ordered records with monotonic sequence numbers and simulation ticks.
3. A `footer`: recording status, limit/stop reason, last sequence and last complete observation tick.

Record kinds:

- `action.requested`: stable action ID, JSON arguments and source (`player`, `agent` or `test`).
- `action.result`: success/rejection code and state changes caused during dispatch.
- `simulation.tick`: exact net field changes across an autonomous simulation tick, including small numeric changes.
- `event`: explicitly named brief occurrences, currently `crew.memory.created`, `job.created`, `job.cancelled`, `job.completed`, `production.batch.started`, `production.batch.completed`, `resource.extracted`, `deposit.depleted`, the `item.*` transitions documented in [possessions](possessions.md), and `meal.prepared`, `meal.opened`, `meal.portion.eaten`, `meal.finished` documented in [prepared meals](prepared-meals.md), and the animal/pest transitions documented in [husbandry](husbandry.md) and boundary/route/movement events in [pastures](pastures.md) plus policy, brood, birth and maturity events in [herd reproduction](breeding.md) and collection/escort/interruption/delivery events in [animal transport](animal-transport.md), plus fire, exposure, suppression and structure damage in [fire and smoke](fire-and-smoke.md). Payloads identify actor, job, target tile, memory kind/mood or produced resources as applicable.
- `external`: state changes outside the dispatcher/tick boundary. These are explicitly not attributed to an agent decision.

The new transport/care event families describe committed transitions:

| Event | Recorded transition |
| --- | --- |
| `inventory.transferred` | Ordinary hauling pickup, full/partial delivery or setdown. `actor`/`entity` identify the carrier; `from` and `to` identify exact `{entity, slot}` owners; `resources` contains positive quantities actually moved. `waterHeat` gives total carried water energy when water moves. Slots include `stock`, `drop`, `imports`, `machine.input`, `machine.output` and `sanitary.output`. Failed or planned transfers emit nothing. |
| `expedition.preparation.supplies_changed` | Paid service-air target refresh: assigned crew/destination, resource `air`, numeric `previous`/`next`, reason `suit_refill_margin`. This changes the requested target, not inventory. |
| `crew.recovery.cargo_set_down` | Blocked recovery physically moves a parcel from carry to its actual tile or an exclusive job source; includes crew entity, site, tile, recovery `kind`, cargo, exact `from`/`to`, and reason `recovery_blocked`. |
| `freight.ordered` | Terminal job, resource request and `transfers: [{cargo, from, to}]` with exact `sources.INDEX` ownership slots. |
| `freight.picked_up` | Reserved source → carrier, with reason `source_collected`. |
| `freight.delivered` | Carrier → job materials, with reason `materials_staged`. |
| `freight.loaded` / `freight.unloaded` | Finished job-material transfer, actor, cargo and exact `{entity, slot}` source/destination, with destination before/after. |
| `freight.cancelled` | Canceled job, automatic/manual reason and its still-reserved, staged and carried contents. Normal cancellation performs the physical restitution. |
| `expedition.return_manifest.changed` | Previous/next return IDs and reason, including explicit stationing. |
| `outpost.residents.changed` | Previous/next resident roster and founding-history state. |
| `outpost.residence.removed` | A resident actually begins the return trip. |
| `wreck.debris.exposure` | Actual wreck debris injury to a physically present crew member. |
| `outpost.habitat.changed` | A committed tick changes measured readiness, distinct blocker codes or registered roster; previous/next summaries use reason `measured_conditions_changed`. |
| `care.rescue.assigned` / `picked_up` / `delivered` / `interrupted` | Physical patient/helper/site/tile, with destination on assignment and completion/interruption reason. These names all use the `care.rescue.` prefix. |

`inventory.transferred` currently covers ordinary hauling. Construction, freight and recovery retain their specialized events. Individual items also emit `item.moved` for the same transfer: use it for identity, and do not count the quantity twice. Observation and recording schema versions remain unchanged.

Recovery handoff kinds are `air`, `temperature`, `meal` and `rest`. Job-bound parcels use `sources.INDEX` as their destination slot; ordinary parcels use the actual tile’s `drop`. Individual items also receive `item.moved`. The marker does not imply that the original carrier recovered or that another hauler is available.

Every record carries its simulation tick and normal command correlation. General construction/hauling, item movement, meals and expedition departure/arrival events continue to describe their own boundaries. `outpost.habitat.changed` is emitted by explicit simulation hooks, never by a pure `observe()` call; gradual readings remain visible in deltas without claiming a survival prediction. Source contract checks, synthetic action tests and genuine resident controls do not establish the complete sustained fresh-colony journey.

Each state change carries `entity`, `system`, `path`, `op` and applicable `previous`/`value`. Paths are arrays of property names, never executable expressions or slash-delimited pointers. Operations are `add`, `remove` and `replace`; an empty path creates/deletes/replaces an entity. Arrays such as memories and food lots are replaced as complete values. Typed systems include memory, housing, possessions, needs, medicine, sanitation, movement, inventory, logistics, production, power, temperature, atmosphere, room topology/purpose, relationships, hazards and others. Unclassified new fields remain visible under `state` or their entity-family fallback.

`command` links events, tick records and results to the active action-request sequence, or is null for autonomous work. Longer-term consequences can be joined using job, actor and target IDs. This records observed transitions, not an asserted causal explanation. Tick deltas capture net state; semantic markers preserve selected intermediate events. Newly added transient mechanics must emit explicit events if net deltas would hide them.

Recordings are off by default. They reside in memory, separately from saves and simulation RNG. Reloading/importing/starting a new colony does not preserve the current recorder; export first. **New recording** replaces the prior session recording. Default limits are 2,000 records or 16 MB of serialized record/header content. The recorder stops with an explicit `record_limit` or `byte_limit`; it does not evict the initial state or silently discard an older prefix. A limit may interrupt an action or tick: the footer's `throughTick` identifies the last complete captured observation, while later semantic/request records may describe an incomplete boundary. Object overhead/export strings can temporarily use more memory than the serialized byte limit.

## Replay and verification

A complete delta prefix reconstructs the normalized observation exactly. Apply add/remove/replace paths in sequence; only records with `fromTick` advance the reconstructed observation tick. Semantic events and action requests do not themselves apply mutations. Use the footer boundary when a recording hits its limit.

The initial save plus accepted requested commands can replay deterministic command-driven sessions with the same engine revision. Explicit `simulation.step` already advances its correlated tick records; do not advance those a second time. For realtime sessions, autonomous tick records without a command represent separate steps. External direct edits cannot be reproduced from commands alone. Save/schema versions do not uniquely identify source revisions, so archive the engine source alongside datasets intended for long-term replay.

Verification includes detached observations/catalogs, shared player/agent behavior, rejected commands, stable IDs/paths, tiny need and memory changes, explicit production events, exact observation reconstruction, deterministic replay, no RNG/save differences, bounded prefixes, state replacement and exports. The original interface increment passed 15 interface/recording cases within its historical 490-test suite. See [verification status](verification-status.md) for current integrated evidence.

Isolated Firefox verified entity/action labels, recording controls above an open inspector, player and agent actions, explicit stepping/pausing, rejection, local NDJSON export, save/reload and no scoped application errors. The recording menu screenshot was visually inspected. Its stacking order was corrected after QA found the open inspector intercepting menu clicks. Temporary QA processes were stopped.

Dataset rewards, episode success criteria, observation/action batching for training, model training, partial observability, other transient event families and large-scale recording performance remain future work. Crafted possessions use individual item entities, shared ownership controls and named lifecycle events. [Water supply](water-supply.md) adds finite reserve fields, site supply summaries, extraction/depletion events and production start markers.


### Manual suit oxygen release

`crew.suit.release {crew, points}` uses the same dispatcher for players and agents. `points` is an integer from 1 to 100 percentage points of full suit reserve, with 0.1 oxygen units per point. It transfers that crew member's oxygen into their current sealed compartment, requiring a living mobile local actor, sufficient reserve and nominal gas capacity. No movement, job cancellation or target-room argument is provided.

Each crew entity exposes detached `derived.suitRelease = {available, maxPoints, blockedCode, message, oxygenPerPoint, destination}`. Destination is null before a valid sealed room, otherwise `{site, tile, room}` using existing stable entity IDs. `maxPoints` uses the same prospective actual-gas-addition comparison as execution. It is a capacity/reserve limit, not a safe-composition or endurance forecast.

Status codes are `unknown_crew`, `dead`, `immobile`, `in_transit`, `no_site`, `no_sealed_room`, `insufficient_suit_oxygen` and `room_full`; an available status has null reason/message. The direct operation also rejects `invalid_points`; public schema failures retain the dispatcher's existing argument codes. Requested suit shortage precedes room capacity when both fail.

Success emits `crew.suit.released` with actor/entity crew ID, site ID, current tile `target`, canonical room ID, `points`, oxygen units, `suitBefore`/`suitAfter`, `from:{entity:crewID,slot:'oxygen'}` and `to:{entity:roomID,slot:'gas.oxygen'}`. Source suit values are percentage points; destination oxygen is gas units. Rejections emit no successful-release event, while control attempts retain normal recording. Room ingress updates `atmosphere.injected.oxygen`; no new save fields or observation version are introduced.

## Water vapor observations

Observation/recording15 preserves canonical room/node `gas.vapor`, gas-node `condensate` mass/heat and site phase counters. Room `derived.vapor` contains amount, nominal-atmosphere partial/saturation pressures and relative humidity (null if unavailable). Gas-node diagnostics include condensate mass, derived liquid/ice phases and temperature through the shared gas-status readout. Reactor/radiator tiles keep those diagnostics in their existing nested `gasNetwork` group. Named `water.evaporated` and `water.condensed` events record stable `from`/`to`, `fromSlot`/`toSlot`, amount, temperature, energy, signed `gasHeatChange` for internal contacts and `latentEnergy`. Vacuum exports identify the site's space boundary. These observations do not change controls, saves or RNG. [Model and boundaries](water-vapor.md).

## Gas compression observations

Observation/recording16 retains each site's cumulative `gasWork = {allocated, work, motorRoom, motorSpace}` and `thermal.compression`. Changes to either use the `gas_compression` label. The allocation is already paid electrical energy; work plus both motor-heat destinations equals that allocation. `thermal.compression` equals useful work and room motor heat is already included in `thermal.equipment`.

`gas.compression.applied` records each settled drive's actual-floor `entity`, `from`, `to`, moved `amount`, species `gas`, `smoke`, `allocated`, `work`, `motorHeat`, `heatRecipient`, `limitedByWork`, `limitedByTarget` and `blocked`. Amount includes gas and smoke. A blocked funded drive can emit a zero-transfer event with motor heat; a missing source or destination is null. The heat recipient is a stable room ID or `space:<siteId>`. Device gas diagnostics expose `maxCompressionWork`, the nominal per-update ceiling; it is not a saved allowance or a delivered-flow forecast. Allowances are transient, claimable once after an actual paid power update, and absent after clone/reload or diagnostic previews. Recording and inspection do not change physics, payment or RNG. [Model, saves and current verification limits](gas-compression.md).
