# Changelog

SPACEFORTRESS is an early playable colony simulator. Release entries describe completed changes within their stated scope; historical notes retain the verification limits of their original checkpoints.

## v0.1.16 — 2026-12-15

Checkpoints 103–181 connect mining, construction and home life support to repeated shuttle flights. In the [Relay K-07 challenge](docs/relay-supply.md), seven founders must deliver 30 units in an 18-unit shuttle while keeping their own habitat breathable for two nights.

### Build and inspect from the map

- The colony and elements lab have new [SVG artwork](ASSET_SOURCES.md). Search buildings by purpose, jump to a section of a long inspection and use the [keyboard cursor](README.md#controls) to move through all six neighboring hexes. Interrupted taps cancel the order.
- Designate [areas or repeated extraction jobs](docs/extraction-orders.md). Give several seams the same [stock target](docs/extraction-stock.md) and choose which to mine first. Follow [ore composition](docs/ore-composition.md) through hauling and refining, filter depot deliveries and compare tools on a specific deposit.
- Experiment with formulas and thermal cycles in the [fictional periodic chart](docs/mineral-laws.md). In the colony, repeated heating and cooling can damage installed floors, walls and doors. Repairs need real supplies.
- Queue [construction plans](docs/construction-plans.md) with their required floors. Pending work can request [ore](docs/construction-extraction.md), [refined goods](docs/construction-production.md) and [imports](docs/construction-imports.md). Haulers can [help other workers](docs/job-supplies.md), collect [finished output](docs/construction-output.md) and [move and hold bulk resources](docs/resource-relocation.md).

### Keep the colony supplied

- Crew have persistent [species and dietary needs](docs/crew-physiology.md). They drink available water and can receive [water at bedside](docs/hydration.md). Assign [bunks](docs/housing.md) and [shifts](docs/crew-shifts.md). Habitat checks account for what residents can actually reach.
- Automate [crop tending](docs/cultivation-orders.md), [mill grain](docs/grain-milling.md), [cut lichen for fertilizer](docs/nutrient-recycling.md#cutting-lichen) and build [traps for tibbles](docs/food-and-ecology.md#depot-pest-control). Protect food, water and air with [depot reserves](docs/depot-reserves.md).
- [Recover water from waste](docs/water-recovery.md) or process mined ice. Ice processors can store spare heat and [melt a prepared batch](docs/water-supply.md#automatic-heating) while the operator works elsewhere. A worker still finishes the batch. Production can [refill specific depots and supply life support](docs/workshop-supplies.md).
- New frontier planets have [local daylight](docs/planetary-daylight.md) and [seasonal temperatures](docs/planet-seasons.md). Schedule [daylight work and automatic standby](docs/power-networks.md), regulate [reactor charging](docs/reactor-reserve.md), seal pressure doors after crossings and [meter fresh breathing mix](docs/atmosphere.md#meter-breathing-mix).

### Supply and revisit distant sites

- [Supply runs](docs/supply-runs.md) can collect remote goods, carry return freight and pause for construction. [Standing orders](docs/standing-supplies.md) can protect home reserves against flight costs. Loading teams and [home workshops](docs/dispatch-production.md) can prepare the next shipment while the shuttle is away.
- Budget [flight air and suit refills](docs/expedition-logistics.md), check [destination power](docs/power-networks.md#destination-power) through the night and plan a [two-crew cabin](docs/construction-plans.md#two-crew-cabin) with [external gas supply](docs/gas-networks.md#external-gas-supply). Crews can shelter during debris passes while the construction deadline continues.
- A [supplied planetary expedition](docs/external-base-loop.md) mined, refined, expanded, exported goods and revisited its base. In a separate [two-night challenge run](docs/verification-status.md#relay-k-07-through-two-nights), two automatic trips filled the unoccupied wreck dock's target. Four water remained in the home depot. [Ice processing during a flight](docs/verification-status.md#ice-heating-during-a-supply-flight) delivered two water in another run. Long-term water replacement and sustained occupation remain open.

### Saves and recordings

Colony saves use schema **161** and [observations and recordings](docs/simulation-interface.md) use **108**. The default region and separate elements lab each stay at schema **3**. The challenge generator uses region **2** for its reproducible opening. Export a backup before upgrading or importing another colony.

## v0.1.15 — 2026-12-01

Combines checkpoints 83–102 since v0.1.14: physical cargo heat, merchant trade and exports, direct travel and a persistent chronicle, remote supply orders, production and crew policies, depot sorting and holds, and exact item movement and reclamation.

### Physical items and storage

- Move one chosen physical tool or keepsake from public stock to a selected same-site cell, including installed upper floors. Native crew hauling preserves its identity and ownership; arrival enables its pickup hold. Cancellation preserves the actual source, staged or carried goods. Save101/observation35 add strict relocation jobs, shared `item.relocate` controls and typed lifecycle events. Genuine schema100 continuation and a bounded ordinary paid-colony lifecycle are covered. [Move and hold](docs/item-relocation.md), [verification](docs/verification-status.md).

- Select one exact alloy or composite tool for a single workshop reclamation batch. The pending order requests that identity without exclusively reserving public stock, so it waits if another consumer takes the item. Native hauling, source policies and start conditions apply. Cancelling pending demand preserves owned input or cargo; once committed, the batch retains the actual tool and recipe through future-order changes and consumes it once. Save102/observation36 add strict optional selection, shared `item.reclaim` and `production.reclaim_cancel` controls, owner/stage observations and named transitions. Genuine schema101 continuation and a bounded ordinary paid-colony lifecycle are covered. [Exact-tool reclamation](docs/item-reclamation.md), [verification](docs/verification-status.md).

- Save100/observation34 add an optional pickup hold to each physical tool or keepsake. Public-source selectors and pickup rechecks use actual identities across hauling, construction, salvage and personal collection. Already carried, equipped, paid and delivered supplies continue; released or spilled items retain their flag. Existing collapsed lists expose the shared `item.hold` action and typed observations. [Rules](docs/item-holds.md), [verification](docs/verification-status.md).

- Save99/observation33 add two workshop recipes that permanently consume one supplied tool of the selected material. Alloy tools return one alloy; composite tools return one alloy and one component. Actual item selection, source holds, supply routes, committed ownership and finite output delivery share existing production rules. Batch and continuous orders are supported; stock targets are rejected. A typed `tool.reclaimed` event records the original identity and recovery. Genuine schema98 continuation is covered. [Rules](docs/tool-reclamation.md), [verification](docs/verification-status.md).

- Save98/observation32 add optional resource holds per depot. Shared availability, direct expenses, hauling, personal meals, suit refill and equipment pickup enforce the same source rule. Applying a hold releases uncollected promises while preserving supplies already owned by paid jobs, carriers and machines; deliveries and refunds remain legal. The collapsed inspector shares controls with local agents. Genuine schema97 food and item rules migrate with exact continuation. [Rules](docs/depot-holds.md), [verification](docs/verification-status.md).

- Save97/observation31 add optional raw/prepared, ingredient/recipe, meal-quality and freshness delivery rules. Hauling and reservation queries select the same actual aging portions; personal meals cannot consume portions promised by a selective claim. Existing food remains usable, while rejected portions can move to an accepting depot and carried meals retain native rerouting. The collapsed inspector shares its Apply/Clear actions with local agents. Strict original-save validation and genuine schema96 continuation are covered. [Rules](docs/depot-food-filters.md), [verification](docs/verification-status.md).

- Sort depot deliveries by tool kind, material, quality and wear, or keepsake style and quality. Haulers select actual matching identities, recheck changed claims and preserve carried goods through native rerouting. Existing stock and reserved work remain usable. Save96/observation30 add strict optional rules and typed diagnostics. [Depot item sorting](docs/depot-item-filters.md)

### Production and crew

- Mark preferred or avoided crew routes in existing areas. Weighted choices retain physical walking, finite cargo, airlock permissions and return-time estimates; autonomous animals keep their native routing. Save95/observation29 preserve optional traffic fields and expose typed actions and per-cell diagnostics. [Traffic preferences](docs/crew-areas.md#traffic-preferences)

- Designate named hex work areas and shelter cells in the Crew drawer. Assign routine work destinations without fencing off supply routes or survival needs. Shelter calls walk crew to currently safe cells, preserve priority care/travel and set ordinary cargo down with its real ownership. Save94/observation28 retain optional assignments, strict references and typed transitions. [Crew areas](docs/crew-areas.md)

- Add resource thresholds to staffed work orders in a collapsed Start conditions panel. Every rule must pass before new input demand or batch commitment; carried deliveries and paid batches continue. Counts follow physical supplies across storage, hauling and waiting inputs. Save93/observation27 retain strict optional rules and structured admission records. [Conditions](docs/production-conditions.md)

- Choose workshop input depots or dock stores and output depots in a collapsed Supply routes panel. Empty selections hold new pickups; changing links releases affected uncollected claims while carried deliveries continue. Save92/observation26 preserve explicit floor addresses, missing stores and structured events. [Supply routes](docs/production-links.md)

### Trade, travel and remote supplies

- Configure standing supply targets, selected crews, home reserves and assessment intervals for known remote sites. Orders share the shuttle, preserve current trips when paused or removed, and disable themselves after interrupted trips. Automatic dispatch waits for reachable departure supplies. Save91/observation25 add policy state and stock previews; the native two-completed-trip acceptance remains open. [Standing supplies](docs/standing-supplies.md)

- Order a finite supply delivery to an existing remote dock and have the selected crew return home through normal loading, paid preparation, travel and unloading. Progress survives saves; interruptions preserve physical cargo and manual control. Save90 and observation24 add strict order state and typed transitions. [Supply runs](docs/supply-runs.md)

- Export provisions, ore and ice through ordinary payment hauling and exchange work. New merchants bring a finite alloy payout reserve; food keeps aging until delivery, and receipts preserve its composition or exported ice heat. Save89/observation23 retain older visitors without adding cargo. [Trading](docs/trade.md)

- Keep a persistent world chronicle in the Log drawer. Filter linked discoveries, arrivals, first settlements, recruitment, recognized deaths and trade. Save88/observation22 retain 256 recent entries plus durable totals, first visits and death identities, independently of optional training recording. Older colonies acquire no invented past. [World chronicle](docs/world-chronicle.md)

- Travel directly between known remote sites with selected passengers, physical boarding and finite onboard supplies. Keep a home-return reserve, preserve freight and settlements, cancel pending boarding or recall mid-flight. Save87 and observation21 add route state, destination readiness and typed travel records. [Direct travel](docs/direct-travel.md)

- Contact a Tether Exchange merchant, reserve alloy payment, and have crew complete an exchange at the home pad. Visitors carry finite components and power cells. Successful deliveries improve future prices and persist in faction history. A collapsed Trading panel shows offers, pending work and the visit window. [Trading](docs/trade.md)

### Cargo heat

- Breathing mix carries its temperature from the atmosphere processor through storage, freight and life support. Suit oxygen keeps the heat it received during refill. Releasing it into a room uses that temperature when predicting pressure. Inspect cargo or open a crew member’s Emergency oxygen panel to see its temperature. [Gas heat](docs/gas-heat.md#packaged-breathing-mix-and-suit-oxygen)

- Mined ice now starts at the local extraction temperature and retains its heat in storage and freight. The ice processor uses paid electricity to warm and melt its batch before delivering liquid water at 0 °C. Interrupted batches keep their heat. Save84 and observation/recording18 include ice temperatures, phase and processing energy. [Ice and water supply](docs/water-supply.md)

- Packaged water retains its energy through bilge recovery, plumbing deliveries, hauling, storage, freight and unpacking. Cold or mixed-phase packets keep their share of the ice when split. Physical inventory inspectors show the water temperature and phase.
- Colony save schema 83 preserves valid older colonies with ordinary packaged stock at 20 °C. Observation/recording 17 exposes energy by physical inventory and records the energy carried by water shipments. [Water heat](docs/water-heat.md)

### Compatibility and verification

The release uses colony save schema **102**, region **3** and observation/recording **36**; the independent elements laboratory remains schema **3**. Migrations preserve existing valid hex worlds, physical supplies and item identities. Gameplay actions remain shared between the player interface and local agents, with structured observations and named events; optional recordings stay local and do not alter simulation state.

Focused checks, genuine older-save continuations, paused interface reviews and bounded supplied journeys cover their stated increments. Standing supplies have one verified automatic trip; two completed automatic trips, full stock-target fulfillment and sustained habitation remain open. These results do not establish full-game completion. Release CI and deployment results are recorded separately in the [release record](https://github.com/Jaredcastorena/spacefortress/releases/tag/v0.1.15); see [verification scopes](docs/verification-status.md) for preserved limits.

## v0.1.14 — 2026-11-17

- Freezing water now takes up extra space in rigid pipes. Open routes can relieve a crowded pipe. A burst pipe leaks liquid and leaves frozen contents in place until they thaw. Airlock inspectors identify the room and breathing limit when air quality holds a door shut.
- Add finite paid gas compression to pumps, vents and extractors. Useful work is limited to 65% of actual paid allocation and heats receiving gas; the remaining allocation heats the drive's actual room or is explicitly exported to space. Vents include the whole paid heat allocation in their pressure target. Save82 adds strict cumulative work ledgers and neutral older-save migration; observation16 adds named events and compression labels. Focused follow-ups resolved all 50 initial compatibility failures. The model uses normalized game units. [Rules and limits](docs/gas-compression.md).
- Add water vapor, finite evaporation/condensation and vacuum cooling, retained gas-node liquid/ice and humidity diagnostics. Save81 preserves older physical quantities and energy through neutral migration; observation15 exposes phase owners and transitions. Focused checks and targeted repairs resolved all 121 original compatibility failures at that checkpoint. [Rules](docs/water-vapor.md) and [verification scope](docs/verification-status.md).

- Add finite water freezing/thawing, liquid-only flows and consumption, frozen-source diagnostics, icy map surfaces and phase events. Save80 retains previous water mass/energy; observation14 adds phase quantities. Vapor follows in save81; packaged thermal histories remain unfinished.

- Add finite water heat to floor liquid, pipes and reservoirs, conservative parcel transfers and bounded room/exterior exchange. Water inspectors show temperature; recorded transfers include carried heat.
- Colony save79 migrates previously untracked water to an explicit baseline while preserving existing physical state and room temperatures. Observation/recording13 adds water thermal diagnostics. Freezing and vapor follow in save80/81; packaged water temperatures remain unfinished.

<details>
<summary>v0.1.13 — 2026-10-31</summary>

## v0.1.13 — 2026-10-31

This release combines the updates since v0.1.12. The colony format is schema78, new worlds use region3, and observations/recordings use schema12. The independent elements laboratory remains schema3.

- Expand new colonies to a 48 × 48 home map and 32 × 32 starting remote maps while preserving their established landing cores. Seeded lichen plains, fungal groves, sunberry scrub, ice barrens and water basins contain living plant patches, native wildlife, finite ore/ice and finite pools. Exterior temperature offsets affect exposure, growth and room heat transfer; natural basins retain only their finite water.
- Add supplied survey-satellite launch: 6 alloy, 2 components, 1 recovered power cell, 2 fuel and 16 engineering work at an eligible shuttle or settled dock. Ordinary reservation, hauling, work and cancellation preserve material custody; only completion unlocks the planet atlas.
- Add a collapsed, keyboard-accessible planetary sector atlas using the same generator as local terrain. Visited landings show live resources, life, water and temperature; prepared and unvisited sectors show labelled initial estimates. Inspecting a sector creates no physical map. Extend local pan, zoom and viewport culling for larger grids.
- Add supplied expeditions to surveyed sectors through `expedition.surveyed`. Preparation creates a persistent 48 × 48 destination; first arrival consumes 6 alloy and 2 components to deploy an empty dock. Cancelled plans retain prepared terrain. Construction, depletion and living populations persist through return visits and reloads. Journeys still begin and end at the home colony.
- Scope wildlife grazing, post assignments, feeding, harvesting, medicine, breeding, escorts, carcass work and trap bait to the actual site and floor. Preserve existing identities, global limits and finite local supplies.
- Preserve older region1/2 maps without regeneration or free supplies. Optional satellite and sector records retain paid unlocks and prepared destinations. Sector admission checks projected UTF8 save size against the 16,000,000-byte ceiling with 1,000,000 bytes reserved for growth, plus the existing 100-record wildlife bound.
- Store browser colonies in IndexedDB with ordered transactional writes. Load legacy localStorage saves when no primary save exists, copy them on the first successful save and retain the old copy. Save/import success waits for storage completion; invalid or inaccessible primary saves remain protected, failed replacements keep the active colony exportable, and overlapping imports cannot replace newer state.
- Couple room pressure and oxygen partial pressure to absolute temperature across breathing, flow, life support, gas devices, suits, airlocks, fire and reactor cooling. Batch automatic supply requests by useful recipe deficits while retaining incoming claims, priorities, carry limits and finite partial supplies.
- Carry finite gas heat through room flow, pipes, tanks, pumps, risers, vents, exhaust, leaks, dismantling and suit boundaries. Node pressure and airlock forecasts use actual temperature; enclosed partition pipes exchange with adjacent rooms. Old-save migration preserves gas quantities, structural heat and room temperatures with explicit gas-energy baselines.
- Route finite power through actual contacts, including charging and battery backfeed. Configurable 4/8/16/32 kW breakers trip after three overloaded ticks, with condition-adjusted thresholds and combined wet-fault protection. Replanning settles before energy, fuel and fault effects commit; diagnostics distinguish planned from delivered flow.
- Add disposable fuse boxes with immediate overload opening and supplied cartridge replacement. Structure repair preserves spent fuses; replacement consumes delivered alloy and work, preserves box damage and leaves the switch open. Dismantling excludes spent-cartridge salvage.
- Add player-initiated recruitment, accept/decline, an independent ferry and actual-pad arrival with bounded holding and diversion. Newcomers bring no stock and join existing food, work, housing, relationships and care systems. Preserve older founders and support up to 64 retained crew records.
- Add per-resource depot delivery limits through a collapsed editor and shared `depot.limit` action. Haulers count stored, reserved and incoming goods. Lowering a cap preserves supplies and refunds; cargo already in hand can reroute.
- Make two or more living surface bristlebacks fall silent for the 90 seconds before a debris forecast names its tile. Calls, inspection and events agree, and losing the herd ends the warning immediately. Forecasts, impacts and repair costs are unchanged.
- Install a stored power cell into a surface battery, including an upper floor, through paid hauling work. The bank receives 100 kJ only on completion; cancellation or a bank that cannot accept the cell returns it.
- Add a staffed fuel synthesizer: one recovered solar cell and two delivered water produce two fuel through 40 work with 6 kW, safe air, 5–40 °C and a Production 2 operator. Shared construction, hauling, batch/stock controls, maintenance, artwork and events expose the physical costs and output.
- Extend shared actions and observations with stable planets, canonical destination metadata, local animal targets and thermal diagnostics. Save migrations preserve valid older hex colonies without starter grants; square schemas1–39 remain unsupported.

Verification covers focused mechanics, migrations, finite custody, saved continuation, browser storage and bounded supplied journeys. It does not establish the complete fresh-colony satellite-acquisition chain or sustained habitation. At that release, direct remote travel, inter-site animal transport, broader discovery/history, water temperature and phases, compression work and packaged-cargo thermal histories remained unfinished; v0.1.14 supersedes those water and compression limits. No new runtime dependency is required.

</details>

<details>
<summary>v0.1.12 — 2026-10-29</summary>

## v0.1.12 — 2026-10-29

- Generate three planets and eight physical sites in new colonies. Group frontier landings and derelicts under stable planet identities, with finite resources, distinct hazards and canonical home-origin routes.
- Add planet-level map selection, grouped collapsible destination controls, planet-specific surveys and safe transit rendering when another planet is being viewed.
- Add save schema68/region schema2 while preserving existing schema1 four- and six-site worlds exactly. Validate membership, routes and metadata without repairing or regenerating state.
- Extend native supplied extraction, construction, return and persistent-revisit checks to all four generated sites; verify independent resident work, genuine schema67 migration and view-only hierarchy behavior.

- Add alloy/composite engineering kits for paid construction, dismantling and maintenance, sharing existing materials, quality, finite wear, physical equipment ownership and supplied repair.
- Generalize tool capabilities and inspection while retaining mining behavior and one tool slot per crew member. Add equipment type and work kind to craft, use and repair records.
- Distinguish tool family and material in production stock forecasts; committed repairs count the actual preserved item instead of the selected future recipe.
- Add schema67 with genuine schema66 migration and rejection of premature engineering-item or recipe ownership in older saves. No new resources or dependencies.

</details>

<details>
<summary>v0.1.11 — 2026-10-29</summary>

## v0.1.11 — 2026-10-29

- Add shared alloy/composite definitions for existing tools and paid habitat floor, hull wall and pressure door construction. Preserve independent floor and structure materials through construction, repair and dismantling.
- Apply material conductivity to solid boundaries and finite heat transfer between stacked compartments. Open doors, damaged gaps and stair openings retain their existing transfer paths; composite resistance affects walls/doors without reducing cable or pipe damage.
- Add a collapsed material selector, updated costs, composite map colors, layer inspection and material-aware repair supplies. Player and agent commands share optional material selection and typed installation/removal events.
- Add save schema66 with strict material ownership and paid-job validation. Migrate prior valid hex saves without granting resources; implicit alloy preserves existing parts and tool behavior.
- Cover native paid construction, delivery, cancellation, repairs, removal, upper-floor work, heat conservation and genuine schema65 migration. General equipment materials and floor collapse remain unfinished.

</details>

<details>
<summary>v0.1.10 — 2026-10-29</summary>

## v0.1.10 — 2026-10-29

- Generate a resource outcrop and a derelict for each new seed, with finite deposits, distinct layouts, paid routes, debris exposure and stable planetary/site identities.
- Add dynamic region navigation, initial surveys, player/agent destination catalogs and route identities in expedition events. Preserve construction, depletion and occupants between visits.
- Support independent generated-site resident rosters, local work, construction and habitat admission through the existing systems.
- Add save schema65. Existing valid hex saves retain their four original sites and physical state; generated metadata and resident ownership are strictly validated.


- Apply crew fire exposure on the occupied floor. A fire below no longer injures a stacked upstairs crew member, and an upstairs fire is no longer missed.
- Resolve wreck-debris shelter and docked-shuttle protection by full position; an upper room can shelter crew above empty space, while a terminal below cannot grant upstairs immunity.
- Add actual-floor targets to crew/animal fire exposure events and correct wreck-debris event targets. These hazard fixes retain observation9; the region additions advance saves to schema65.

</details>

<details>
<summary>v0.1.9 — 2026-10-29</summary>

## v0.1.9 — 2026-10-29

- Add a supplied tool workshop with alloy/composite mining tools and repair recipes. Material and quality affect mining speed; condition wears only during actual work, and broken tools retain baseline hand mining.
- Add routed crew pickup, exclusive claims, cancellation, actual-floor release, separate tool/keepsake slots and condition inspection through shared player/agent controls. Physical tool identities survive hauling, freight and repair.
- Persist tools, committed workshop batches and pending pickups in save schema64. Preserve earlier valid hex saves; reject malformed or duplicate tool ownership. Add named craft, pickup, wear, breakage and repair events.

- Keep personal items on their owner’s actual floor during release or death. Missing release locations preserve the item and collection policy; existing stair pickup, hauling and saves retain identity.
- Use shared full-floor tile IDs for item and split-meal ownership observations, personal pickup/release events and meal preparation. Ground IDs and save/recording schemas remain unchanged.

- Spread mature fires through open or damaged stair hatches to nearby combustible fittings. Preserve oxygen/wetness checks, horizontal priority, one ignition per interval and next-tick burning. Intact closed hatches and solid ceilings contain flames.
- Label cross-floor ignitions with `cause: stair_spread`, the parent fire and connection ID. Explain hatch containment in the existing stair and fire inspectors; save schema63 and observation9 remain unchanged.

</details>

<details>
<summary>v0.1.8 — 2026-10-29</summary>

## v0.1.8 — 2026-10-29

- Add recoverable impact ore: three units per strike, a twelve-unit reserve cap, explicit loose overflow and loss in empty space. Preserve ice reserves and the structure beneath recovered debris.
- Unify finite reserve, terrain and salvage extraction; enable floor-targeted Mining and cancel stale orders before they can create material. Pause construction when incoming ore obstructs its target, preserving staged inputs.
- Add extraction observations, impact/depletion events, floor labels and reserve rendering. Empty planter observations now expose cultivation readiness. Schema63 preserves genuine in-flight62 state and rejects legacy claims for impact ore or upper mining.

- Add paid planter beds on habitat floors and enable upper planting, watering and gathering through shared physical work. Preserve food age, actual-floor reservations, cancellation custody and typed event identities.
- Let beds absorb finite floor water and return retained moisture when destroyed or dismantled. Sunberries respect overhead terrain/structures through the shared solar exposure model.
- Make plant controls and crop rendering follow the selected floor. Save schema62 preserves genuine schema61 gathering; older schemas reject newly supported planters and upper plant jobs.

</details>

<details>
<summary>v0.1.7 — 2026-10-28</summary>

## v0.1.7 — 2026-10-28

- Enable paid upper-floor airlock controllers and floor-aware configuration, requests, pause/resume, cancellation, release and unbinding. Preserve ground defaults and stable ground IDs.
- Carry crew, rescue parties, cargo, ownership and saved pressure cycles through upper-floor airlocks and declared stair approaches. Player inspection and structured events use the actual floor.
- Check exposed-walkway pressure before opening the outer door and reject stair or gas-riser bypasses around the controlled chamber.
- Enable manual and automatic upper-floor fire suppression with two delivered water, and automatic repair/service with one delivered alloy. Preserve stair routing, engineering duties, cancellation custody and exact-floor events.
- Identify the actual floor in fire inspection and damage/service messages.
- Save schema61 migrates validated hex schemas40–60. Genuine schema59 airlock and schema60 fire fixtures preserve physical state; older schemas cannot claim the new job types.

</details>

<details>
<summary>v0.1.6 — 2026-10-28</summary>

## v0.1.6 — 2026-10-28

- Block solar generation beneath upper terrain or intact structures. Identify the nearest blocking floor in player inspection and structured observations.
- Record solar availability changes without generating energy during inspection, validation or power refresh. Preserve damage and night restrictions, and retain isolated generation/curtailment accounting when a cable is disabled or broken.
- Migrate validated hex saves40–58 to schema59, checking historical power totals before applying the new sunlight rules. Preserve stored energy, resources and cumulative accounting.

- Allow animals and handler escorts to use stairs and upper-floor pastures. Preserve floor ownership through supplied care, collection, medicine, slaughter, carcass processing and disposal.
- Admit births on clear constructed floors and prevent stair dismantling from stranding upstairs animals.
- Add floor arguments and labels to animal assignment, escort and butchery controls. Save schema58 migrates genuine schema57 without changing existing physical state.

</details>

<details>
<summary>v0.1.5 — 2026-10-27</summary>

## v0.1.5 — 2026-10-27

- Connect adjacent floors with paid power, gas and water risers. Endpoint cables/pipes own the finite contents; independent isolation, shared damage, supplied repair and dismantling preserve them.
- Save schema57 migrates validated hex schemas40–56 and records utility endpoint ownership and maintenance jobs.

- Stair repairs now use one delivered alloy and eight work to restore the shared connection condition. Dismantling uses one alloy and twelve work to seal the opening, returns three alloy, and retains both floors. It reserves both landings and rechecks occupancy and a usable alternate route for upstairs crew before completion. Blocked work retains its materials; cancellation preserves custody. Damage at either landing affects the same connection, and exposed upper landings participate in debris forecasts. Both inspectors show the shared job; broken routes have a map warning. Schema56 validates connection-owned work and full-position source reservations; genuine55 saves migrate without changing physical state.

- A compact floor menu and Page Up / Page Down now select installed floors. Map picking, tile inspection, build orders and equipment controls retain the selected floor. Crew selection follows the crew member’s floor; stair landings have artwork and shared hatch controls. Floor changes invalidate held map clicks and stale inspector actions. Warnings and maintenance links navigate to the correct floor; resource and power totals are labeled as all-floor summaries. Viewing a floor does not change simulation state. Save schema55, observation9 and package0.1.4 remain unchanged; this is a local update.

- Paid stair jobs reserve and carry six alloy plus one component, then create an empty upper grid and its landing. Upper floor extension requires paid material, a reachable builder and support immediately below. Schema55 admits up to eight contiguous declared floors, validates link/landing ownership and named references, and migrates genuine schema54 without changing physical state. Remaining vertical systems are pending. Cancellation preserves existing material custody and creates no deck. The renderer filters tiles, actors, work, overlays and impacts to the selected floor. The package was still at v0.1.4 when this checkpoint was recorded.

- job.order now accepts explicit deck targets for basic construction, repair, service and dismantling. Crew can walk horizontally on declared floors; reservations, assignment, delivery, completion, cancellation and boundary occupancy use full positions. Ground calls remain compatible. Other upper work types and upper airlock-controller construction reject explicitly; paid stairs and schema55 now enable connected floors and saves; floor selection is now available locally.

- Eleven colony controls now accept optional z, bringing the converted shared controls to27. Recipe selection, production pause/order/priority, depot policy, room purpose, housing and gates target their actual floor. Work cancellation, haul claims, occupants and home-comfort readings preserve that ownership; committed recipe materials stay physical. Save54/observation9 remain unchanged; upper staffed work remains gated.

- Sixteen gas, water, power, reactor and climate controls now accept optional z through the shared player/agent dispatcher. Underlying setters and events retain the selected deck; invalid floors reject before mutation. Existing ground calls and safety protections remain compatible. Save54 and observation9 are unchanged.

- Pasture topology, mating, birth occupancy, grazing, tibble feeding and trap capture/payment retain their actual deck. Observation/recording9 gives pasture regions z and full-position cells; upper plant and pasture IDs are distinct while ground IDs remain unchanged. Save54 is unchanged; upper movement remains gated.

- Save54 adds explicit room-purpose anchor decks; observation/recording8 includes these anchors and outpost dock z. Room summaries, waste exposure, comfort, shelter choices and outpost identities no longer alias overlapping floors. All217 affected checks pass, including five new migration/isolation cases. Shared commands and movement remain restricted to the landing deck.

- Save53 and observation/recording7 retain deck coordinates in debris forecasts and damage history. Fire spread, reactor cooling and debris impacts now resolve the actual deck. Damage history and debris forecasts retain z; unsupported upper-deck fire and service requests report a block instead of issuing work downstairs. Hex schemas40–52 migrate without resetting physical state; additional playable decks remain pending.

- Gas and water ports, passive flow, leaks and floor spills retain deck positions. Plumbing dismantling requires recovery on the same deck. Gas room IDs match observations, and parsing a nonzero tile ID cannot attach an unrelated ground airlock owner to a transfer. Ground saves and transfer rules remain unchanged; vertical fluid connections are still pending.

- Electrical networks and breaker ports retain their deck. Stacked loads cannot draw from another floor, wet faults isolate the correct branch, and initial cable commissioning routes each floor independently. Ground save IDs remain unchanged; nonzero tile/circuit diagnostic IDs are distinct. Paid stairs and cable risers now provide explicit connections between playable floors.

- Save52 adds explicit room decks. Gas, smoke and thermal remapping preserve the correct room when floors overlap; horizontal flow, breathing and equipment heating use actual deck coordinates. Observation/recording6 exposes room ownership. This does not yet enable additional playable floors or vertical fluid/utility connections.

- Save51 preserves full airlock positions for equipment, chamber cells, owned nodes and traveler destinations. Old saves retain in-progress cycles, gas, power, doors and queues. Observation/recording5 exposes the changed shapes. Player setup controls remain unchanged; connected decks still require environment and command work.

- Made inventory availability, pickup/delivery claims and depot capacity distinguish deck positions. Food projection reads the destination galley on the correct deck; construction, machine and plumbing queries retain tile coordinates. Legacy pairs and material-source records without z mean ground, never the viewed or carrier deck. Five new accounting cases and94 existing cases pass after repairing one fixture syntax error. Saved shipment shapes, movement and telemetry IDs are unchanged.

- Converted automatic and manual airlock route plans and crew traversal queries to explicit positions. Walking/crossing segments retain deck coordinates; existing saved controller destinations remain ground pairs at a named boundary. Five pre-change route examples keep identical paths/costs, and all 96 affected checks pass once. Controller persistence and inventory destination conversion remain pending.

- Added explicit horizontal pathfinding for declared decks, with position-based crew and species-specific animal access. Existing pair-based paths and airlock plans remain tied to deck zero; they refuse unsupported actor levels. Shared movement guards reject invalid, foreign or unsupported deck destinations before changing state. All 163 affected checks pass; an eight-tick fresh-colony comparison is byte-identical. Cross-deck traversal and the remaining location callers are still pending.

- Added explicit deck-zero state and save schema47 migration from hex schemas40–46. Tiles, crew, jobs and creatures retain their locations, including livestock births and animal-leading jobs. Migration preserves the full prior physical state and rejects unsupported deck coordinates or links. Shared spatial addressing supports future levels; nested references, movement, physics, observations and stairs still need conversion before a second deck can be played. Migration checks include a genuine synthetic schema46 fixture captured before the change.

- Added a reusable offline habitat-waste containment helper through normal freight controls. Seven synthetic checks cover finite pickup, first-stop limits, conflicting work, bounded sanitation injury and save/recording parity. Containment leaves pending freight and medical recovery explicit; the browser runtime and save format are unchanged.

- Ordinary hauling now records `inventory.transferred` with the carrier, exact source/destination slots and quantities actually moved. Partial deliveries and setdowns preserve item identities; sanitary output is labeled correctly. Five new transfer cases and 48 existing industry, recording and possession cases pass across the focused gate and affected fixture repairs. Simulation rules, saves and dependencies are unchanged.

- Added an offline paid night/day recovery helper with six focused checks. It finishes native delivery, preserves finite night standby and supports exact daytime continuation while crew recover naturally. The paid colony delivered ten air, retained its first off-duty fatigue stop, then recovered from tick 1565 to 1620 in 55 ticks and nine commands. Seven crew are healthy/home, battery charge is 120, the empty chamber is thermally safe and farm/scrubber/balanced routines are restored. Independent physical balances and recording reconstruction pass. Ongoing night conditioning and ordinary cargo endurance remain pending.

- Added an offline one-batch air-production callable/CLI using shared production, hauling and crew controls. Six focused mechanics cases cover finite water payment, physical delivery, owned vacuum chambers, exhausted orders, first stops and recording exports. An actual 30-tick continuation produced ten air but reached its cap before delivery: six carried, four at the processor, seven healthy/home and battery 14. Paid work and temporary routines remain preserved for power-aware continuation; night endurance is pending. Browser runtime, saves and dependencies are unchanged.

- Added a fixed-resource repeated supply-tank cargo check. Native hauling carries four air units through the airlock to its exterior tank, followed by two complete alloy roundtrips through shared commands. The seven crew return healthy with original settings restored at tick 220; recorded gas species, material custody and energy reconcile. Full-night operation and ordinary paid installation remain unverified.

- Bound airlocks now accept a gas supply tank in the reservoir role. Normal hauling delivers finite breathing mix; loading preserves enough free space to recover chamber gas, including smoke. Idle queues and requests paused for empty supply can replenish, while active cycles, disabled controllers and invalid ownership cannot. Shared safety gates control admission. Focused loading/admission checks and distinct integration checks pass; sustained operation remains unverified.

- Airlocks now reseal and rematch pressure when normal suit refilling changes chamber pressure during release. Correction requires the entire party inside and both doorways clear; existing finite gas, power and passage checks remain. Added full-tick drift and obstruction regressions plus two synthetic cargo roundtrips through shared commands. The seven crew return healthy with the same alloy parcel and restored settings; ordinary colony passage and sustained operation remain unverified.

- Fixed airlock refill prediction rejecting finite usable gas by checking only the lower edge of the pressure tolerance. Prediction now uses the same rounded habitat target as the vent, capped by actual available gas. Minimum-supply, recovery-space and live safety checks remain. Forty-nine relevant airlock checks pass; the stopped colony save reloads exactly without advancing time.

- Ordinary airlock verification now includes sixteen paid replacement-air batches and a healthy crew return. A later debris strike damaged the chamber wall before gas recovery began; the preserved failure retains safe habitat air and uninjured crew. A later paid wall repair completed, but its return trial exhausted packaged air with one engineer still in the chamber. Commissioning and parcel travel remain pending.

- Added an offline Node construction example with a callable interface, compact CLI output and optional canonical save export. It pays for 22 placements through shared mining, hauling, production and construction commands. One recorded integration run reached construction at tick 407 with all seven crew uninjured; the construction and CLI argument cases passed 2/2. Commissioning and travel remain unfinished.

- Added finite manual suit oxygen release into the actor's current sealed room. The collapsed crew control and `crew.suit.release` agent action share strict integer/reserve/capacity validation. Gas moves from suit to room, updates the existing ingress ledger and emits typed `crew.suit.released` ownership records. Detached `derived.suitRelease` reports current limits. Twenty-two core and seven UI checks pass; combined integration and the zero-tick browser check are detailed in verification status. Saves and dependencies remain unchanged.

- Workstation diagnostics now separate qualified crew from personally available crew using the existing shared work-readiness rules. Structured observations include `crewReadiness` and `availableCrewIds`; `operators_unavailable` explains fatigue, low suit air and other personal limits when no operator can start. An already assigned operator remains correctly reported while able to continue. Assignment rules, costs and saves are unchanged. Forty-one focused and 24 existing food/recording checks passed.

- Crew with no reachable breathable room can walk to local stored breathing mix and refill their suits at up to two points per tick, capped at 90%. Transfers consume finite depot or operational-dock supply, conserve oxygen/inert accounting and emit typed `crew.suit.refilled` records. Reachable safe rooms keep priority. Boarding uses the same conversion with unchanged full-suit costs. Sixteen supply checks pass; integration and the corrected blocked-shelter fixture are detailed in the verification status. No save or dependency change.

- Crew work assignment and structured observations now share pure personal-readiness diagnostics. `derived.work` reports availability, all matching stable blocker codes and the temperament-dependent suit-air limit. Existing thresholds, saves and gameplay remain unchanged. Focused readiness/telemetry checks and one full 117-file Node gate passed; the actual tick-2167 save reopened exactly without stepping.
- Ordinary livestock collection and hauling now have a reviewed finite colony trace: ten handler work and twenty animal nutrition produced two curd portions, which reached storage after 45 ticks. The original collection policy was restored; everyone stayed healthy. Ongoing food supply, meal eating and full air/suit recovery remain unfinished.
- Ordinary colony verification now includes paid trap construction, physical wild-food deliveries and eight pest captures. The finite attempt exhausted its food and stopped at its tick limit; ongoing food supply and full air/suit recovery remain unfinished.
- Destroyed biofilter traps no longer consume bait or capture pests. Repaired traps resume their existing ten-second cycle; successful `pest.captured` events report the actual 0.25 food spent.

- Opened meals derive their age from the food still present. Eating an old portion no longer causes fresh remaining portions to spoil early. Interrupted meals and saves with an older cached age retain the physical food and prepared-meal identity.
- Production stock targets include goods physically unloaded at a dock, including crop kinds and matching prepared recipes. Machines stop requesting input when delivered stock meets the target and resume after it is used.
- Save schema 46 and dependencies are unchanged. The earlier trap-correction JavaScript gate passed all 116 test files; six focused trap checks passed. The actual tick-1942 colony save reopens exactly. See [verification status](docs/verification-status.md) for scope, historical tooling checks and unfinished ordinary journeys.

</details>

<details>
<summary>v0.1.4 — 2026-10-09</summary>

## v0.1.4 — 2026-10-09

Air diagnostics and paused-import patch release; save schema 46 and gas behavior are unchanged. See [release readiness](docs/release-readiness.md) for local evidence and the [v0.1.4 release record](https://github.com/Jaredcastorena/spacefortress/releases/tag/v0.1.4) for the final source commit, CI/Pages and hosted verification.

- Breathing diagnostics share the same first-failure reason as the actual safety check: exterior, smoke, low/high pressure, low/high pressure-adjusted oxygen, or excess exhaled gas. Existing gas arithmetic, safety thresholds, saves and breathing behavior are unchanged.
- The hidden atmosphere inspector and local-agent observations gain pressure-adjusted oxygen with its 16–30% nominal range and an actionable failed-limit explanation. Normal oxygen concentration alone cannot establish safe breathing: the recorded tick-144 room had 20.736% oxygen concentration but only 15.8476% of nominal oxygen pressure.
- Documentation distinguishes stored/carried breathing mix from delivered life-support input and room gas, and corrects the airlock scope: experimental cycling is already in v0.1.3; ordinary paid construction, commissioning and a parcel roundtrip remain unverified.
- Save import now restores the actual speed selected before opening the importer, including pause, on completion, failure or cancellation; no save-schema change is required.
- The shared diagnostic core passed 25 focused checks. One full local Node run passed 1,282 checks with zero failures and one intentional skip. A later presentation-only change made the breathing warning span the inspector width; all seven affected panel checks passed. Browser review confirmed the paused tick-144 import and readable low-oxygen explanation.
- A separate finite recovery stopped at its tick-384 budget after a paid processor produced ten air; no breathable tick had occurred. The reviewed continuation ran 384→460 in 76 ticks/three commands, producing 40 air from four water and reaching 12 consecutive breathable ticks. Everyone stayed healthy, three reloads were exact and the processor paused with its next committed batch intact.
- The endpoint has exactly the required 56 oxygen units and suit reserves of 76.79–78.49%. Earlier tick-144 and tick-384 stops remain preserved. Durable air reserves, sustained exterior work, paid airlock commissioning and the full ordinary livestock/kitchen journey remain unverified.

</details>

<details>
<summary>v0.1.3 — 2026-10-08</summary>

## v0.1.3 — 2026-10-08

Collects seventeen accumulated development commits and the new butchery increment. See [release readiness](docs/release-readiness.md) for local acceptance and the [v0.1.3 release record](https://github.com/Jaredcastorena/spacefortress/releases/tag/v0.1.3) for exact hosted verification. Older test counts below retain the scope of their historical increments.

- Local gate: 1,264 distinct passes and one intentional historical skip. The first full run had 1,263 passes and one stale recipe-option fixture failure; its exact corrected check passed, with no full rerun. Focused food/body/interface/integration coverage is 8/49/9/77. Actual schema-45 migration preserved prior state, with six exact current reloads.
- One ordinary continuation stopped at tick 144 after 78 ticks and three commands because home air became unbreathable. Two paid posts finished at tick 85; two care deliveries raised target trust to 80. All seven crew and five animals stayed healthy. No slaughter, body, meat or new meal occurred; the complete ordinary chain remains unverified.
- Scoped local browser review passed fresh save/reopen, importing the actual migrated save, ten recipe options, applying and preserving Bristlecap braise selection, and a readable 390-pixel layout with no observed warnings or errors. It did not establish corpse handling or cooked-meat browser coverage.

- Livestock deaths retain identity and ancestry while creating one physical body. Handlers collect, carry and process it at a husbandry post; cancellation and interruption preserve its actual location and age. Rotten bodies require disposal and provide no edible meat.
- Manual slaughter requires a tame adult at its intact assigned post, breeding disabled and no carried brood or conflicting work. It takes eight Husbandry work and can be cancelled before completion. Butchery takes 20 Husbandry work; adult bristlebacks yield four meat, adult glazefoots three, and naturally dead juveniles one. Each processed or discarded body adds 0.25 located waste; skill and traits do not multiply yield.
- Two meals expand the galley to ten recipes: Bristlecap braise uses one bristleback meat and one fungal cap; Sunberry glaze roast uses one glazefoot meat and one sunberry. Both preserve two raw units as two prepared units, with existing skill, quality, age and physical hauling rules.
- Schema 46 adds strict death/body ownership and explicit migration from hex schemas 40–45. Previously dead animals become exhausted legacy records with no new body or food; living animals retain their state. Square schemas 1–39 remain incompatible, with original bytes protected for export. See [butchery](docs/butchery.md).

- Bristlebacks and glazefoots inherit temperature tolerance and production/feed pace. Both temperature limits shift together; faster product progress increases nutrition drain. Conception freezes parent snapshots and the child genome, and birth preserves them. Folded inspectors show parents, rates and pending brood traits.
- Schema 45 migrates hex saves 40–44 with neutral present effects for existing livestock, preserving physical quantities and lifecycle progress. Founder variation and inheritance use stable hashes without consuming global randomness. Named birth/inheritance events support local recordings.
- Trait verification: first full run 1,210 passes, zero failures and one intentional skip. One supplied-parent/pasture trial produced a healthy hatchling at tick 301/three commands, with six exact reloads and unchanged physical inventory. Independent review and desktop/narrow folded-inspector checks passed. Ordinary herd construction and long-term balance remain unverified.
- Ground-bed cultivation uses a matching raw portion and delivered water to grow finite harvests. The preceding fresh-colony fungal-cap cycle completed at tick 853/six commands with no grants, everyone healthy, 42 Production experience and 24 exact reloads.

- Livestock now have species temperature tolerances and persistent injuries from fire or severe heat/cold strain. Injuries pause production, collection, growth and brood development; ordinary hunger remains a separate food-responsive weakness.
- Manual veterinary treatment uses one physically delivered medicine and 20 Medicine work, covering up to 20 injury. Recovery restores health gradually at an intact post with suitable temperature and nutrition. Feeding can proceed while paid treatment waits; interruption, reassignment, transport and death retain normal supply refunds.
- Schema 43 adds neutral animal condition records to schema-40/41/42 hex saves, preserving prior health and physical state without granting medicine or inventing wounds. Health transitions, treatment and recovery emit named events.
- Veterinary verification: 1,150 Node passes, zero failures, one intentional skip. A supplied injured-adult/post trial passed at tick 116 with real delivery/work, one medicine consumed, ten injury recovered and five exact reloads. Browser controls, save/reopen, narrow layout and a final display-only job-label correction passed review.

- Prior flora verification: 1,120 Node checks passed, zero failed and one intentional skip. A fresh-colony gathering→hauling→stew trial passed after actual galley construction; all seven crew and five animals remained healthy, with four exact reloads. Plant controls and narrow layout passed browser review.

- Native fungal caps and sunberries grow through visible stages, with species temperature and daylight limits. Crew gather mature plants through finite Production jobs; typed food drops on the ground and uses existing physical hauling and cooking.
- Lichen shares the plant biomass system; grazing nutrition scales with the actual bite. Fire and ground-covering construction remove affected plants. Plant stages, removals and harvests emit structured events.
- Save schema 42 migrates schema-40/41 hex colonies without adding edible plants or changing existing lichen quantities. Native growth currently uses abstract environmental resources; soil moisture, spreading and orchards remain future work.

- The initial food expansion added three selectable hydroponic crops and eight galley recipes using physically delivered ingredients and Production skill requirements, with four meal-quality tiers and recipe-specific comfort.
- Original glazefoot livestock eat delivered fungal caps and yield glaze eggs. Bristleback harvests retain their nutrient-curd identity; both species use existing care, pasture, breeding and transport systems.
- Ingredient kinds, oldest input age, recipe and maker survive reservations, hauling, cooking, storage and save/reload. Changing recipes preserves paid batches. Pausing a machine retains pending physical deliveries.
- The earlier schema-41 food migration preserves schema-40 hex colonies while preserving legacy food, animals and committed batches. New colonies receive two wild glazefoots; old colonies receive no free animals.
- Production hauling ignores negligible floating-point input shortages, preventing microscopic air refills from displacing useful cargo. Stored supplies and real shortage priorities are preserved.
- Experimental pressure-cycling airlocks recover and refill actual gas through controlled equipment, with two-door interlocks, power and atmosphere guards, queued travelers and safe manual release.
- Crew preserve work, parcels, meals and carried patients while waiting. Manual release permits chamber maintenance through the selected side.
- Crew share finite room oxygen for breathing before optional suit charging. Actual suit reserves cover shortages; injury follows unmet demand. Home warnings identify dependence on suit air, and structured `crew.air.allocated` events record the transfers for players and local agents.
- True hex terrain and construction retain the isometric view. Movement, work range, room seals, livestock boundaries, gas, water, heat and electricity use six neighbors; device orientations, overlays and pointer picking share the same geometry.
- Save schema 40 identifies the hex grid. Square schemas 1–39 are rejected before topology changes, with original save bytes protected for export. Existing action IDs, named events and entity IDs are retained. The separate elements laboratory remains square.
- Historical hex regression coverage: 1,057 Node checks passed, zero failed, one intentional skip. The prior 26 Python passes remain applicable to unchanged tooling. Local Chrome verification covers rendering, picking, a build preview, gas overlays and narrow-screen inspector focus. A held-pointer form submission across a real refresh dispatched exactly once. Paid airlock construction/parcel acceptance remains incomplete.
- Ordinary hex-colony acceptance now includes paid air production, supplied exterior construction, waste containment and complete medical and finite-supply recovery. All seven founders recovered, and construction materials were replenished through real mining and manufacturing. A paid scrubber repair and battery-charging schedule completed stalled air production without resetting its existing materials or progress. One supplied exterior trip restored two damaged solar arrays while preserving the enclosure materials. Enclosure, commissioning and parcel acceptance remain unfinished; detailed evidence and night-power limits are in the verification record.

</details>

<details>
<summary>v0.1.2 — 2026-09-30</summary>

## v0.1.2 — 2026-09-30

### Freight and wreck settlement preview

Save schema38 adds the experimental outpost controls below. The user requested publication of this tested development build; full fresh-colony outpost endurance, delayed resupply, ordinary remote care and final pickup remain unfinished.

- Physical freight manifests share the shuttle hold with salvage. Workers reserve, carry, stage and unload existing goods; flight service supplies stay separate.
- Wreck construction uses local delivered materials. Habitat checks measure actual room air, heat, powered utilities, routes, bunks and finite reserves.
- Shared residence and return-passenger controls keep location, settlement and flight membership distinct. Work, meals, rest, care and hazards use each crew member's actual site.
- An explicit one-pilot trip to an established wreck leaves a seat for collecting its last resident. First visits and default selection still use two crew.
- Paid departure loading refreshes its air target in useful batches. A blocked recovering courier puts the actual parcel down at its location, preserving reservations and item metadata.
- New actions and short-lived transfers have named records for local player/agent use. Schema 37 migration adds no resources or changes to crew or RNG state.

Current source verification:959 Node checks,958 pass, zero failures and one intentional historical skip; Python15/15 and JavaScript163/163. Real freight and bounded named-resident controls pass default/narrow browser checks. A complete current-source ordinary outpost journey is not yet accepted. Night power and gas reserves are real limits; automatic pressure-cycling airlocks remain proposed.

</details>

<details>
<summary>v0.1.1 — 2026-09-29</summary>

## v0.1.1 — 2026-09-29

### Outpost foundations

- Save schema 37 separates wreck residence, expedition arrival history, selected return passengers, shuttle freight and imports stored at each dock.
- Physical inventory accounting preserves food age, prepared-meal metadata and item identities across the new owners. Construction and reservation primitives now identify the supplying site.
- Shuttle drawing follows its actual location: an empty berth remains empty while the craft is elsewhere or in transit.
- Pure observations expose residence, return rosters, inventories and shuttle presence through the shared simulation interface.

These are foundations for later outpost gameplay. This release does **not** add player settlement or freight controls, remote Build access, resident care or a playable resupply loop. Connected local levels and generated worlds also remain unfinished.

### Fixes

- Prevent food aging from crashing when a destination dock is missing.
- Reject shared ownership between freight/import storage and opened meals, including shared food metadata.
- Check old saves for invalid outpost data before earlier migrations can silently discard it.
- Prevent boarding return travelers from claiming work left for residents.
- Export the active colony after Import/New even when browser storage rejects the replacement save; keep unreadable original bytes protected while the original fallback is active.

### Saves and running the game

- Play the [game](https://jaredcastorena.github.io/spacefortress/) or [elements lab](https://jaredcastorena.github.io/spacefortress/elements.html) directly through GitHub Pages. Publication follows successful tests and serves only the explicit public game assets, license and version manifest.
- Original schema 36 saves migrate to schema 37. New residence and inventory owners start empty; the existing expedition crew is copied into an independent return roster. Existing resources, cargo, crew state and RNG are preserved.
- Current saves with missing fields, invalid resources, duplicate or unknown residents, or impossible return rosters are rejected rather than silently repaired.
- Export a JSON backup before upgrading. Hosted play and a local server use different browser origins and therefore separate saves; changing the local host or port also changes the origin. Use the game's JSON export/import to move a colony between them. There is no cloud-save synchronization.
- No runtime dependencies were added. The local preview uses Python's standard library; the game uses local JavaScript, Canvas and CSS. See the [README](README.md) for play and setup instructions.

</details>

<details>
<summary>v0.1.0 — 2026-09-23</summary>

## v0.1.0 — 2026-09-23

- First public MIT-licensed source release, with local browser play and a separate elements laboratory.
- Included colony construction, crew needs, production, environmental utilities, explicit two-person expeditions, physical salvage return and supplied shuttle upgrades.
- Added local JSON save import/export, optional local simulation recordings, contribution guidance and automated tests.

The initial release used save schema 36. Staffed outposts, connected local levels and generated worlds were not playable features.

</details>
