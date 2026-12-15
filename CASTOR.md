# CASTOR — SPACEFORTRESS agent briefing

**Start here; read only what your task needs.** CASTOR maps source and limits; the game is incomplete. [File map](docs/FILE_MAP.md) · [Version ledger](docs/AGENT_VERSIONS.md) · [Roadmap](ROADMAP.md)

**v0.1.16** includes checkpoints 103–181. [Start the game](README.md#play-locally) or [run the release checks](README.md#development-and-tests).

## Where you are

Checkpoint 181 adds [Automatic heating](docs/water-supply.md#automatic-heating) for prepared ice. In a [relay flight](docs/verification-status.md#ice-heating-during-a-supply-flight), the operator tended crops while the ice melted, then finished the batch. Two water reached the depot at tick 137. Long-term replacement remains open.

Checkpoint 180 adds the [Relay K-07 opening save generator](docs/relay-supply.md). [Two automatic trips](docs/verification-status.md#relay-k-07-through-two-nights) supplied the wreck. All seven founders stayed healthy through two nights. The home depot had four water left. No new runtime or save schema.

Checkpoint 179 adds optional [flight cost protection](docs/standing-supplies.md#protect-home-reserves-from-flight-costs). [One standing order](docs/verification-status.md#holding-air-back-for-home) waited for locally produced mix, then sent alloy to the wreck with 160 air left in the depot. The check ended at launch.

Checkpoint 178 adds [stock source priority](docs/extraction-stock.md#prioritize-one-seam). In a [new colony](docs/verification-status.md#when-the-first-ice-seam-runs-dry), a second ice seam supplied a depot after the first ran dry. The stock target recovered at tick 97. The processor still needed heat at tick 120.

Checkpoint 177 adds [Meter breathing mix](docs/atmosphere.md#meter-breathing-mix). In [one home colony](docs/verification-status.md#metering-through-the-night), a scrubber supplied fresh mix on all 80 dark ticks and retained 2.1 units at sunrise. Overnight pressure rose, though it ended slightly lower than with unrestricted supply. Repeated nights and departures remain open.

Checkpoint 176 verifies [shared water priority](docs/production-orders.md#sharing-water-with-the-farm) with existing controls. [One comparison](docs/verification-status.md#sharing-water-by-priority) yielded 20 breathing mix and one harvest instead of three harvests. Fresh mix ran out before sunset. Save 158 and observation 104 are unchanged.

Checkpoint 175 adds [daylight-only work](docs/power-networks.md#daylight-only-work). Two full banks powered the home scrubber for [all 80 dark ticks](docs/verification-status.md#an-entire-night-on-batteries). Crew harvested three crops from mined ice. The atmosphere processor received no water. Air replenishment during competing farm demand and repeated flights remains open.

Checkpoint 174 adds [Refill a depot](docs/workshop-supplies.md#refill-a-depot) for breathing mix and water. [One new colony](docs/verification-status.md#sharing-meltwater) supplied air and food from mined ice while leaving a drinkable water reserve. The selected seam ran out. Overnight demand, sustained replenishment and repeat flights remain open.

Checkpoint 173 lets an atmosphere processor [supply a dedicated depot](docs/workshop-supplies.md#a-dedicated-air-depot) even with a surplus elsewhere. [A new colony](docs/verification-status.md#breathing-mix-through-a-dedicated-depot) made ten air from one water. Six reached the scrubber and four stayed in the linked depot. Replenishment across nights and repeat flights remains open.

Checkpoint 172 adds [suit refill planning](docs/expedition-logistics.md#planning-for-suit-refills) to home freight. In [one supplied flight](docs/verification-status.md#planning-the-wreck-flight), the crew built a depot and stationed one resident at the wreck. The other traveler was assigned to return. Overnight survival, the return flight and routine resupply remain open.

Checkpoint 171 adds an optional [flight air top-up](docs/expedition-logistics.md#loading-flight-air-with-cargo) to home freight. A full hold and ten service air [loaded together](docs/verification-status.md#loading-both-air-supplies). By then suit use raised the departure target to twelve. Departure, depot construction and settlement on that trip remain open.

Checkpoint 170 adds a [crew supply buffer](docs/depot-reserves.md#crew-supply-buffer) to cargo depots and landing docks. Crew can still use the supplies that automatic haulers leave behind. [One outbound attempt](docs/verification-status.md#crew-supplies-at-the-wreck) loaded the cargo but lacked one unit of flight air. The remote depot and habitation remain open.

Checkpoint 169 adds [lichen cutting](docs/nutrient-recycling.md#cutting-lichen) for nutrient recycling. [A new colony](docs/verification-status.md#fertilizer-from-wild-lichen) kept its starter fertilizer in reserve, cut one patch and stored two fungalcap portions at tick 120. Continued farming and shipping remain open.

Checkpoint 168 adds [depot pest control](docs/food-and-ecology.md#depot-pest-control). A trap ordered on the first tibble warning left [87.75 food instead of 42](docs/verification-status.md#intercepting-the-first-tibble) at sunrise. The farm still needed fertilizer. Colony save 152, observation/recording 97.

Checkpoint 167 adds [optional climate heating from spare power](docs/temperature-and-climate.md#heat-boost). [The empty cabin](docs/verification-status.md#warming-the-cabin) reached 5°C at tick 767. Air, temperature and all three loads stayed within operating limits for the next 80 dark ticks. Crew, a reachable depot and food, water and air reserves are still required.

Checkpoint 166 adds [priority air deliveries](docs/gas-networks.md#priority-delivery). [Two builders](docs/verification-status.md#filling-the-tank-while-building) delivered all 64 units before sunset. Construction took another 29 ticks compared with ordinary hauling. The cabin had breathable air for the entire second night but reached only −20.31°C at sunrise. Heating, provisions and occupation remain open.

Checkpoint 165 adds [full-cycle power extensions](docs/power-networks.md#plan-for-a-full-night). [The cabin](docs/verification-status.md#powering-the-cabin-through-the-night) lost power on the first night. After a full charging day, all three devices ran through 80 dark ticks with 40 kJ left. Only 12 of 64 air units reached the tank. The room remained too cold and underpressurized for crew.

Checkpoint 164 lets each scrubber [recycle CO₂ without requesting packaged air](docs/atmosphere.md#recycle-only). [The cabin comparison](docs/verification-status.md#keeping-air-deliveries-outside) eliminated 5.64 units of doorway loss. The unpowered vent still left 21.41 units in the line at nightfall.

Checkpoint 163 adds a [five-hex cabin](docs/construction-plans.md#two-crew-cabin) for two crew. With supplies already at the dock, [all 27 jobs finished](docs/verification-status.md#building-the-two-crew-cabin). Pressure reached 70.03%. The room stayed cold, and all three powered devices stopped at nightfall.

Checkpoint 162 adds [external gas supply](docs/gas-networks.md#external-gas-supply). Haulers filled an outside tank while the door stayed shut. [The room received 5.99 of eight units](docs/verification-status.md#supplying-a-room-through-the-wall) and the rest stayed in the line. The room remained cold and below breathing pressure.

Checkpoint 161 lets idle crew step out of [Quick seal doorways](docs/atmosphere.md#leakage-and-doors). Over the [same final 88 ticks](docs/verification-status.md#clearing-a-quick-seal-door), idle doorway time fell from 28 ticks to zero. The room still lost 11.15 of 16 air units.

Checkpoint 160 adds [automatic debris cover](docs/staffed-orbital-outpost-design.md#working-through-a-debris-pass). The same builders [completed two visits](docs/verification-status.md#debris-cover-on-two-visits) without injury. The powered room lost 11.38 of 16 air units through the door and remained too cold.

Checkpoint 159 verifies a [sealed room on the wreck](docs/verification-status.md#first-sealed-room-on-the-wreck). Debris injured both builders before the room sealed. The second shipment stayed aboard at home. The room still needs heat and air.

Checkpoint 158 adds [solar and storage plans](docs/power-networks.md#plan-for-a-full-night). A [second paid shipment](docs/verification-status.md#planning-for-a-full-night) powered the scrubber through all 80 ticks of the next night. The wreck still needs a sealed habitat.

Checkpoint 157 adds [destination power](docs/power-networks.md#destination-power). A single delivery paid for two floors, solar generation, a battery and life support. [See the unattended circuit](docs/verification-status.md#power-after-the-builders-leave). A sealed habitat remains open.

Checkpoint 156 adds [construction stops](docs/supply-runs.md#construction-stops) to manual and standing supply runs. A [two-trip trial](docs/verification-status.md#building-on-the-second-delivery) verified a paid remote floor after the crew returned. Home air remained below its reserve.

Checkpoint 155 adds [water cargo and dedicated depots](docs/workshop-supplies.md#supply-workshops-and-flights). The [two-trip trial](docs/verification-status.md#water-supply-across-two-trips) made 60 air from six mined ice. The remote dock stayed seven air short. A subsequent route correction is verified separately.

Checkpoint 154 adds [home reserve replenishment](docs/dispatch-production.md#keeping-home-stock-available). A [two-trip run](docs/verification-status.md#home-replenishment-after-two-shipments) supplied a new floor plan and recovered home air to 39.70. The floor still needs workers. Nine accessible water remained.

Checkpoint 153 adds [advance preparation](docs/dispatch-production.md#prepare-the-next-shipment-while-away). A standing order completed [two automatic deliveries and returns](docs/verification-status.md#two-automatic-round-trips) at ticks 119 and 273 with Quick seal and shuttle assistance. All four stock targets were met. Home air fell below its dispatch reserve afterward.

Checkpoint 152 adds [flight air accounting](docs/standing-supplies.md#breathing-mix) and gives a ready loader first use of the final parcel at their feet. A fresh [night shipment](docs/verification-status.md#launch-during-a-blackout) launched at tick 259 with return fuel and all seven founders alive. Delivery and return remain open for this run.

Checkpoint 151 adds optional [shuttle loading teams](docs/job-supplies.md#shuttle-loading-teams). Two haulers delivered the paid supplies. The [night shipment](docs/verification-status.md#shuttle-loading-teams) was three air short of launch.

Checkpoint 150 adds [waiting for haulers](docs/standing-supplies.md#wait-for-haulers). The selected passenger delivered water and the shuttle booked at tick 224. The [night shipment](docs/verification-status.md#waiting-for-a-passenger-to-finish-hauling) was still loading at the limit.

Checkpoint 149 adds [ice processor heat storage](docs/power-networks.md#ice-processor-heat-storage). A [night dispatch attempt](docs/verification-status.md#heat-storage-and-night-dispatch) had air ready but a passenger was still hauling water. A launch from mined ice through a power interruption remains open.

Checkpoint 148 adds [active departure replenishment](docs/dispatch-production.md#while-a-trip-is-loading). An automatic shipment launched with paid supplies after a depot reserve changed. [Verification](docs/verification-status.md#active-flight-supplies--local-checkpoint-148) covers daytime launch with stored water. Overnight processing and two round trips remain open.

Checkpoint 147 adds [Quick seal pressure doors](docs/atmosphere.md#leakage-and-doors). The ice and air production chain funded a first loading reservation at tick 211. See [measured flight results](docs/verification-status.md#quick-seal-and-flight-air--local-checkpoint-147).

Checkpoint 146 adds [surplus ice heating](docs/power-networks.md#surplus-ice-heating). Two melts completed before sunset. The [first shipment](docs/verification-status.md#surplus-ice-heating--local-checkpoint-146) still lacked usable air.

Checkpoint 145 adds [automatic workshop standby and battery coverage](docs/power-networks.md#automatic-workshop-standby). The first overnight shipment still needs air. Check the [measured limits](docs/verification-status.md#workshop-standby-and-night-coverage--local-checkpoint-145) before planning further power work.

Checkpoint 144 adds [thermal wear on installed layers](docs/mineral-laws.md#installed-thermal-wear). Bonded walls, doors and slabs track exposure and accept paid repairs. An older colony built a wall, migrated and repaired its first night’s wear at tick 261. See [verification limits](docs/verification-status.md#installed-thermal-wear--local-checkpoint-144).

Checkpoints138–143 added mineral laws, [ore composition and sorting](docs/ore-composition.md), [pure stock targets](docs/extraction-stock.md), original SVGs, [map input](docs/verification-status.md#map-input-and-rendering--local-checkpoint-143) and the chart’s thermal preview.

Checkpoint 137 adds [water and air production on demand](docs/workshop-supplies.md). Ice processors and reclaimers follow local workshop inputs. Atmosphere processors can cover scrubber refills and home flight needs together. Keep the two earlier flight-only results distinct from the combined mode.

Checkpoint 136 connects [standing flight needs to production](docs/dispatch-production.md). A home processor, farm or fuel synthesizer can prepare a single load and its departure supplies. The first native reservation passed at tick 71. The longer two-trip acceptance remains open.

Checkpoint 135 adds optional [shared paid-job supply assistance](docs/job-supplies.md). Available haulers can deliver existing paid parcels while one assigned worker performs the job. Ordinary hauling wins priority ties; new and older games start with assistance off. Save130/observation67. All256 distinct cases pass:47focused,208affected and one native external-base loop.

Checkpoint 134/135 verifies a finite [external-base loop](docs/external-base-loop.md): supplied construction, native extraction/refining, locally paid expansion, surplus export and home unloading, then persistent revisit. The original134 run failed during second-departure loading. A fresh135 run with assistance enabled passes at tick465 within the original800tick total and all stage limits. Conservation, saved state and bounded recording reconstruction pass; sustained habitation remains open.

Checkpoint 133 adds [direct producer-output supplies](docs/construction-output.md). Ordinary paid work can reserve and physically collect unrestricted finished output, with bounded cancellation refunds and preserved cargo ownership. All 429 distinct focused and affected cases pass, including the original bounded ore-to-floor chain at tick 73.

Checkpoint 132 adds [usable-stock extraction targets](docs/extraction-stock.md). Selected finite ore or ice sources supply a requested usable surplus while preserving held quantities, delivery custody and active work. All 189 distinct focused and affected cases pass, including exact older-save continuation and a native wait/reserve/resume cycle completed at tick 43 under its 64-tick cap.

Checkpoint 131 adds [construction-driven ore extraction](docs/construction-extraction.md). Selected finite sources schedule native mining for unmet building demand, counting physical ore and committed processing or deliveries while retaining active work. Fractional refinery inputs keep their machine owners. 190 distinct focused and affected cases pass. Checkpoint133 later completes the same native floor endpoint at tick 73 within its unchanged 80-tick cap, including conservation, saved continuation and action replay.

Checkpoint 130 adds [automatic reactor charge control](docs/reactor-reserve.md). Optional connected-battery thresholds stop fuel use and new heat when reserves are sufficient, then request generation when charge falls. Manual controls, fuel custody and overheat shutdowns remain in force. All 160 focused and affected cases pass, including an eight-tick finite charge/hold/restart cycle and exact older-save continuation.

Checkpoint 129 adds [seasonal planetary temperatures](docs/planet-seasons.md) to new region3 worlds. Daily offsets affect physical heat exchange, water/ice and plant growth; old saves retain their climates and orbital environments stay fixed. All 128 focused and affected cases pass, including exact older-save continuation and a native seasonal boundary. Sustained settlement remains open.

Checkpoint 128 adds optional [local crew work shifts](docs/crew-shifts.md). Day/night duty follows each crew member’s actual planet clock while personal routines remain independent. Safe handoffs retain paid work, carried cargo, active rescue and committed travel. All 133 focused and affected cases pass, including genuine123 continuation and a paid day-to-night refinery handoff completed in12ticks under its24tick cap. Sustained settlement remains open.

Checkpoint 127 adds [minimum depot reserves](docs/depot-reserves.md): one quantity budget governs actual stock withdrawals across production, construction, hauling and personal recovery. Paid and carried supplies retain custody. All 317 focused and affected cases pass; a native ore journey completes two batches by tick110 after a shared reserve change. Competing typed-food sources now share a feasible allocation across readiness, payments and actual hauling. See [verification status](docs/verification-status.md) for boundaries.

The external-base loop now includes local extraction, construction plans, water recovery, crew hydration and explicit or [standing two-way supply trips](docs/standing-supplies.md). The configured relay completed two trips. Sustained settlement, the original supply shortage scenario and the ordinary upstairs build-and-live journey remain open. Read the [roadmap](ROADMAP.md) for those boundaries and [verification status](docs/verification-status.md) for evidence scope.

Package **0.1.16** covers checkpoints 103–181. Current save **161**, region **3**, observation/recording **108**, grid **hex-odd-q-v1**. The previous v0.1.15 release used save 102 and observation 36. The separate elements laboratory retains schema **3** and its square cell model.

Use the [version ledger](docs/AGENT_VERSIONS.md) for historical increments. Read the relevant system below and its matching [file-map section](docs/FILE_MAP.md); check current source when older prose disagrees.

## System entry points

| Task | Start here | Preserve |
| --- | --- | --- |
| Local deck foundation | [spatial addressing](src/spatial.js), [hex math](src/hex.js), [stairwell core](src/vertical.js), [level design](docs/vertical-slice-design.md) | Explicit z; six horizontal neighbors; declared deck order. [Horizontal and airlock plans](src/navigation.js) use full positions; legacy pair callers retain the ground default. Explicit crew walking, basic supplied construction, staffed production, hauling, medical care/rescue and basic meal/rest/suit recovery now work within an existing declared floor; declared stair links now support crew/cargo/patient travel and finite hatch gas/heat/water flow. Paid stair construction and schema55 admission now work; floor selection and upstairs controls now work; shared stair damage, repair/removal and reservation persistence now work; animal traversal and upstairs pasture work now operate through the same stairs, jobs and saves; upper-floor airlock construction, cycles, travel and persistence now work; paid planter beds and upstairs planting/watering/gathering use schema62 and actual-floor custody; schema63 adds finite impact ore and full-position mining through [extraction](src/extraction.js); [solar exposure](src/solar.js) now blocks panels beneath overhead terrain and intact structures. Paid power/gas/water risers now connect actual endpoint networks through [utility links](src/utility-links.js), with independent isolation and finite fluid flow. Schema47 stores explicit deck zero on primary entities; schema48 extends named shipment sources and targets; schema49 extends crew needs, medical beds, bunks and personal pickup claims; schema50 extends animal posts and tile carcass owners; schema51 extends airlock equipment, chamber cells and traveler destinations; schema52 gives rooms deck ownership and separates horizontal gas/heat topology. Electrical graphs, breaker ports and cable commissioning also distinguish decks while retaining ground IDs. Gas/water ports, leaks, dismantling recovery and horizontal floor spills preserve their deck. Schema53 adds hazard positions; fire, cooling and impacts retain their deck; schema61 enables upper suppression and automatic maintenance with physical water/alloy delivery. Open/damaged stair hatches now carry flame spread between nearby fittings; intact closed hatches contain it. Schema54 gives room-purpose anchors explicit decks. Room membership, waste exposure, comfort, shelter goals and outpost readings use actual room positions. Pastures, births, grazing, pest feeding and trap payments distinguish decks; livestock can now use connected stairs. [Migration](src/deck-state.js) preserves nested references; [remaining consumers](docs/spatial-location-inventory.md) still require conversion for the remaining upper work families. |
| Player/agent commands | [controls](src/controls.js), [interface](docs/simulation-interface.md) | Shared validation; discover arguments from the action catalog. Sixteen gas/water/power/reactor/climate controls accept optional z, defaulting to zero. Eleven production/storage/living-space/maintenance/gate controls now accept z too, with scoped job and ownership side effects. job.order also accepts z for basic supplied construction/repair/service/dismantling and treatment/bedside feeding/hygiene/fire suppression/planting/watering/gathering/mining. Machine orders schedule actual-floor operators too; six airlock controls now accept z too; other work families and remaining crew actions still need conversion. |
| Seeded planetary regions | [region](src/region.js), [world generation](src/world-generation.js), [environment](src/environment.js), [rules](docs/procedural-maps.md) | Save76/region3 enlarges new home/remote maps to 48/32 while retaining three planets/eight sites. Preserve old region1/2 worlds, finite water/deposit custody and private generator RNG. Local offsets affect actual exterior heat/exposure. [View hierarchy](src/region-view.js) stays outside saves. |
| Surveyed-sector travel | [registry](src/sector-sites.js), [detached factory](src/sector-generation.js), [readiness](src/sector-travel.js), [rules](docs/sector-travel.md) | Optional save77 registry, immutable base regions, finite kit/loading, safe actual dock arrival, retained local maps and animals. No eager map creation or global initializer resets. Projection guards count all saved floors; observation/recording11 includes canonical site definitions. |
| Satellite survey | [paid work](src/satellites.js), [atlas](src/satellite-atlas.js), [integration checks](tests/satellite-integration.test.js) | Deliver 6 alloy / 2 components / 1 cell / 2 fuel and complete 16 engineering work at a real launch structure. Locked by absent state; one satellite per planet. Observation10 adds planet entities. Atlas selections/previews stay outside saves; unvisited sectors create no travel route or inventory. |
| State, ticks, saves | [simulation](src/simulation.js), [persistence](src/persistence.js), [browser storage](src/browser-storage.js), [data](src/data.js) | Ownership, RNG, topology and migration. Browser startup/save is asynchronous and transactional; preserve legacy bytes, protected originals and per-session write order. [Storage rules](docs/browser-storage.md). |
| Paid construction example | [Node example](tools/paid-airlock-example.mjs), [recorded check](tests/paid-airlock-example.test.js) | Shared commands, physical payments and typed work; construction only, no commissioning or endurance claim. |
| Paid air recovery | [Node helper](tools/paid-air-recovery.mjs), [focused checks](tests/paid-air-recovery.test.js) | Existing canonical layout, finite batches and native delivery/return; first stops preserved. Recovery alone does not establish commissioning or endurance. |
| Paid night/day recovery | [Node helper](tools/paid-night-recovery.mjs), [focused checks](tests/paid-night-recovery.test.js) | Existing paid layout, finite delivery, native rest and exact daytime continuation; preserve first stops. Finite recovery is verified; ongoing night conditioning remains pending. |
| Airlock commissioning | [Node helper](tools/paid-airlock-commissioning.mjs), [focused checks](tests/paid-airlock-commissioning.test.js) | Existing paid layout, finite gas/power and source readiness; preserve first stops. One ordinary commissioning checkpoint is verified; passage and endurance remain pending. |
| Browser and visuals | [app](src/app.js), [renderer](src/render.js), [geometry](src/geometry.js), [floor view](src/deck-view.js) | Hex topology, projection and picking are separate. |
| Crew hazard exposure | [simulation](src/simulation.js), [stacked-floor checks](tests/crew-hazard-floors.test.js) | Fire injury, wreck shelter and docked protection use actual-floor positions. Exposure events identify the occupied tile. |
| Disposable fuses | [contacts](src/power-protection.js), [fuses](src/fuses.js), [replacement](src/fuse-work.js), [rules](docs/fuses.md) | Immediate opening before energy commit, normal supplied work, no cartridge reset by repair, condition-preserving replacement and finite salvage. Schema74; actual-floor actions and events. |
| Electrical overloads | [routing](src/power-routing.js), [power](src/power.js), [breakers](src/breakers.js), [rules](docs/breaker-overloads.md) | Finite deterministic contact throughput, battery backfeed, snapshot counters, final-only commits; schema73 preserves untouched breakers. Pure previews never trip or advance timers. |
| Water-carried heat | [parcels](src/water-thermal.js), [thermal model](src/thermal.js), [rules](docs/water-heat.md) | Save79: finite floor and node energy, actual-floor contacts, explicit package/biology/fire boundaries, preserved old-save quantities and temperatures. Save80 adds ice/liquid equilibrium and finite latent energy. Save81 adds [vapor and condensation](docs/water-vapor.md), retained gas-node condensate and observation15. Rigid pipes now burst if frozen contents exceed their volume after passive flow. |
| Gas-carried heat | [thermal parcels](src/gas-thermal.js), [gas networks](src/gas-networks.js), [thermal model](src/thermal.js), [rules](docs/gas-heat.md) | Save78 preserves structural energy and temperatures, introduces a gas baseline, and balances room plus node energy. Actual inlet heat controls pressure targets; topology follows gas custody. Packaged gas/suits use an explicit20C boundary. Local save81 carries water vapor and latent energy through the same gas owners. Save82 adds [paid compression](docs/gas-compression.md), once-only power allowances, a 65% useful-work ceiling and explicit drive heat; observation16 labels the ledgers/events. |
| Room pressure | [shared law](src/room-pressure.js), [rules](docs/room-pressure.md), [checks](tests/room-pressure.test.js) | Temperature-adjusted pressure and oxygen, finite inverse targets, unchanged physical ledgers. Schema75 validates old caches before updating derived readings. Gas-carried heat and node temperature are implemented by the newer checkpoint above. |
| Physical environment | [atmosphere](src/atmosphere.js), [power](src/power.js), [airlocks](src/airlocks.js), [cargo scenarios](tests/airlock-freight-integration.test.js) | Finite supplies, tick ordering and door interlocks. Cargo scenarios are synthetic, not ordinary colony acceptance. |
| Structural materials | [definitions](src/material-data.js), [construction and ownership](src/materials.js), [panels](src/material-panels.js), [physics checks](tests/material-physics.test.js) | Paid floor/wall/door choices, separate floor/structure owners, implicit alloy, finite stacked-room heat, supplied repair and schema66. Openings retain independent paths; no floor collapse. |
| Work tools | [materials and recipes](src/tool-data.js), [equipment and wear](src/tools.js), [inspection](src/tool-panels.js) | Physical mining tools and engineering kits; routed pickup; capability-matched work and wear; supplied same-identity repair; one tool plus one keepsake per crew member. Schema67 preserves prior items and adds kits; stock targets distinguish family/material. |
| Building and industry | [construction](src/construction.js), [production](src/production.js), [inventory](src/inventory.js), [reservation queries](src/inventory-reservations.js) | Fuel synthesis consumes delivered solar cells/water through shared staffed production (schema69). Delivered inputs differ from reservations. Availability/capacity queries distinguish decks; saved shipment references now retain explicit deck-zero positions. |
| Recruitment | [population](src/population.js), [shared identities](src/crew-identity.js), [mechanics](docs/recruitment.md) | Lazy player contact, bounded ferry, actual pad, append-only roster up to 64 including deceased. Detached initialization preserves old people/claims. Products cannot predate their maker’s arrival. Schema72 preserves seven-founder older saves. |
| Crew, food, ecology | [crew life](src/crew-life.js), [food lots](src/food-lots.js), [husbandry](src/husbandry.js) | Health, freshness, ancestry and bodies. [Personal items](src/possessions.js) retain actual-floor custody; [inventory owners](src/item-lots.js) use the canonical tile IDs in spatial.js for discrete items and meal observations. |
| Orbital supply/residence | [freight](src/freight.js), [outposts](src/outposts.js), [expedition](src/expedition.js) | Presence, passengers and supplies have separate owners. |
| Observations/recording | [telemetry](src/telemetry.js) | Instrumentation cannot alter simulation/save state. |
| Independent elements lab | [elements](src/elements.js), [lab app](src/elements-app.js) | Separate gravity, topology and constants. |

## Run and check

No application dependencies need installing. From the repository root:

```sh
python3 tools/serve.py
node --test tests/hex-integration.test.js
python3 -m unittest discover -s tests -p 'test_*.py'
```

Serve locally on port8420; `elements.html` opens the lab. Select focused tests for the changed subsystem; [CI](.github/workflows/tests.yml) uses `node --test tests` for the full JavaScript gate. This review did **not** run tests.

## Important limits

- The loader accepts validated hex saves from schema 40 through the [current version](src/data.js). It rejects square schemas 1–39 and preserves their original bytes for export. Never relabel a square save as hex.
- Current readiness is not an endurance forecast. A supplied, briefly ready room does not establish sustained outpost habitation, care or a complete return journey.
- Existing public evidence includes finite recovery successes and later resource/air recovery failures. [Verification status](docs/verification-status.md) preserves their scope; [roadmap](ROADMAP.md) records unfinished ordinary journeys.
- Do not directly grant supplies, healing or movement to make acceptance pass. Preserve physical jobs, conservation and player/agent parity.

## Keep this briefing useful

Update affected links and the version ledger when behavior or compatibility changes. Keep historical facts and limitations. Review coverage:316 tracked files inventoried, structural extraction and selected excerpts inspected. This was not a line-by-line semantic audit or browser check.
