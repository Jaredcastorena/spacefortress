# SPACEFORTRESS file map

[Automatic heating](water-supply.md#automatic-heating) connects [operator scheduling](../src/production.js), [electrical allocation](../src/power.js), [save ownership](../src/production-power-reserve-persistence.js) and the [inspector](../src/industry-panels.js). See [physical tests](../tests/auto-heat.test.js), [save tests](../tests/auto-heat-save.test.js) and [panel tests](../tests/auto-heat-panels.test.js).

[Relay K-07](relay-supply.md) links the [tick-zero orders and save generator](../tools/relay-supply.mjs), [opening and file safety tests](../tests/relay-supply.test.js) and [two-night flight log](verification-status.md#relay-k-07-through-two-nights).

[Flight cost protection](standing-supplies.md#protect-home-reserves-from-flight-costs) connects the [order](../src/supply-policies.js), [booking calculation](../src/supply-stock.js), [workshop forecast](../src/dispatch-demand.js), [inspector](../src/supply-policy-panels.js) and [save checks](../src/supply-policy-persistence.js). See [booking tests](../tests/service-reserve.test.js), [save tests](../tests/service-reserve-save.test.js) and [panel tests](../tests/service-reserve-panel.test.js).

[Stock source priority](extraction-stock.md#prioritize-one-seam) shares one [source selection and scheduling rule](../src/extraction-orders.js) between the [inspector](../src/extraction-order-panels.js) and [observations](../src/telemetry.js). See [scheduling tests](../tests/source-priority.test.js), [integration](../tests/source-priority-integration.test.js) and [panel checks](../tests/source-priority-panel.test.js).

[Metered air](atmosphere.md#meter-breathing-mix) connects [scrubber flow](../src/atmosphere.js), [player and agent controls](../src/controls.js), [inspector](../src/industry-panels.js), [save validation](../src/production-power-reserve-persistence.js) and [observations](../src/telemetry.js). See the [flow tests](../tests/metered-air.test.js), [save tests](../tests/metered-air-save.test.js) and [panel checks](../tests/metered-air-panel.test.js).

[Daylight-only work](power-networks.md#daylight-only-work) uses [local clocks](../src/daylight.js), [power allocation](../src/power.js), [paid work](../src/power-work.js), [production](../src/production.js) and [save validation](../src/production-power-reserve-persistence.js). See [behavior](../tests/daylight-work.test.js), [panels](../tests/daylight-work-panel.test.js) and [save checks](../tests/daylight-work-save.test.js).

[Depot refills](workshop-supplies.md#refill-a-depot) use the [depot calculation](../src/workshop-supplies.js), [work orders](../src/production.js), [folded report](../src/industry-panels.js), [shared controls](../src/controls.js) and [observations](../src/telemetry.js). Tests cover [supply accounting](../tests/depot-supply.test.js), [orders and migration](../tests/depot-supply-save.test.js) and [panel states](../tests/depot-supply-panel.test.js).

[Dedicated air supply](workshop-supplies.md#a-dedicated-air-depot) shares the [water and air forecast](../src/workshop-supplies.js). The [workshop](../src/production.js), [inspector](../src/industry-panels.js) and [recording labels](../src/telemetry.js) use the same depot calculation. Tests cover [accounting](../tests/linked-air.test.js), [panels](../tests/linked-air-panel.test.js) and [upstream orders](../tests/linked-air-integration.test.js).

[Suit allowances](expedition-logistics.md#planning-for-suit-refills) use the [shared forecast](../src/flight-suits.js), [working oxygen rate](../src/suit-thermal.js), [freight admission](../src/freight.js), [folded controls](../src/flight-suit-panels.js), [save guards](../src/freight-persistence.js) and [physical refill tests](../tests/flight-suits.test.js).

[Flight air with freight](expedition-logistics.md#loading-flight-air-with-cargo) connects [admission and transfer](../src/freight.js), [home loading controls](../src/outpost-panels.js), [save ownership](../src/freight-persistence.js), [departure targets](../src/preflight.js) and [conservation checks](../tests/flight-air-top-up.test.js).

[Crew supply buffers](depot-reserves.md#crew-supply-buffer) connect [per-source limits](../src/crew-buffer.js), [automatic pickups](../src/industry.js), [workshop demand](../src/workshop-supplies.js), [folded controls](../src/crew-buffer-panels.js) and [save checks](../src/crew-buffer-persistence.js). [Focused cases](../tests/crew-buffer.test.js) cover priority refills, personal use, ingredient sharing, claims and readiness.

[Lichen recycling](nutrient-recycling.md#cutting-lichen) uses [cut eligibility and biomass](../src/flora.js), [job handling](../src/simulation.js), [flora controls](../src/flora-panels.js) and the ordinary [recycler](../src/production.js). Tests cover [cutting and grazing](../tests/lichen.test.js), [save boundaries](../tests/lichen-save.test.js) and [panel controls](../tests/lichen-panel.test.js).

[Depot pest control](food-and-ecology.md#depot-pest-control) connects [trap rules and planning](../src/pest-control.js), [inspector and warning](../src/pest-panels.js), [ecology](../src/simulation.js) and [construction plans](../src/construction-plans.js). Checks cover [range and eligibility](../tests/pest-control.test.js), [actions, custody and recordings](../tests/pest-control-integration.test.js), [controls](../tests/pest-panel.test.js) and [captures](../tests/pests.test.js).

[Heat boost](temperature-and-climate.md#heat-boost) uses [electrical allocation](../src/power.js), [climate control](../src/thermal.js), [room heat capacity](../src/gas-thermal.js), [equipment validation](../src/production-power-reserve-persistence.js) and [inspector controls](../src/thermal-panels.js). See [power and heating](../tests/heat-boost.test.js), [saved settings](../tests/heat-boost-save.test.js) and [panel behavior](../tests/heat-boost-panel.test.js).

[Priority tank delivery](gas-networks.md#priority-delivery) uses [hauler selection and deposits](../src/industry.js), [job assignment](../src/simulation.js), [construction stops](../src/supply-runs.js), [tank controls](../src/gas-panels.js) and [machine validation](../src/production-power-reserve-persistence.js). See [scheduling](../tests/priority-air.test.js), [arrival and recall](../tests/priority-air-visit.test.js), [saves](../tests/priority-air-save.test.js) and [panels](../tests/priority-air-panel.test.js).

[Recycle only](atmosphere.md#recycle-only) uses [scrubber operation](../src/atmosphere.js), [batch demand](../src/production.js), [usable reserves](../src/outpost-readiness.js) and [machine validation](../src/production-power-reserve-persistence.js). [Model tests](../tests/scrubber.test.js), [save tests](../tests/scrubber-save.test.js) and [inspector tests](../tests/scrubber-panel.test.js) cover delivery, migration, recording and the toggle.

[Two-crew cabin](construction-plans.md#two-crew-cabin) uses [hex footprints and stage detection](../src/cabin.js), [construction admission](../src/construction-plans.js) and the [resident panel](../src/outpost-panels.js). [Planning tests](../tests/cabin.test.js) cover access, cancellation, isolation, action parity and physical layout. [Panel tests](../tests/cabin-panel.test.js) cover both quotes, disclosure and stale clicks.

[External gas supply](gas-networks.md#external-gas-supply) links [room and route selection](../src/gas-feed.js), [construction plans](../src/construction-plans.js), [the resident panel](../src/outpost-panels.js) and [gas flow](../src/gas-networks.js). [Planning tests](../tests/gas-feed.test.js) cover stale offers, atomic admission and agent parity. [Panel tests](../tests/gas-feed-panel.test.js) cover quotes, power blockers and click handling.

[Quick seal clearance](atmosphere.md#leakage-and-doors) uses [idle movement](../src/doorway-clearance.js) after work selection in [the crew turn](../src/simulation.js). [Atmosphere](../src/atmosphere.js) resolves occupancy and venting. Tests cover [neighbor selection](../tests/doorway-clearance.test.js) and [complete turns](../tests/doorway-turn.test.js).

[Visiting crew cover](staffed-orbital-outpost-design.md#working-through-a-debris-pass) uses [route timing and protection](../src/debris-cover.js), [crew turns and impacts](../src/simulation.js), [expedition controls](../src/expedition-panels.js) and the [optional policy validator](../src/job-supply-persistence.js). The [movement cases](../tests/debris-cover.test.js) include late arrivals, custody and a destroyed dock.

[Night power planning](power-networks.md#plan-for-a-full-night) uses [circuit sizing and placement](../src/night-power.js), [group admission](../src/construction-plans.js), [shared actions](../src/controls.js) and [destination reports](../src/supply-run-panels.js). See [full extensions](../tests/night-extension.test.js) and [the folded quote](../tests/night-extension-panel.test.js).

[Automatic standby](power-networks.md#automatic-workshop-standby) uses [workshop readiness](../src/production.js), [electrical allocation and night estimates](../src/power.js), [policy validation](../src/production-power-reserve-persistence.js) and [paid work](../src/power-work.js). See [workshop tests](../tests/production-standby.test.js) and [battery coverage tests](../tests/battery-coverage.test.js).

[Map input](../src/map-input.js) uses [hex neighbors](../src/hex.js) and [tile identities](../src/spatial.js). The [local browser check](../tools/check_ui.py) runs [input and deck checks](../tools/check-decks.js) and [panel checks](../tools/check-ui.js) in disposable profiles.

The [SVG renderer and cache](../src/vector-art.js) draw [structures](../src/structure-art.js) and [terrain, minerals and planets](../src/terrain-art.js). [Interface icons](../src/interface-art.js) and [lab equipment](../src/lab-art.js) use original artwork.

[Interface and art](../ASSET_SOURCES.md) connect the [shell](../index.html), [controls](../src/app.js), [searchable catalog](../src/build-catalog.js) and [inspector navigation](../src/inspector-nav.js). The [catalog](../src/build-catalog.css) and [inspection](../src/inspector-nav.css) styles load after the [shared theme](../style.css). [Rendering checks](../tests/vector-render.test.js) and [catalog tests](../tests/ui-142-catalog.test.js) cover SVGs and selection.

[Pure extraction targets](extraction-stock.md#keep-a-pure-mineral-in-stock) use [source selection](../src/extraction-orders.js), [mining forecasts](../src/extraction-stock.js), [delivery projections](../src/construction-demand.js) and [site and freight coverage](../src/supply-stock.js).

[Depot ore filters](ore-composition.md#keep-seams-separate) use [grade rules](../src/depot-ore-filters.js), [claim and delivery checks](../src/storage.js), [haul offers](../src/industry.js) and [shared food and ore save validation](../src/depot-food-filter-persistence.js).

[Ore composition](ore-composition.md) uses [physical parcel rules](../src/ore-lots.js), [folded readouts](../src/ore-panels.js) and [operator work](../src/production.js).

[Mineral laws](mineral-laws.md) link extraction, manufacturing, structural behavior and the folded chart. The [thermal cycling model](../src/thermal-cycle.js) and its [tests](../tests/thermal-cycle.test.js) cover fatigue and shock. [Installed layers](../src/layer-thermal.js) sample [room and exterior contacts](../src/thermal.js) and retain [validated histories](../src/layer-thermal-save.js). [Repair tests](../tests/layer-thermal-repair.test.js) cover independent layers and equipment. The isolated elements lab remains separate.

[Water and air on demand](workshop-supplies.md) uses the [producer forecasts](../src/workshop-supplies.js), [site coverage](../src/supply-stock.js) and [production scheduler](../src/production.js). Focused checks cover [water](../tests/workshop-water-core.test.js), [life support](../tests/life-support-supply.test.js), [controls and saves](../tests/workshop-water-integration.test.js) and [the inspector](../tests/workshop-water-panels.test.js).

[Supply flights](dispatch-production.md) uses the [workshop forecast](../src/dispatch-demand.js), [shared packing and service budget](../src/supply-stock.js) and [production scheduler](../src/production.js). Tests cover [finite quantities](../tests/dispatch-core.test.js), [shared controls and saves](../tests/dispatch-integration.test.js) and [the folded inspector](../tests/dispatch-panels.test.js).

[Shared paid-job supplies](job-supplies.md): [policy and detached custody](../src/job-supply.js), [helper routes and pickup/staging](../src/construction.js), [hauling priority](../src/industry.js), [strict save admission](../src/job-supply-persistence.js), and [folded controls](../src/job-supply-panels.js).

[External-base production acceptance](external-base-loop.md) · [Native integration case](../tests/external-base-integration.test.js): finite imported kit, local ore processing, paid expansion and export; revisit gate remains open.

[Direct producer-output supplies](construction-output.md): [output eligibility/refunds/events](../src/construction-output.js), [shared paid source selection](../src/construction.js), [early source admission](../src/item-relocation-persistence.js), [freight validation](../src/freight-persistence.js) and [replacement food](../src/spoilage.js). Construction and extraction budgets retain one explicit output contribution.

[Usable-stock extraction targets](extraction-stock.md): [shared ore/ice custody budget](../src/extraction-stock.js), [finite order scheduler](../src/extraction-orders.js), [area admission](../src/extraction-area.js), [strict persistence](../src/extraction-orders-persistence.js) and existing folded cell/area editors. Construction extraction reuses the public supply budget while retaining machine-owned refinery buffers.

[Seasonal planetary temperatures](planet-seasons.md): [year profiles and transitions](../src/planet-seasons.js), [natural temperature baselines](../src/planet-climate.js), [strict calendar admission](../src/season-persistence.js), [folded display](../src/daylight-panels.js) and [detached sector initialization](../src/sector-generation.js). Existing thermal, water/ice and flora systems apply the resulting physical conditions.

[Local crew work shifts](crew-shifts.md): [clock/status/action](../src/crew-shifts.js), [native downtime and safe release](../src/crew-life.js), [strict saved ownership](../src/crew-shift-persistence.js) and [folded crew controls](../src/crew-shift-panels.js). Existing work readiness, nursing and expedition selection use the same duty status.

[Minimum depot reserves](depot-reserves.md): [pure quantity and ingredient allocation](../src/depot-reserves.js), [actions and pickup reassessment](../src/storage.js), [strict saved owners](../src/depot-reserve-persistence.js), [folded editor](../src/depot-reserve-panels.js), [shared availability](../src/inventory-reservations.js), [atomic payments](../src/construction.js) and [native hauling](../src/industry.js). Personal consumers retain their existing physical adapters and respect the same minimums.

[Workshop battery reserves](production-power-reserve.md): [policy and native circuit measurements](../src/production-power-reserve.js), [strict saved ownership](../src/production-power-reserve-persistence.js), [folded editor](../src/production-power-reserve-panels.js), existing [power allocation](../src/power.js), [staffed work](../src/production.js), [shared controls](../src/controls.js) and [observations](../src/telemetry.js). Tick decisions precede physical power transfers; preview and load preserve the latch.

[Standing surplus collection](standing-supplies.md#collect-surplus-for-home): [stock and physical inbound accounting](../src/supply-stock.js), [scheduler and outcomes](../src/supply-policies.js), [collection reserve guard](../src/supply-runs.js), [policy saves](../src/supply-policy-persistence.js), [run saves](../src/supply-persistence.js) and [hidden editor](../src/supply-policy-panels.js).

[Pickup-only trips](supply-runs.md#pickup-only-trips) and [return cargo on supply runs](supply-runs.md#optional-return-cargo): [controller](../src/supply-runs.js), [save validation](../src/supply-persistence.js), [hidden manifest editor](../src/supply-run-panels.js), and [native freight custody](../src/freight.js). Shared actions and observations use the existing controls and telemetry modules.

[Crew species](crew-physiology.md): [pure identity and need profiles](../src/crew-physiology.js), [strict original/current persistence](../src/crew-physiology-persistence.js), [recruitment identity](../src/population.js), existing [crew needs](../src/simulation.js), [hydration](../src/hydration.js), [hidden inspector](../src/crew-panels.js), [art](../src/render.js) and [observations](../src/telemetry.js). New native rates reuse finite consumption; migration preserves old rates and appearance.

[Crew hydration](hydration.md): [physical drinking and bedside care](../src/hydration.js), [strict migration and saved owners](../src/hydration-persistence.js), native [crew/job progression](../src/simulation.js), [medicine](../src/medicine.js), [departure readiness](../src/expedition-readiness.js) and [hidden crew controls](../src/crew-panels.js). Water uses existing inventory and thermal parcels; no direct free refill.

[Water recovery](water-recovery.md): [canonical building and recipe](../src/data.js), [staffed work and shared air/water heat packaging](../src/production.js), [original-save gate](../src/water-recovery-persistence.js), existing [inventory adapters](../src/plumbing.js) and [hidden production inspector](../src/industry-panels.js). Finite waste conversion retains native orders and material ownership.

[Bulk-resource Move and hold](resource-relocation.md): [physical reservations and delivery](../src/resource-relocation.js), [strict parcel and policy saves](../src/resource-relocation-persistence.js), [collapsed controls and destination picker](../src/resource-relocation-panels.js), shared [hauling](../src/construction.js) and [pile pickup policy](../src/depot-holds.js). Food losses remain part of the original order; carried supplies retain their actual owner.

[Exact-tool reclamation](item-reclamation.md): [selection and shared predicate](../src/item-reclamation.js), [strict saves](../src/item-reclamation-persistence.js), [hidden workshop controls](../src/item-reclamation-panels.js), native [production](../src/production.js) and [hauling](../src/industry.js). Pending selection is demand; existing inventories and batches retain ownership.

[Exact item relocation](item-relocation.md): [reservation, destination and custody](../src/item-relocation.js), [strict save validation](../src/item-relocation-persistence.js), existing [crew hauling](../src/construction.js) and [shared controls](../src/controls.js). The [map picker](../src/app.js) enters from existing public item lists; arrival uses the existing item pickup hold.

[Individual pickup holds](item-holds.md): [pure item selectors](../src/item-holds.js) and [policy actions](../src/item-hold-actions.js) share actual identities across public withdrawals. [Item metadata](../src/item-lots.js) carries the optional flag; [original-save validation](../src/item-hold-persistence.js) checks its schema and owners. Existing [item lists](../src/possession-panels.js) and [tool views](../src/tool-panels.js) expose shared controls.


[Tool reclamation](tool-reclamation.md): [recipe definitions](../src/tool-data.js) share exact material eligibility with [hauling](../src/industry.js), [staffed production](../src/production.js) and the [finisher](../src/tools.js). [Original-save validation](../src/tool-reclamation-persistence.js) guards new recipe references and retained raw outputs; the [existing inspector](../src/industry-panels.js) explains destructive selection and fixed yields.


[Depot supply holds](depot-holds.md): [depot-holds.js](../src/depot-holds.js) owns source policy and detached counts; [storage.js](../src/storage.js) applies holds and releases promises. [Reservation queries](../src/inventory-reservations.js), [direct payments](../src/inventory.js), [hauling](../src/industry.js), [crew consumption](../src/simulation.js), [suit supply](../src/suit-supply.js), [tools](../src/tools.js) and [possessions](../src/possessions.js) enforce it. [Persistence](../src/depot-hold-persistence.js) validates original owners; the [editor](../src/depot-hold-panels.js) uses shared controls.

[Depot food sorting](depot-food-filters.md): [food-filter-rules.js](../src/food-filter-rules.js) owns plain rules; [depot-food-filters.js](../src/depot-food-filters.js) resolves live selectors; [food-lots.js](../src/food-lots.js) and [inventory-reservations.js](../src/inventory-reservations.js) share portion selection. [Persistence](../src/depot-food-filter-persistence.js) validates original saves; [editor](../src/depot-food-filter-panels.js) uses shared controls.

[Depot item sorting](depot-item-filters.md): [depot-item-filters.js](../src/depot-item-filters.js) owns pure property rules and summaries; [storage.js](../src/storage.js) owns commands/admission/claim release, and [industry.js](../src/industry.js) selects and rechecks actual identities. [depot-filter-persistence.js](../src/depot-filter-persistence.js) validates original state; [depot-item-filter-panels.js](../src/depot-item-filter-panels.js) supplies the collapsed editor.

[Start with CASTOR](../CASTOR.md) · [Version ledger](AGENT_VERSIONS.md)

Navigation review of the tracked checkout at e330c6f. Text was fully decoded for structural extraction, with selected direct excerpts; compressed fixtures were decoded as JSON and PNG headers inspected. Roles are navigation aids, not proof of correctness. No test suite or browser was run. Private administration is not part of this public map. Read only the section and files needed for your task.

## Standing supplies

[Crew areas](crew-areas.md): [crew-areas.js](../src/crew-areas.js) owns designations, assignments, work eligibility and typed transitions. [crew-shelter.js](../src/crew-shelter.js) uses native routing and cargo set-down; [crew-areas-persistence.js](../src/crew-areas-persistence.js) validates original state. [crew-area-panels.js](../src/crew-area-panels.js) supplies the hidden editors; app/render connect map painting and floor overlays. The simulation owns care/travel precedence and job admission, while industry/expedition guard new pickup destinations. [crew-traffic.js](../src/crew-traffic.js) builds pure per-site preference indexes; navigation uses weighted route selection, and crew traversal/animal transport retain native movement and ownership.

[production-conditions.js](../src/production-conditions.js) derives actual available stock, validates configuration and releases unmet uncollected pickups. [production.js](../src/production.js) applies conditions to shared input demand and new batch commitment; [production-conditions-persistence.js](../src/production-conditions-persistence.js) validates optional state before migration, and [production-conditions-panels.js](../src/production-conditions-panels.js) owns the collapsed editor. [Conditional work-order rules](production-conditions.md).

See also [workshop supply routes](production-links.md): [production-links.js](../src/production-links.js) owns configuration, pickup eligibility and detached diagnostics; [industry.js](../src/industry.js) filters offers and rechecks actual pickup. [production-links-persistence.js](../src/production-links-persistence.js) validates before migration, and [production-links-panels.js](../src/production-links-panels.js) owns the collapsed editor.

[supply-stock.js](../src/supply-stock.js) derives finite stock, committed arrivals, reachable home supplies and protected service costs. Its source-route predicate and departure target come from the native [construction](../src/construction.js) and [preflight](../src/preflight.js) helpers. [supply-policies.js](../src/supply-policies.js) schedules due orders through existing supply runs; [supply-policy-persistence.js](../src/supply-policy-persistence.js) validates the optional registry. [supply-policy-panels.js](../src/supply-policy-panels.js) keeps settings, previews and outcomes in the freight drawer. [Rules](standing-supplies.md).

## Supply runs

[supply-runs.js](../src/supply-runs.js) coordinates one native freight/delivery/return order and derives its status. [supply-persistence.js](../src/supply-persistence.js) validates optional root state before migrations; [supply-run-panels.js](../src/supply-run-panels.js) keeps the editor and progress inside the freight drawer. The simulation supplies existing transport methods, telemetry forwards actual completion events, and controls give player overrides priority. [Rules](supply-runs.md).

## Remote-base essentials

[Remote-base power and plant daylight](remote-base-essentials.md) use the existing simulation, power inspector, controls and flora modules. [Remote cell checks](../tests/remote-power-cell.test.js) cover custody, local stock, save compatibility and bank details; [planetary flora checks](../tests/planetary-flora.test.js) cover canonical daylight and existing growth limits.

## Colony exports

[Remote freight exports](remote-freight.md) extend the existing freight module, shared controls and dock inspector to selected local loading. [Core](../tests/remote-freight-core.test.js), [save](../tests/remote-freight-save.test.js) and [panel](../tests/remote-freight-panels.test.js) checks cover the extension; freight owners and persistence remain in the existing modules below.

[trade-data.js](../src/trade-data.js) defines immutable merchant catalogs, offers and price helpers shared by controls, trade and chronicle validation. [trade.js](../src/trade.js) owns finite exchange work, receipts and persistence. [trade-panels.js](../src/trade-panels.js) presents purchases and exports inside Trading. Food aging/replacement uses the existing [spoilage.js](../src/spoilage.js); actual payment uses [inventory.js](../src/inventory.js). [Rules](trade.md).

## World chronicle

[chronicle.js](../src/chronicle.js) normalizes selected semantic milestones, retains typed entries and durable facts, provides detached queries and validates saves. [chronicle-panels.js](../src/chronicle-panels.js) renders filtered history in the Log drawer. [telemetry.js](../src/telemetry.js) dispatches milestones to durable history independently of optional recordings; [simulation.js](../src/simulation.js) identifies crew death recognition. [Rules](world-chronicle.md); focused checks cover retention, corruption, migration, recordings, native trade/travel and browser filtering.

## Direct remote travel

[onward-travel.js](../src/onward-travel.js) owns route estimates, pure readiness and atomic finite funding. [onward-persistence.js](../src/onward-persistence.js) validates optional pending/active route state. [onward-panels.js](../src/onward-panels.js) renders the collapsed destinations panel; [simulation.js](../src/simulation.js) owns boarding, departure, recall and arrival. [Rules](direct-travel.md); focused tests cover core, saves, UI, observations and bounded native journeys.

## Water heat and phases

[packaged-water.js](../src/packaged-water.js) describes sealed water, mined ice and dry breathing mix, including heat-conserving inventory transfers. [suit-thermal.js](../src/suit-thermal.js) tracks energy in each crew member’s oxygen reserve. [water-thermal.js](../src/water-thermal.js) owns parcel energy and thermal boundaries; [thermal.js](../src/thermal.js) handles compartment/exterior exchange and the combined ledger. [liquids.js](../src/liquids.js), [plumbing.js](../src/plumbing.js) and [flora.js](../src/flora.js) retain energy custody. [Heat rules](water-heat.md), [phase rules](water-phases.md), [phase events](../src/water-phase-events.js), [phase checks](../tests/water-phase.test.js), [primitive checks](../tests/water-thermal.test.js), [transfer checks](../tests/water-heat-transfers.test.js), [integration checks](../tests/water-heat-integration.test.js).

[water-vapor.js](../src/water-vapor.js) owns finite phase equilibrium, vacuum evaporation and retained gas-node condensate. [gas-species.js](../src/gas-species.js) defines the shared four-species mixture. [Vapor rules](water-vapor.md), [phase checks](../tests/water-vapor-phase.test.js), [integration checks](../tests/water-vapor-integration.test.js) and [migration checks](../tests/water-vapor-migration.test.js) describe the save81/observation15 scope.

## Gas-carried heat

[gas-work.js](../src/gas-work.js) plans finite pressure work and heated discharge; [power-work.js](../src/power-work.js) holds transient paid allowances; [gas-compression.js](../src/gas-compression.js) settles work/motor heat and validates cumulative ledgers. [gas-networks.js](../src/gas-networks.js) integrates pumps, vents and extractors. [Compression rules](gas-compression.md), [primitive checks](../tests/gas-work.test.js), [integration checks](../tests/gas-compression-integration.test.js) and [migration checks](../tests/gas-compression-migration.test.js) describe save82/observation16. Five [safety checks](../tests/gas-compression-safety.test.js) also pass. Focused follow-ups cover all 50 original compatibility failures. See [verification status](verification-status.md).

[gas-thermal.js](../src/gas-thermal.js) defines finite energy, capacities and pressure predictions; [thermal.js](../src/thermal.js) handles structural/node exchange and accounting; [atmosphere.js](../src/atmosphere.js) and [gas-networks.js](../src/gas-networks.js) preserve gas-energy custody. [Rules](gas-heat.md), [core checks](../tests/gas-thermal.test.js), [network checks](../tests/gas-heat-network.test.js), [airlock checks](../tests/gas-heat-airlocks.test.js) and [integration checks](../tests/gas-heat-integration.test.js).

## Application and delivery

23 files.

| File | Role |
| --- | --- |
| [.github/ISSUE_TEMPLATE/bug_report.md](../.github/ISSUE_TEMPLATE/bug_report.md) | Repository contribution and issue-report configuration. |
| [.github/ISSUE_TEMPLATE/feature_request.md](../.github/ISSUE_TEMPLATE/feature_request.md) | Repository contribution and issue-report configuration. |
| [.github/pull_request_template.md](../.github/pull_request_template.md) | Repository contribution and issue-report configuration. |
| [.github/workflows/tests.yml](../.github/workflows/tests.yml) | Repository continuous integration and static publishing workflow. |
| [ASSET_SOURCES.md](../ASSET_SOURCES.md) | Art origins, licensing and original procedural rendering notes. |
| [CHANGELOG.md](../CHANGELOG.md) | Public release history and unpublished changes. |
| [CODE_OF_CONDUCT.md](../CODE_OF_CONDUCT.md) | Contributor guidance and project participation policy. |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | Contributor guidance and project participation policy. |
| [LICENSE](../LICENSE) | MIT license terms and attribution. |
| [README.md](../README.md) | Public project introduction, local startup and documentation navigation. |
| [ROADMAP.md](../ROADMAP.md) | Ordered development goals and unfinished simulation systems. |
| [SECURITY.md](../SECURITY.md) | Contributor guidance and project participation policy. |
| [elements.css](../elements.css) | Visual layout and styling for elements laboratory. |
| [elements.html](../elements.html) | Browser entry page for isolated elements laboratory. |
| [index.html](../index.html) | Browser entry page for main colony game. |
| [package.json](../package.json) | Project version, zero-dependency runtime metadata and start/test commands. |
| [style.css](../style.css) | Visual layout and styling for colony interface. |
| [tools/build_pages.py](../tools/build_pages.py) | Explicit static-site export builder and asset validation. |
| [tools/pages-assets.json](../tools/pages-assets.json) | Explicit public asset allowlist for the static export. |
| [tools/paid-airlock-commissioning.mjs](../tools/paid-airlock-commissioning.mjs) | Bounded shared-command gas recovery, controller setup and detached commissioning status for the paid layout. |
| [tools/paid-air-recovery.mjs](../tools/paid-air-recovery.mjs) | Offline bounded recovery of a canonical colony save through shared production and delivery commands. |
| [tools/paid-airlock-example.mjs](../tools/paid-airlock-example.mjs) | Offline shared-command paid construction example, bounded result and optional save export. |
| [tools/serve.py](../tools/serve.py) | Standard-library local HTTP server with application and save handling. |

## Runtime modules

[Extraction source rules](../src/extraction.js) own finite ice/impact reserves, terrain/salvage yields and reserve validation. [Repeat orders](../src/extraction-orders.js) schedule ordinary mining; [persistence](../src/extraction-orders-persistence.js) validates exact registry and job ownership; [inspector controls](../src/extraction-order-panels.js) preserve per-target drafts. [Area selection](../src/extraction-area.js) validates a whole rectangle before creating orders; [area view](../src/extraction-area-view.js) keeps pointer gestures and previews out of simulation state. [Rules](extraction-orders.md). [Construction ore budgets](../src/construction-extraction.js) reuse [construction demand and physical delivery helpers](../src/construction-demand.js) for finite demand-driven mining; [scope](construction-extraction.md).

95 files.

| File | Role |
| --- | --- |
| [src/airlock-access.js](../src/airlock-access.js) | Domain helpers for airlock access |
| [src/airlock-locations.js](../src/airlock-locations.js) | Save51 location migration, exact position checks and explicit ground room/command boundaries |
| [src/airlock-panels.js](../src/airlock-panels.js) | HTML panel renderers and UI formatting for airlock |
| [src/airlock-persistence.js](../src/airlock-persistence.js) | Initialization, legacy migration assertions and state validation for airlock |
| [src/airlocks.js](../src/airlocks.js) | Domain helpers for airlocks |
| [src/animal-carcasses.js](../src/animal-carcasses.js) | Domain helpers for animal carcasses |
| [src/animal-health.js](../src/animal-health.js) | Domain helpers for animal health |
| [src/animal-traits.js](../src/animal-traits.js) | Domain helpers for animal traits |
| [src/animal-transport.js](../src/animal-transport.js) | Domain helpers for animal transport |
| [src/app.js](../src/app.js) | Browser application orchestration, UI bindings, update and render loop |
| [src/atmosphere-panels.js](../src/atmosphere-panels.js) | HTML panel renderers and UI formatting for atmosphere |
| [src/room-pressure.js](../src/room-pressure.js), [src/thermal-units.js](../src/thermal-units.js) | Shared temperature-adjusted room pressure, oxygen partial pressure and inverse gas targets; common thermal constants. |
| [src/atmosphere.js](../src/atmosphere.js) | Compartment discovery and gas redistribution, door movement/control, pressure/breathability, life support and shared room/suit oxygen allocation. |
| [src/breaker-panels.js](../src/breaker-panels.js) | HTML panel renderers and UI formatting for breaker |
| [src/breakers.js](../src/breakers.js) | Domain helpers for breakers |
| [src/breeding.js](../src/breeding.js) | Domain helpers for breeding |
| [src/comfort-panels.js](../src/comfort-panels.js) | HTML panel renderers and UI formatting for comfort |
| [src/comfort.js](../src/comfort.js) | Domain helpers for comfort |
| [src/construction.js](../src/construction.js) | Site work authority, local construction supply reservation, worker material pickup/delivery, cancellation and reservation accounting. |
| [construction plans](../src/construction-plans.js), [shared placement](../src/construction-placement.js), [persistence](../src/construction-plans-persistence.js), [panel](../src/construction-plan-panels.js) | Pending build intent, pure native placement/supply readiness, bounded paid-job handoff, strict paired-plan save ownership and minimal map controls. |
| [construction demand](../src/construction-demand.js), [production](../src/production.js), [rules](construction-production.md) | Finite pending-plan alloy/component budgets, physical and promised coverage, upstream component ingredients and native production orders. |
| [supply policy](../src/supply-policies.js), [stock preview](../src/supply-stock.js), [rules](construction-imports.md) | Explicit construction-aware imports, reserve-plus-building targets, shared finite production/cargo coverage and native supply dispatch. |
| [src/controls.js](../src/controls.js) | Shared player/agent action registry, argument validation, dispatcher and browser agent API factory |
| [src/crew-life-panels.js](../src/crew-life-panels.js) | HTML panel renderers and UI formatting for crew-life |
| [src/crew-identity.js](../src/crew-identity.js) | Bounded canonical crew IDs and maker arrival timestamps. |
| [src/trade.js](../src/trade.js) | Visiting merchant lifecycle, finite cargo, physical exchange completion, persistent faction history and strict validation. |
| [src/trade-panels.js](../src/trade-panels.js) | Collapsed merchant offers and delivery status with keyboard focus retention. |
| [src/population.js](../src/population.js) | Lazy recruitment, deterministic candidates, bounded landing, detached newcomer initialization and strict history validation. |
| [src/population-panels.js](../src/population-panels.js) | Collapsed recruitment details and focus restoration. |
| [src/crew-life.js](../src/crew-life.js) | Domain helpers for crew life |
| [src/crew-panels.js](../src/crew-panels.js) | HTML panel renderers and UI formatting for crew |
| [src/crew-traversal.js](../src/crew-traversal.js) | Domain helpers for crew traversal |
| [src/crew.js](../src/crew.js) | Persistent crew labor/skill profiles, shared personal work readiness/rate, experience, memories and morale. |
| [src/data.js](../src/data.js) | Colony save schema VERSION=76 and static resource, building, recipe (including finite fuel synthesis), species, site, crew and shuttle-fit registries. |
| [src/elements-app.js](../src/elements-app.js) | Elements reference browser application |
| [src/elements.js](../src/elements.js) | Separate deterministic cell environment laboratory with materials, gas/water/heat, devices, electrical circuits, action schema and bounded JSONL recording. |
| [src/expedition-panels.js](../src/expedition-panels.js) | HTML panel renderers and UI formatting for expedition |
| [src/expedition-readiness.js](../src/expedition-readiness.js) | Domain helpers for expedition readiness |
| [src/expedition.js](../src/expedition.js) | Domain helpers for expedition |
| [src/fire-panels.js](../src/fire-panels.js) | HTML panel renderers and UI formatting for fire |
| [src/fire.js](../src/fire.js) | Equipment ignition, combustion/smoke/heat/damage, spread, automatic suppression jobs, evacuation and fire/smoke validation. |
| [src/flora-data.js](../src/flora-data.js) | Static flora definitions |
| [src/flora-panels.js](../src/flora-panels.js) | HTML panel renderers and UI formatting for flora |
| [src/flora.js](../src/flora.js) | Domain helpers for flora |
| [src/food-data.js](../src/food-data.js) | Static food definitions |
| [src/food-lots.js](../src/food-lots.js) | Domain helpers for food lots |
| [src/food-panels.js](../src/food-panels.js) | HTML panel renderers and UI formatting for food |
| [src/freight-persistence.js](../src/freight-persistence.js) | Initialization, legacy migration assertions and state validation for freight |
| [src/freight.js](../src/freight.js) | Domain helpers for freight |
| [src/gas-networks.js](../src/gas-networks.js) | Domain helpers for gas networks |
| [src/gas-panels.js](../src/gas-panels.js) | HTML panel renderers and UI formatting for gas |
| [src/deck-view.js](../src/deck-view.js) | Local floor selection, stale-gesture scopes, stair and hazard panels |
| [src/geometry.js](../src/geometry.js) | Shared flat-top odd-q hex coordinates, neighbors, distance and ground mapping |
| [src/housing-panels.js](../src/housing-panels.js) | HTML panel renderers and UI formatting for housing |
| [src/housing.js](../src/housing.js) | Site-qualified personal bunk ownership, native sleep access, lifecycle events and strict saved-site fields. [Rules](housing.md). |
| [src/husbandry-panels.js](../src/husbandry-panels.js) | HTML panel renderers and UI formatting for husbandry |
| [src/husbandry.js](../src/husbandry.js) | Domain helpers for husbandry |
| [src/hygiene.js](../src/hygiene.js) | Domain helpers for hygiene |
| [src/industry-panels.js](../src/industry-panels.js) | HTML panel renderers and UI formatting for industry |
| [src/industry.js](../src/industry.js) | Domain helpers for industry |
| [src/inventory-reservations.js](../src/inventory-reservations.js) | Domain helpers for inventory reservations |
| [src/inventory.js](../src/inventory.js) | Domain helpers for inventory |
| [src/item-lots.js](../src/item-lots.js) | Domain helpers for item lots |
| [src/liquid-panels.js](../src/liquid-panels.js) | HTML panel renderers and UI formatting for liquid |
| [src/liquids.js](../src/liquids.js) | Domain helpers for liquids |
| [src/livestock-data.js](../src/livestock-data.js) | Static livestock definitions |
| [src/maintenance-panels.js](../src/maintenance-panels.js) | HTML panel renderers and UI formatting for maintenance |
| [src/maintenance.js](../src/maintenance.js) | Domain helpers for maintenance |
| [planet climate](../src/planet-climate.js) | Canonical surface baselines tied to local daylight for calendar2; legacy and orbital temperature semantics retained. [Rules](planet-climate.md). |
| [daylight](../src/daylight.js), [calendar persistence](../src/daylight-persistence.js), [panels](../src/daylight-panels.js) | Deterministic planetary lighting shared by solar power, flora and local displays; older colonies retain global timing. [Rules](planetary-daylight.md). |
| [food processing](../src/food-processing.js), [milling persistence](../src/grain-milling-persistence.js) | Typed raw-food selection and equal-mass, age-preserving milling; original-schema admission. [Rules](grain-milling.md). |
| [cultivation orders](../src/cultivation-orders.js), [persistence](../src/cultivation-orders-persistence.js) | Optional standing watering/harvest intent pinned to an existing planted bed; finite native jobs, site/floor identity and strict save admission. [Rules](cultivation-orders.md). |
| [src/meals.js](../src/meals.js) | Cooking, opened meal portions and shared public eating sources; personal recovery and habitat reserves retain their distinct reservation priorities. |
| [src/medicine.js](../src/medicine.js) | Domain helpers for medicine |
| [src/mobility.js](../src/mobility.js) | Domain helpers for mobility |
| [src/navigation.js](../src/navigation.js) | Domain helpers for navigation |
| [src/vertical.js](../src/vertical.js) | Shared declared stairwell/hatch validation, traversal permissions and environmental opening rules; paid construction and save admission pending |
| [src/nursing.js](../src/nursing.js) | Domain helpers for nursing |
| [src/outpost-panels.js](../src/outpost-panels.js) | HTML panel renderers and UI formatting for outpost |
| [src/outpost-persistence.js](../src/outpost-persistence.js) | Initialization, legacy migration assertions and state validation for outpost |
| [src/outpost-readiness.js](../src/outpost-readiness.js) | Pure habitat commissioning: measured utilities, personal/communal bunk matching, usable drinking water and complete food units at public sources. [Rules](staffed-orbital-outpost-design.md#readiness-measures-the-current-habitat). |
| [src/outposts.js](../src/outposts.js) | Domain helpers for outposts |
| [src/pastures.js](../src/pastures.js) | Domain helpers for pastures |
| [src/persistence.js](../src/persistence.js) | Synchronous legacy storage adapter and shared export with protection of unreadable text |
| [src/plumbing-panels.js](../src/plumbing-panels.js) | HTML panel renderers and UI formatting for plumbing |
| [src/plumbing.js](../src/plumbing.js) | Domain helpers for plumbing |
| [src/possession-panels.js](../src/possession-panels.js) | HTML panel renderers and UI formatting for possession |
| [src/possessions.js](../src/possessions.js) | Domain helpers for possessions |
| [src/power-panels.js](../src/power-panels.js) | HTML panel renderers and UI formatting for power |
| [src/power-topology.js](../src/power-topology.js) | Domain helpers for power topology |
| [src/power-routing.js](../src/power-routing.js) | Pure finite source/sink transport through physical graph paths, stable ties and signed contact throughput. |
| [src/power-protection.js](../src/power-protection.js) | Shared contact predicates, ratings and fuse material/work constants. |
| [src/fuses.js](../src/fuses.js) | Fuse initialization, controls, overload latch and validation. |
| [src/fuse-work.js](../src/fuse-work.js) | Paid replacement readiness, completion, work validation and legacy guards. |
| [src/fuse-panels.js](../src/fuse-panels.js) | Compact fuse inspector and collapsed electrical diagnostics. |
| [src/power.js](../src/power.js) | Electrical allocation previews and committed updates, generation/batteries, branch breaker conditions, cable controls and energy validation. |
| [src/preflight-panels.js](../src/preflight-panels.js) | HTML panel renderers and UI formatting for preflight |
| [src/preflight.js](../src/preflight.js) | Domain helpers for preflight |
| [src/mineral-laws.js](../src/mineral-laws.js) | Periodic solver, in-place minerals, cutting rates, materials and cell balances. |
| [src/mineral-panels.js](../src/mineral-panels.js) | Chart calculator, ore assays and material comparisons. |
| [src/mineral-persistence.js](../src/mineral-persistence.js) | Pre-133 material and recipe admission checks. |
| [src/material-data.js](../src/material-data.js) | Shared immutable tool and structural properties derived from the chart. |
| [src/materials.js](../src/materials.js) | Paid construction/repair specifications, independent floor/structure ownership, refunds, inspection and save validation. |
| [src/material-panels.js](../src/material-panels.js) | Collapsed material selection and layer inspection. |
| [src/tool-data.js](../src/tool-data.js) | Mining/engineering tool capabilities and manufacturing/repair recipes using shared material properties. |
| [src/tools.js](../src/tools.js) | Physical equipment pickup, release, work-based wear and tool identity. |
| [src/tool-panels.js](../src/tool-panels.js) | Collapsed tool selection and condition inspection. |
| [src/production.js](../src/production.js) | Staffed machine recipe selection, stock/batch orders, input demand, operator eligibility, production scheduling and operation validation. |
| [src/reactor-reserve.js](../src/reactor-reserve.js) | Circuit battery hysteresis, pure demand previews and committed reactor control |
| [src/reactor-reserve-persistence.js](../src/reactor-reserve-persistence.js) | Optional reactor policy ownership and save admission |
| [src/reactor-reserve-panels.js](../src/reactor-reserve-panels.js) | Folded automatic reactor charge controls |
| [src/reactor-panels.js](../src/reactor-panels.js) | HTML panel renderers and UI formatting for reactor |
| [src/reactor-rules.js](../src/reactor-rules.js) | Domain helpers for reactor rules |
| [src/reactors.js](../src/reactors.js) | Domain helpers for reactors |
| [src/render.js](../src/render.js) | Isometric SVG compositing and live Canvas overlays |
| [src/room-panels.js](../src/room-panels.js) | HTML panel renderers and UI formatting for room |
| [src/hazard-locations.js](../src/hazard-locations.js) | Named debris/incident position validation and schema52 migration |
| [src/room-locations.js](../src/room-locations.js) | Room and purpose-anchor ownership, scoped membership/tiles, position lookup and save migration |
| [src/rooms.js](../src/rooms.js) | Compartment purpose markers, conflicts, readiness/benefits, waste storage acceptance and greenhouse blocks. |
| [src/sanitation-panels.js](../src/sanitation-panels.js) | HTML panel renderers and UI formatting for sanitation |
| [src/sanitation.js](../src/sanitation.js) | Domain helpers for sanitation |
| [src/simulation.js](../src/simulation.js) | Main colony state creation, player orders, job assignment/actions, expedition lifecycle, tick orchestration, save serialization and schema validation/migration. |
| [src/spoilage.js](../src/spoilage.js) | Domain helpers for spoilage |
| [src/sprites.js](../src/sprites.js) | SVG crew, creature and flora generation |
| [src/storage.js](../src/storage.js) | Shared depot capacity, per-resource delivery limits, incoming/reserved claims and policy validation |
| [src/suit-release-status.js](../src/suit-release-status.js) | Pure current-compartment release limits, actor gates, exact capacity and stable destinations |
| [src/suit-supply.js](../src/suit-supply.js) | Finite personal suit/mix conversion, local resupply, manual room release and typed gas transfers |
| [src/telemetry.js](../src/telemetry.js) | Entity observations, structured diffs, event capture and bounded opt-in recording |
| [src/thermal-panels.js](../src/thermal-panels.js) | HTML panel renderers and UI formatting for thermal |
| [src/thermal.js](../src/thermal.js) | Domain helpers for thermal |
| [src/water-panels.js](../src/water-panels.js) | HTML panel renderers and UI formatting for water |
| [src/water.js](../src/water.js) | Finite terrain ice deposits, initialization, stored water/ice supply summary and reserve validation. |

## Tests and fixtures

149 files.

| File | Role |
| --- | --- |
| [tests/paid-airlock-commissioning.test.js](../tests/paid-airlock-commissioning.test.js) | Commissioning helper mechanics, physical gas transfer, restored settings and first stops. |
| [tests/paid-air-recovery.test.js](../tests/paid-air-recovery.test.js) | Paid-air helper and CLI mechanics; prepared fixtures have separate scope from ordinary colony acceptance. |
| [tests/paid-airlock-example.test.js](../tests/paid-airlock-example.test.js) | Recorded ordinary paid construction, typed work, finite materials and CLI argument checks. |
| [tests/airlock-core.test.js](../tests/airlock-core.test.js) | Static regression test source for airlock core |
| [tests/airlock-integration.test.js](../tests/airlock-integration.test.js) | Static regression test source for airlock integration |
| [tests/airlock-ui.test.js](../tests/airlock-ui.test.js) | Static regression test source for airlock ui |
| [tests/animal-carcasses.test.js](../tests/animal-carcasses.test.js) | Static regression test source for animal carcasses |
| [tests/animal-health-integration.test.js](../tests/animal-health-integration.test.js) | Static regression test source for animal health integration |
| [tests/animal-health-panels.test.js](../tests/animal-health-panels.test.js) | Static regression test source for animal health panels |
| [tests/animal-health.test.js](../tests/animal-health.test.js) | Static regression test source for animal health |
| [tests/animal-traits-integration.test.js](../tests/animal-traits-integration.test.js) | Static regression test source for animal traits integration |
| [tests/animal-traits-panels.test.js](../tests/animal-traits-panels.test.js) | Static regression test source for animal traits panels |
| [tests/animal-traits.test.js](../tests/animal-traits.test.js) | Static regression test source for animal traits |
| [tests/animal-transport.test.js](../tests/animal-transport.test.js) | Static regression test source for animal transport |
| [tests/atmosphere-precision.test.js](../tests/atmosphere-precision.test.js) | Static regression test source for atmosphere precision |
| [tests/atmosphere-reserve.test.js](../tests/atmosphere-reserve.test.js) | Static regression test source for atmosphere reserve |
| [tests/atmosphere-status-panels.test.js](../tests/atmosphere-status-panels.test.js) | Static regression test source for atmosphere status panels |
| [tests/atmosphere-status.test.js](../tests/atmosphere-status.test.js) | Static regression test source for atmosphere status |
| [tests/atmosphere.test.js](../tests/atmosphere.test.js) | Static regression test source for atmosphere |
| [tests/fuses-integration.test.js](../tests/fuses-integration.test.js) | Immediate protection, mixed-device replans, finite energy, upper circuits and genuine schema73 migration. |
| [tests/fuse-work.test.js](../tests/fuse-work.test.js) | Supplied replacement, stale/cancelled work, repairs, salvage and persistence. |
| [tests/fuse-controls.test.js](../tests/fuse-controls.test.js) | Shared configuration, strict fuse state and compact inspector controls. |
| [tests/breakers-cascades.test.js](../tests/breakers-cascades.test.js) | Static regression test source for breakers cascades |
| [tests/breakers-conservation.test.js](../tests/breakers-conservation.test.js) | Static regression test source for breakers conservation |
| [tests/breakers-migration.test.js](../tests/breakers-migration.test.js) | Static regression test source for breakers migration |
| [tests/breakers-telemetry.test.js](../tests/breakers-telemetry.test.js) | Static regression test source for breakers telemetry |
| [tests/breakers-topology.test.js](../tests/breakers-topology.test.js) | Static regression test source for breakers topology |
| [tests/breakers.test.js](../tests/breakers.test.js) | Static regression test source for breakers |
| [tests/breathing-integration.test.js](../tests/breathing-integration.test.js) | Static regression test source for breathing integration |
| [tests/breeding.test.js](../tests/breeding.test.js) | Static regression test source for breeding |
| [tests/butchery-integration.test.js](../tests/butchery-integration.test.js) | Static regression test source for butchery integration |
| [tests/butchery-panels.test.js](../tests/butchery-panels.test.js) | Static regression test source for butchery panels |
| [tests/comfort.test.js](../tests/comfort.test.js) | Static regression test source for comfort |
| [tests/construction.test.js](../tests/construction.test.js) | Static regression test source for construction |
| [tests/crew-experience.test.js](../tests/crew-experience.test.js) | Static regression test source for crew experience |
| [tests/crew-life.test.js](../tests/crew-life.test.js) | Static regression test source for crew life |
| [tests/crew-recovery-cargo.test.js](../tests/crew-recovery-cargo.test.js) | Static regression test source for crew recovery cargo |
| [tests/crew.test.js](../tests/crew.test.js) | Static regression test source for crew |
| [tests/cultivation-integration.test.js](../tests/cultivation-integration.test.js) | Static regression test source for cultivation integration |
| [climate core](../tests/planet-climate-core.test.js), [saves](../tests/planet-climate-save.test.js), [native integration](../tests/planet-climate-integration.test.js), [panels](../tests/planet-climate-panels.test.js) | Local and retained temperatures, finite heat accounting, initial sectors, saved continuation and semantic transitions. |
| [daylight core](../tests/planetary-daylight-core.test.js), [saves](../tests/planetary-daylight-save.test.js), [native integration](../tests/planetary-daylight-integration.test.js), [panels](../tests/planetary-daylight-panels.test.js) | Local phase boundaries, power/plant behavior, original-save continuity, transitions, replay and hidden controls. |
| [daylight projection](../tests/planetary-daylight-projection.test.js) | Historical comparisons may omit only an unchanged legacy calendar; planetary timing and malformed policy remain visible. |
| [milling core](../tests/grain-milling-core.test.js), [saves](../tests/grain-milling-save.test.js), [native integration](../tests/grain-milling-integration.test.js), [panels](../tests/grain-milling-panels.test.js) | Finite grain-to-flour conversion, physical milling/cooking custody, recipe controls and current/older saves. |
| [tending core](../tests/cultivation-orders-core.test.js), [saves](../tests/cultivation-orders-save.test.js), [native integration](../tests/cultivation-orders-integration.test.js), [panels](../tests/cultivation-orders-panels.test.js) | Automatic bed tending, physical custody, original-save continuation, shared actions and stale inspector controls. |
| [tests/cultivation.test.js](../tests/cultivation.test.js) | Static regression test source for cultivation |
| [tests/elements.test.js](../tests/elements.test.js) | Static regression test source for elements |
| [tests/expedition-selection-conservation.test.js](../tests/expedition-selection-conservation.test.js) | Static regression test source for expedition selection conservation |
| [tests/expedition-selection-persistence.test.js](../tests/expedition-selection-persistence.test.js) | Static regression test source for expedition selection persistence |
| [tests/expedition-selection-safety.test.js](../tests/expedition-selection-safety.test.js) | Static regression test source for expedition selection safety |
| [tests/expedition-selection-telemetry.test.js](../tests/expedition-selection-telemetry.test.js) | Static regression test source for expedition selection telemetry |
| [tests/expedition-selection.test.js](../tests/expedition-selection.test.js) | Static regression test source for expedition selection |
| [tests/expedition-terminal.test.js](../tests/expedition-terminal.test.js) | Static regression test source for expedition terminal |
| [tests/expedition.test.js](../tests/expedition.test.js) | Static regression test source for expedition |
| [tests/crew-hazard-floors.test.js](../tests/crew-hazard-floors.test.js) | Crew fire exposure, wreck shelter and dock protection on stacked floors. |
| [tests/fire.test.js](../tests/fire.test.js) | Static regression test source for fire |
| [tests/fixtures/breakers-schema35-owned-provenance.json](../tests/fixtures/breakers-schema35-owned-provenance.json) | Fixture provenance metadata |
| [tests/fixtures/breakers-schema35-owned.json.gz](../tests/fixtures/breakers-schema35-owned.json.gz) | Compressed saved-state migration fixture |
| [tests/fixtures/expedition-schema36-boarding.json.gz](../tests/fixtures/expedition-schema36-boarding.json.gz) | Compressed saved-state migration fixture |
| [tests/fixtures/expedition-schema36-loading.json.gz](../tests/fixtures/expedition-schema36-loading.json.gz) | Compressed saved-state migration fixture |
| [tests/fixtures/expedition-schema36-outbound.json.gz](../tests/fixtures/expedition-schema36-outbound.json.gz) | Compressed saved-state migration fixture |
| [tests/fixtures/expedition-schema36-provenance.json](../tests/fixtures/expedition-schema36-provenance.json) | Fixture provenance metadata |
| [tests/fixtures/expedition-schema36-returning.json.gz](../tests/fixtures/expedition-schema36-returning.json.gz) | Compressed saved-state migration fixture |
| [tests/fixtures/gas-schema33-retained-provenance.json](../tests/fixtures/gas-schema33-retained-provenance.json) | Fixture provenance metadata |
| [tests/fixtures/gas-schema33-retained.json.gz](../tests/fixtures/gas-schema33-retained.json.gz) | Compressed saved-state migration fixture |
| [tests/fixtures/outpost-pre36-outbound.json.gz](../tests/fixtures/outpost-pre36-outbound.json.gz) | Compressed saved-state migration fixture |
| [tests/fixtures/outpost-pre36-provenance.json](../tests/fixtures/outpost-pre36-provenance.json) | Fixture provenance metadata |
| [tests/fixtures/outpost-pre36-returning.json.gz](../tests/fixtures/outpost-pre36-returning.json.gz) | Compressed saved-state migration fixture |
| [tests/fixtures/outpost-pre36-working-cargo.json.gz](../tests/fixtures/outpost-pre36-working-cargo.json.gz) | Compressed saved-state migration fixture |
| [tests/fixtures/outpost-pre36-working-carried.json.gz](../tests/fixtures/outpost-pre36-working-carried.json.gz) | Compressed saved-state migration fixture |
| [tests/fixtures/outpost-pre36-working-pile.json.gz](../tests/fixtures/outpost-pre36-working-pile.json.gz) | Compressed saved-state migration fixture |
| [tests/fixtures/plumbing-schema34-owned-provenance.json](../tests/fixtures/plumbing-schema34-owned-provenance.json) | Fixture provenance metadata |
| [tests/fixtures/plumbing-schema34-owned.json.gz](../tests/fixtures/plumbing-schema34-owned.json.gz) | Compressed saved-state migration fixture |
| [tests/flora-integration.test.js](../tests/flora-integration.test.js) | Static regression test source for flora integration |
| [tests/flora-panels.test.js](../tests/flora-panels.test.js) | Static regression test source for flora panels |
| [tests/flora.test.js](../tests/flora.test.js) | Static regression test source for flora |
| [tests/food-variety-hauling.test.js](../tests/food-variety-hauling.test.js) | Static regression test source for food variety hauling |
| [tests/food-variety-migration.test.js](../tests/food-variety-migration.test.js) | Static regression test source for food variety migration |
| [tests/food-variety-panels.test.js](../tests/food-variety-panels.test.js) | Static regression test source for food variety panels |
| [tests/food-variety.test.js](../tests/food-variety.test.js) | Static regression test source for food variety |
| [tests/food.test.js](../tests/food.test.js) | Static regression test source for food |
| [tests/freight-conservation.test.js](../tests/freight-conservation.test.js) | Static regression test source for freight conservation |
| [tests/freight-persistence.test.js](../tests/freight-persistence.test.js) | Static regression test source for freight persistence |
| [tests/gas-exhaust-conservation.test.js](../tests/gas-exhaust-conservation.test.js) | Static regression test source for gas exhaust conservation |
| [tests/gas-exhaust-migration.test.js](../tests/gas-exhaust-migration.test.js) | Static regression test source for gas exhaust migration |
| [tests/gas-exhaust-telemetry.test.js](../tests/gas-exhaust-telemetry.test.js) | Static regression test source for gas exhaust telemetry |
| [tests/gas-exhaust.test.js](../tests/gas-exhaust.test.js) | Static regression test source for gas exhaust |
| [tests/gas-networks.test.js](../tests/gas-networks.test.js) | Static regression test source for gas networks |
| [tests/haul-precision.test.js](../tests/haul-precision.test.js) | Static regression test source for haul precision |
| [tests/helpers/airlock-fixture.js](../tests/helpers/airlock-fixture.js) | Shared test fixture/helper |
| [tests/helpers/current-outpost.js](../tests/helpers/current-outpost.js) | Shared test fixture/helper |
| [tests/helpers/depart.js](../tests/helpers/depart.js) | Shared test fixture/helper |
| [tests/helpers/legacy-projection.js](../tests/helpers/legacy-projection.js) | Shared test fixture/helper |
| [tests/helpers/legacy-square.js](../tests/helpers/legacy-square.js) | Shared test fixture/helper |
| [tests/helpers/outpost-gameplay.js](../tests/helpers/outpost-gameplay.js) | Shared test fixture/helper |
| [tests/hex-airlock.test.js](../tests/hex-airlock.test.js) | Static regression test source for hex airlock |
| [tests/hex-geometry.test.js](../tests/hex-geometry.test.js) | Static regression test source for hex geometry |
| [tests/hex-integration.test.js](../tests/hex-integration.test.js) | Static regression test source for hex integration |
| [tests/hex-movement.test.js](../tests/hex-movement.test.js) | Static regression test source for hex movement |
| [tests/hex-physics.test.js](../tests/hex-physics.test.js) | Static regression test source for hex physics |
| [tests/hex-view.test.js](../tests/hex-view.test.js) | Static regression test source for hex view |
| [tests/housing.test.js](../tests/housing.test.js), [remote housing](../tests/remote-housing.test.js), [remote housing panels](../tests/remote-housing-panels.test.js) | Home and remote ownership, physical sleep, saves, observations and hidden controls. |
| [tests/husbandry.test.js](../tests/husbandry.test.js) | Static regression test source for husbandry |
| [tests/hygiene.test.js](../tests/hygiene.test.js) | Static regression test source for hygiene |
| [tests/industry.test.js](../tests/industry.test.js) | Static regression test source for industry |
| [tests/inventory-reservations.test.js](../tests/inventory-reservations.test.js) | Static regression test source for inventory reservations |
| [tests/liquids.test.js](../tests/liquids.test.js) | Static regression test source for liquids |
| [tests/livestock-variety.test.js](../tests/livestock-variety.test.js) | Static regression test source for livestock variety |
| [tests/maintenance.test.js](../tests/maintenance.test.js) | Static regression test source for maintenance |
| [tests/meals.test.js](../tests/meals.test.js) | Static regression test source for meals |
| [food readiness](../tests/meal-readiness.test.js), [panel checks](../tests/meal-readiness-panels.test.js) | Public food sources, complete portions, promises/holds, genuine previous-build meal continuation, action parity, observations and hidden-panel wording. |
| [tests/meat-food.test.js](../tests/meat-food.test.js) | Static regression test source for meat food |
| [tests/medicine.test.js](../tests/medicine.test.js) | Static regression test source for medicine |
| [tests/nursing.test.js](../tests/nursing.test.js) | Static regression test source for nursing |
| [tests/orbital-colony-loop.test.js](../tests/orbital-colony-loop.test.js) | Static regression test source for orbital colony loop |
| [tests/outpost-actions.test.js](../tests/outpost-actions.test.js) | Static regression test source for outpost actions |
| [tests/outpost-conservation.test.js](../tests/outpost-conservation.test.js) | Static regression test source for outpost conservation |
| [tests/outpost-construction.test.js](../tests/outpost-construction.test.js) | Static regression test source for outpost construction |
| [tests/outpost-gameplay-diagnostics.test.js](../tests/outpost-gameplay-diagnostics.test.js) | Static regression test source for outpost gameplay diagnostics |
| [tests/outpost-integration.test.js](../tests/outpost-integration.test.js) | Static regression test source for outpost integration |
| [tests/outpost-migration.test.js](../tests/outpost-migration.test.js) | Static regression test source for outpost migration |
| [tests/outpost-pre36-fixtures.test.js](../tests/outpost-pre36-fixtures.test.js) | Static regression test source for outpost pre36 fixtures |
| [tests/outpost-readiness.test.js](../tests/outpost-readiness.test.js), [water and bunk checks](../tests/habitat-readiness.test.js), [panels](../tests/habitat-readiness-panels.test.js) | Commissioning conditions, physical access, finite water, ownership and hidden inspector checks. |
| [tests/outpost-reservations.test.js](../tests/outpost-reservations.test.js) | Static regression test source for outpost reservations |
| [tests/outpost-resident-care.test.js](../tests/outpost-resident-care.test.js) | Static regression test source for outpost resident care |
| [tests/outpost-return-roster.test.js](../tests/outpost-return-roster.test.js) | Static regression test source for outpost return roster |
| [tests/outpost-telemetry.test.js](../tests/outpost-telemetry.test.js) | Static regression test source for outpost telemetry |
| [tests/outposts.test.js](../tests/outposts.test.js) | Static regression test source for outposts |
| [tests/pastures.test.js](../tests/pastures.test.js) | Static regression test source for pastures |
| [tests/persistence.test.js](../tests/persistence.test.js) | Static regression test source for persistence |
| [tests/pests.test.js](../tests/pests.test.js) | Trap health, physical bait, recorded capture cost and shared paid repair regressions |
| [tests/plumbing-conservation.test.js](../tests/plumbing-conservation.test.js) | Static regression test source for plumbing conservation |
| [tests/plumbing-logistics.test.js](../tests/plumbing-logistics.test.js) | Static regression test source for plumbing logistics |
| [tests/plumbing-maintenance.test.js](../tests/plumbing-maintenance.test.js) | Static regression test source for plumbing maintenance |
| [tests/plumbing-migration.test.js](../tests/plumbing-migration.test.js) | Static regression test source for plumbing migration |
| [tests/plumbing-telemetry.test.js](../tests/plumbing-telemetry.test.js) | Static regression test source for plumbing telemetry |
| [tests/plumbing.test.js](../tests/plumbing.test.js) | Static regression test source for plumbing |
| [tests/possessions.test.js](../tests/possessions.test.js) | Static regression test source for possessions |
| [tests/power-topology.test.js](../tests/power-topology.test.js) | Static regression test source for power topology |
| [tests/power.test.js](../tests/power.test.js) | Static regression test source for power |
| [tests/preflight-loading-liveness.test.js](../tests/preflight-loading-liveness.test.js) | Static regression test source for preflight loading liveness |
| [tests/preflight.test.js](../tests/preflight.test.js) | Static regression test source for preflight |
| [tests/production.test.js](../tests/production.test.js) | Static regression test source for production |
| [tests/reactors.test.js](../tests/reactors.test.js) | Static regression test source for reactors |
| [tests/recycling.test.js](../tests/recycling.test.js) | Static regression test source for recycling |
| [tests/rooms.test.js](../tests/rooms.test.js) | Static regression test source for rooms |
| [tests/sanitation.test.js](../tests/sanitation.test.js) | Static regression test source for sanitation |
| [tests/shuttle-render.test.js](../tests/shuttle-render.test.js) | Static regression test source for shuttle render |
| [tests/simulation.test.js](../tests/simulation.test.js) | Static regression test source for simulation |
| [tests/storage.test.js](../tests/storage.test.js) | Static regression test source for storage |
| [tests/suit-release.test.js](../tests/suit-release.test.js) | Manual release gates, exact capacity, gas ownership, event reconstruction and player/agent/save parity |
| [tests/suit-release-ui.test.js](../tests/suit-release-ui.test.js) | Collapsed crew form, warnings, amount validation and per-crew draft/details/focus preservation |
| [tests/suit-supply.test.js](../tests/suit-supply.test.js) | Routed finite refill, source ownership, gas accounting, completion, preflight and recording parity |
| [tests/telemetry.test.js](../tests/telemetry.test.js) | Static regression test source for telemetry |
| [tests/test_pages.py](../tests/test_pages.py) | Static-site build and public asset boundary regression tests |
| [tests/test_serve.py](../tests/test_serve.py) | Loopback preview HTTP asset access regression tests |
| [tests/thermal.test.js](../tests/thermal.test.js) | Static regression test source for thermal |
| [tests/water.test.js](../tests/water.test.js) | Static regression test source for water |
| [tests/production-readiness.test.js](../tests/production-readiness.test.js) | Qualified versus personally available operators, existing reason precedence, active-operation binding and detached recording/save parity |
| [tests/work-readiness.test.js](../tests/work-readiness.test.js) | Shared work gates, simultaneous blocker codes, detached observations and recording/gameplay parity |

## Documentation and visual assets

58 files.

| File | Role |
| --- | --- |
| [docs/airlock-cycling-design.md](../docs/airlock-cycling-design.md) | Pressure-cycling airlocks |
| [docs/animal-traits.md](../docs/animal-traits.md) | Inherited livestock traits |
| [docs/animal-transport.md](../docs/animal-transport.md) | Handler transport and animal recovery |
| [docs/atmosphere.md](../docs/atmosphere.md) | Compartments, breathing, and life support |
| [docs/bedside-hygiene.md](../docs/bedside-hygiene.md) | Assisted bedside hygiene |
| [docs/breeding.md](../docs/breeding.md) | Herd reproduction and offspring |
| [docs/butchery.md](../docs/butchery.md) | Livestock bodies, butchery and meat meals |
| [docs/construction-logistics.md](../docs/construction-logistics.md) | Construction supplies and colony recovery |
| [docs/conversion-inventory.md](../docs/conversion-inventory.md) | SPACEFORTRESS conversion inventory |
| [docs/crew-life.md](../docs/crew-life.md) | Crew lives, downtime and relationships |
| [docs/crew-simulation.md](../docs/crew-simulation.md) | Crew behavior and work assignment |
| [docs/cultivation.md](../docs/cultivation.md) | Ground beds and finite watering |
| [docs/departure-preparation.md](../docs/departure-preparation.md) | Departure preparation and persistent ship stores |
| [docs/depot-storage.md](../docs/depot-storage.md) | Depot capacity and hauling |
| [docs/electrical-isolation-design.md](../docs/electrical-isolation-design.md) | Electrical isolation and overload protection |
| [docs/electrical-isolation.md](../docs/electrical-isolation.md) | Electrical branch isolation |
| [docs/elements-lab.md](../docs/elements-lab.md) | Elements and electricity lab |
| [docs/exhaust-and-filtration.md](../docs/exhaust-and-filtration.md) | Retained exhaust and filtration |
| [docs/expedition-logistics.md](../docs/expedition-logistics.md) | Expedition freight, salvage and return travel |
| [docs/fire-and-smoke.md](../docs/fire-and-smoke.md) | Fire, smoke and crew response |
| [docs/floor-water.md](../docs/floor-water.md) | Floor water, leaks and recovery |
| [docs/food-and-ecology.md](../docs/food-and-ecology.md) | Flora, livestock and cooking |
| [docs/food-preservation.md](../docs/food-preservation.md) | Food preservation and spoilage |
| [docs/frontier-life-and-folklore.md](../docs/frontier-life-and-folklore.md) | Frontier life and folklore |
| [docs/gas-networks.md](../docs/gas-networks.md) | Gas distribution |
| [docs/graphics-and-tools.md](../docs/graphics-and-tools.md) | Graphics and local tools |
| [docs/housing.md](../docs/housing.md) | Personal bunks and housing |
| [docs/husbandry.md](../docs/husbandry.md) | Livestock husbandry |
| [docs/images/spacefortress-colony.png](../docs/images/spacefortress-colony.png) | PNG documentation screenshot asset |
| [docs/images/spacefortress-hex.png](../docs/images/spacefortress-hex.png) | PNG documentation screenshot asset |
| [docs/implementation-status.md](../docs/implementation-status.md) | Implementation status and next depth pass |
| [docs/maintenance-and-hazards.md](../docs/maintenance-and-hazards.md) | Equipment maintenance and surface debris |
| [docs/medicine.md](../docs/medicine.md) | Injuries and medical care |
| [docs/nutrient-recycling.md](../docs/nutrient-recycling.md) | Nutrient recycling and supplied crops |
| [docs/orbital-colony-loop.md](../docs/orbital-colony-loop.md) | From colony to orbit and back |
| [docs/orbital-progression.md](../docs/orbital-progression.md) | Upward and outward progression |
| [docs/pastures.md](../docs/pastures.md) | Physical pastures |
| [docs/plumbing-design.md](../docs/plumbing-design.md) | Closed water plumbing — implementation contract |
| [docs/plumbing.md](../docs/plumbing.md) | Closed water plumbing |
| [docs/possessions.md](../docs/possessions.md) | Crafted personal possessions |
| [docs/power-networks.md](../docs/power-networks.md) | Electrical networks and stored energy |
| [docs/prepared-meals.md](../docs/prepared-meals.md) | Galley and prepared meals |
| [docs/production-and-logistics.md](../docs/production-and-logistics.md) | Production and physical supplies |
| [docs/production-orders.md](../docs/production-orders.md) | Staffed production and work orders |
| [docs/reactors.md](../docs/reactors.md) | Colony reactors and exterior cooling |
| [docs/release-readiness.md](../docs/release-readiness.md) | Public releases — readiness |
| [docs/rescue-and-nursing.md](../docs/rescue-and-nursing.md) | Patient rescue and bedside nursing |
| [docs/room-comfort.md](../docs/room-comfort.md) | Room comfort and personal preferences |
| [docs/room-designations.md](../docs/room-designations.md) | Room purposes and colony behavior |
| [docs/sanitation.md](../docs/sanitation.md) | Sanitation, waste collection and exposure |
| [docs/simulation-interface.md](../docs/simulation-interface.md) | Structured simulation interface and recordings |
| [docs/staffed-orbital-outpost-design.md](../docs/staffed-orbital-outpost-design.md) | Staffed orbital outpost |
| [docs/station-systems-reference.md](../docs/station-systems-reference.md) | Station simulation reference and next steps |
| [docs/room-pressure.md](room-pressure.md) | Temperature-adjusted pressure, finite targets, save migration and remaining thermal limits |
| [docs/temperature-and-climate.md](../docs/temperature-and-climate.md) | Temperature and climate control |
| [docs/verification-status.md](../docs/verification-status.md) | Verification status |
| [docs/vertical-slice-design.md](../docs/vertical-slice-design.md) | First playable local levels |
| [docs/veterinary-care.md](../docs/veterinary-care.md) | Livestock health and veterinary care |
| [docs/water-supply.md](../docs/water-supply.md) | Ice extraction and water supply |

## Utility connections

| File | Purpose |
| --- | --- |
| [src/utility-links.js](../src/utility-links.js) | Paid adjacent-floor power/gas/water connections, endpoint claims, isolation, shared maintenance and save validation. |
| [tests/utility-risers.test.js](../tests/utility-risers.test.js) | Paid work, finite transfers, player/agent parity and schema56 migration. |

## Animal floors

| File | Purpose |
| --- | --- |
| [tests/animal-floors.test.js](../tests/animal-floors.test.js) | Paid upstairs post, actual movement/escort/care/carcass jobs, shared controls and genuine schema57 migration. |

## Solar exposure additions

- [src/solar.js](../src/solar.js): pure daylight, overhead-column exposure and panel availability shared by power and observations.
- [tests/solar-occlusion.test.js](../tests/solar-occlusion.test.js): paid rooftop construction, finite energy, legacy migration and player/agent diagnostic parity.

## Upper-floor airlock verification

- [tests/extraction-floors.test.js](../tests/extraction-floors.test.js): native impact recovery and stair hauling, source custody, construction interruption, floor isolation, observations and genuine schema62 migration.
- [tests/cultivation-floors.test.js](../tests/cultivation-floors.test.js): paid upper planters, seed/water delivery, crop work and custody, floor-aware UI, finite irrigation/sunlight, destruction and genuine schema61 migration.
- [tests/hazard-response-floors.test.js](../tests/hazard-response-floors.test.js): upper suppression/maintenance delivery, exact-floor labels, blocked routes/supplies, cancellation custody and genuine schema60 migration.
- [tests/airlock-floors.test.js](../tests/airlock-floors.test.js): upper pressure cycles, stair approaches, rescue/cargo custody, interruption, player/agent parity, save migration and paid controller work.
- [tests/helpers/airlock-floor-fixture.js](../tests/helpers/airlock-floor-fixture.js): explicitly synthetic stacked finite assemblies; distinct from ordinary colony acceptance.

- [tests/stair-fire.test.js](../tests/stair-fire.test.js): cross-floor ignition, intact/damaged/automatic hatch containment, destination limits, event identity, save continuation and existing suppression.

- [tests/item-location-floors.test.js](../tests/item-location-floors.test.js): actual-floor item and split-meal identities, native stair pickup, shared release, death/hauling custody, blocked routes and save continuation.

## Seeded orbital regions

- [region.js](../src/region.js): canonical seeded metadata, finite layouts, site kinds, routes, strict validation and legacy migration.
- [region-panels.js](../src/region-panels.js): compact system overview and initial surveys.
- [region tests](../tests/region.test.js), [integration journeys](../tests/region-integration.test.js), [resident work](../tests/region-residents.test.js): reproducibility, genuine schema64 migration, native round trips/revisits and independent residence.

- [Structural material tests](../tests/structural-materials.test.js) and [material physics tests](../tests/material-physics.test.js): native paid chains, upstairs delivery, genuine schema65 migration, strict ownership, finite heat and independent damage paths.

- [Engineering equipment checks](../tests/engineering-tools.test.js): native paid manufacture/use/repair, work capabilities, type/material stock targets, upper-floor custody and genuine schema66 migration.

- [Planetary view model](../src/region-view.js): detached planet/site map nodes and visible mission endpoints; hierarchy selection stays outside the saved simulation.
- [Planetary region checks](../tests/planetary-regions.test.js): genuine schema67 migration, canonical membership, classic-state/RNG preservation, matching historical projections and filtered-map transit. Native journeys/residence cover every generated site in the existing region test files.

## Larger procedural maps and paid satellite survey

- [World generation](../src/world-generation.js): pure planet/sector definitions, native surface layouts, wildlife, same-generator survey totals and new-map expansion.
- [Natural environment](../src/environment.js), [thermal](../src/thermal.js), [liquids](../src/liquids.js): bounded exterior offsets and basin retention, one-time finite water initialization, heat and water ledgers.
- [Satellite work](../src/satellites.js): pure eligibility, exact supplied recipe, physical completion, optional saved launch registry and strict validation.
- [Satellite atlas](../src/satellite-atlas.js): gated detached sector previews, live known-landing readings, collapsed launch controls and original SVG survey map.
- [Procedural map rules](procedural-maps.md): player workflow, generation, resource custody, compatibility and remaining travel/thermal limits.
- [Generator checks](../tests/world-generation.test.js), [environment checks](../tests/procedural-environment.test.js), [new-world/save checks](../tests/procedural-maps.test.js): deterministic layouts, finite environment and genuine schema75 preservation.
- [Satellite module checks](../tests/satellites.test.js), [staffed integration checks](../tests/satellite-integration.test.js), [atlas checks](../tests/planetary-atlas.test.js): paid completion/refunds, shared player/agent commands, saves/recordings and read-only survey/UI behavior. The staffed launch fixture explicitly supplies one recovered cell.

New colonies default to region3 with a 48 × 48 home grid and 32 × 32 remote grids. `createGame(seed, {regionSchema: 1})` and regionSchema2 retain earlier generator catalogs for reproducibility. Loaded region1/2 maps retain their dimensions and physical contents. Save76 accepts canonical stored catalogs; observation/recording10 adds planet entities. Planet/sector selection is transient UI state; satellite completion is persisted. New survey sectors do not become simulated sites or travel destinations.

## Durable browser colony storage

- [Browser adapter](../src/browser-storage.js): asynchronous IndexedDB startup, deferred legacy migration, ordered writes, commit completion and protected failures.
- [Storage rules](browser-storage.md): player behavior, API, compatibility and lifecycle limits.
- [Core checks](../tests/browser-storage.test.js): primary/legacy selection, corrupt or denied storage, queue ordering, atomic aborts and explicit replacement.
- [App-handler checks](../tests/browser-storage-ui.test.js): success timing, stale completions, paused imports, failed replacement exports and coalesced lifecycle writes. [Deck UI](../tests/deck-ui.test.js) awaits actual save completion.

## Surveyed-sector destinations and local wildlife

- [Sector registry](../src/sector-sites.js): canonical cached definitions/routes, original-landing resolution and strict optional save records. Region readers merge those records with the unchanged base catalog.
- [Sector factory](../src/sector-generation.js): detached site and native animal initialization; finite pools once, empty infrastructure and no mutation of old owners.
- [Sector readiness](../src/sector-travel.js): pure survey/route/shuttle checks and first-landing kit cost. Simulation publishes a prepared site only after crew and projected-save admission; preflight delivers and consumes the kit at arrival.
- [Sector rules](sector-travel.md), [registry checks](../tests/sector-sites.test.js), [factory checks](../tests/sector-generation.test.js), [travel checks](../tests/sector-travel.test.js), [storage guards](../tests/sector-storage.test.js), [atlas controls](../tests/sector-travel-ui.test.js).
- [Site-local animals](../tests/site-animals.test.js) and [observations/panels](../tests/site-animal-observations.test.js): independent same-coordinate sites/floors, finite food/medicine/products, physical carriers, births, carcass ownership and pure observation11.
