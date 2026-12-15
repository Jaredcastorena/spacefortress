# SPACEFORTRESS roadmap

SPACEFORTRESS grows from a planetary foothold into orbit and farther space. [Play v0.1.16](README.md) · [Release notes](CHANGELOG.md) · [Verification and limits](docs/verification-status.md) · [Conversion inventory](docs/conversion-inventory.md)

## Where v0.1.16 leaves the colony

- The [Relay K-07 challenge](docs/relay-supply.md) delivered 30 units in two automatic trips. All seven founders stayed healthy [through two nights](docs/verification-status.md#relay-k-07-through-two-nights). The wreck was unoccupied and only four water remained in the home depot.
- In a [separate flight](docs/verification-status.md#ice-heating-during-a-supply-flight), a worker tended crops while the ice processor heated a prepared batch. Two water reached the depot at tick 137. Long-term replacement remains open.
- On [another planet](docs/external-base-loop.md), a supplied crew gathered and refined material, expanded the base, brought goods home and revisited the site. The journey depended on supplies from home.

## Current systems work

Materials, production and off-world settlement remain priorities. The next step is to keep both ends of a route supplied while residents stay at the destination.

- [ ] Replace the water and breathing mix spent on repeated flights, farm cycles and nights at home. Account for the heat, power and work needed to melt ice. In the earlier [mined-water trial](docs/verification-status.md#water-supply-across-two-trips), the wreck ended seven air short.
- [ ] Keep enough food and fertilizer at home for repeated harvests before shipping a surplus. Include grazing, crew waste and farm labor.
- [ ] Supply a two-crew cabin through ordinary production and freight. Verify temperature, power and air quality through occupation, a full night and departure.
- [ ] Verify that automatic tank refills leave enough reachable air, food and water for a resident after the visitor returns home.
- [ ] Verify that crew injured by debris can receive treatment and return to flight duty on a later trip.
- [ ] Check physical touch and frame pacing during live play. Investigate long frames if the roughly 200 ms peaks from the paused test recur.

## v0.1.16 checkpoints

December 15, 2026 · Checkpoints 103–181 · Colony save **161** · Default region **3** · Observation and recording **108** · Elements lab **3**

Expand a topic for the original results and limits. Each check covers the conditions described in its entry.

<details>
<summary>Map controls and SVG artwork</summary>

- [x] Checkpoint 142 puts inspection, extraction, building, repair and dismantling on the map. Search all 56 building choices by purpose, open one management drawer at a time and jump to sections of long inspections. [Controls and first shift](README.md#first-session).
- [x] Rebuild terrain, colonies, characters, orbital objects, lab equipment and interface icons as original local SVGs. Check sprite coverage, selection alignment and compressed size. [Surface preview](docs/images/spacefortress.svg) and [verification](docs/verification-status.md#interface-and-svg-art--local-checkpoint-142).
- [x] Review the opening, Build, Crew and lab side by side in Chrome at 1440 × 900 and 390 × 844. [First review and follow-up](docs/verification-status.md#interface-and-svg-art--local-checkpoint-142).
- [x] Verify the revised camera controls and lab chamber at both widths. Chrome passed 114 checks including Start time, Space to pause, the landing deck selector, Build search and Crew focus.
- [x] Checkpoint 143 adds a keyboard cursor for all six neighbors, shares single-hex commands between input methods and cancels interrupted taps. Reuse projected tiles and group occupants once per frame. [Controls and scoped tests](docs/verification-status.md#map-input-and-rendering--local-checkpoint-143).
- [x] Check keyboard and simulated touch input, installed floor switching and frame intervals in Chrome. All 52 checks passed. Panning was slow in the two-view capture.
- [x] Review the cached SVG map and thermal cycling controls in Chrome. All 86 checks passed at the two widths combined. Median paused pan intervals fell to about 33 ms in both views.

</details>

<details>
<summary>Minerals, ore composition and thermal wear</summary>

- [x] Checkpoint 138 implements the [fictional periodic chart](docs/mineral-laws.md). Four ore minerals change cutting speed and wear. Four manufactured materials govern input costs, working temperatures, tools, repair, heat flow and structural damage. The Build drawer previews 256 formulas.
- [x] Checkpoint 139 preserves [ore composition](docs/ore-composition.md) through split hauling, mixing, freight, sales and refining. Equal ore counts require 20–26 work per unit. A fresh two-seam colony produced two alloy at tick 69.
- [x] Checkpoint 140 adds [incoming ore filters](docs/ore-composition.md#keep-seams-separate). A fresh colony sorted two seams into separate depots and used a supply link to refine only Miststone.
- [x] Checkpoint 141 adds [pure mineral targets](docs/extraction-stock.md#keep-a-pure-mineral-in-stock). Two seams shared one Miststone target despite an existing Emberite surplus. Reserve-triggered scheduling passed in isolation. The full reserve and redelivery trial remains open.
- [x] Checkpoint 143 adds a [thermal cycling test](docs/mineral-laws.md#thermal-cycling-test) for 256 chart formulas. Compare gradual fatigue and immediate shock under the same repeated temperature change.
- [x] Checkpoint 144 applies [thermal wear](docs/mineral-laws.md#installed-thermal-wear) to bonded floors, walls and doors. Inspections show each layer’s condition. Thermal history and paid repair orders survive reloading. A wall built in an older colony survived its first night cooling and was repaired at tick 261.

</details>

<details>
<summary>Power, ice and shuttle deliveries</summary>

- [x] Checkpoint 137 adds optional [workshop water and life support orders](docs/workshop-supplies.md). Paid ice extraction and processing fed two air batches in both 300-tick trials. Combining flight and habitat demand started the second melt 38 ticks earlier.
- [x] Checkpoint 145 adds [automatic workshop standby and battery coverage](docs/power-networks.md#automatic-workshop-standby). Idle workshops can release demand while deliveries continue. The circuit panel estimates how many night ticks the installed banks can supply.
- [x] Checkpoint 146 adds [surplus ice heating](docs/power-networks.md#surplus-ice-heating). Loaded batches can absorb spare generation after ordinary loads and battery charging.
- [x] Checkpoint 147 adds [Quick seal](docs/atmosphere.md#leakage-and-doors) and records gas, heat and smoke lost through each door. The home colony used ice to produce breathing mix and [loaded one alloy in darkness](docs/verification-status.md#quick-seal-and-flight-air--local-checkpoint-147).
- [x] Checkpoint 148 keeps [departure production](docs/dispatch-production.md#while-a-trip-is-loading) active during loading and boarding. After a reserve change, a processor supplied a [paid departure at tick 149](docs/verification-status.md#active-flight-supplies--local-checkpoint-148) from finite starter water.
- [x] Checkpoint 149 adds [ice processor heat storage](docs/power-networks.md#ice-processor-heat-storage). A [fresh colony](docs/verification-status.md#heat-storage-and-night-dispatch) made eight water and 60 air from mined ice before sunset.
- [x] Checkpoint 150 adds [waiting for haulers](docs/standing-supplies.md#wait-for-haulers). A [night shipment](docs/verification-status.md#waiting-for-a-passenger-to-finish-hauling) booked with its original crew as soon as a passenger put away two water. One alloy reached the shuttle and all departure air reached the berth.
- [x] Checkpoint 151 adds [shuttle loading teams](docs/job-supplies.md#shuttle-loading-teams). Two carriers delivered separate loads and the assigned worker finished the paid job. The [night trial](docs/verification-status.md#shuttle-loading-teams) loaded eight of the eleven air required.
- [x] Checkpoint 152 verifies a [launch during a blackout](docs/verification-status.md#launch-during-a-blackout) with air production supplied by mined ice. The [flight air panel](docs/standing-supplies.md#breathing-mix) accounts for competing life-support deliveries. The home depot retained 158 air against its protected 155.
- [x] Checkpoint 153 verifies [two automatic round trips](docs/verification-status.md#two-automatic-round-trips) with paid service supplies. The first 18 units left a real 12-unit deficit. The crew delivered the balance and returned. Workshops can [prepare the next shipment while away](docs/dispatch-production.md#prepare-the-next-shipment-while-away).
- [x] Checkpoint 154 adds [home reserve replenishment](docs/standing-supplies.md#replenish-home-reserves). The [second shipment](docs/verification-status.md#home-replenishment-after-two-shipments) included one alloy for a newly planned floor. Six paid batches made 60 air. Home stock recovered to 39.70 against a target of 30.
- [x] Checkpoint 155 supplies the processor with [locally melted water](docs/workshop-supplies.md#supply-workshops-and-flights) across two trips. The [power outage](docs/verification-status.md#water-supply-across-two-trips) delayed both machines. Four water remained available. A dedicated route now tracks its own shortages.
- [x] Checkpoint 156 adds optional [construction stops](docs/supply-runs.md#construction-stops). A [returning crew](docs/verification-status.md#building-on-the-second-delivery) delivered one alloy, built a floor and came home. The floor persisted through reload.
- [x] Checkpoint 157 verifies [power after the builders leave](docs/verification-status.md#power-after-the-builders-leave). A supply crew built two floors, a solar array, a battery and life support. The [destination power](docs/power-networks.md#destination-power) report predicted all 33 powered ticks of an 80-tick night.
- [x] Checkpoint 158 adds [full-night planning](docs/power-networks.md#plan-for-a-full-night). A [second visit](docs/verification-status.md#planning-for-a-full-night) expanded the same grid to two arrays and two banks. It supplied life support through all 80 dark ticks after charging, with zero energy to spare.

</details>

<details>
<summary>Wreck construction, crew supplies and overnight survival</summary>

- [x] Checkpoint 159 verifies a [sealed wreck compartment](docs/verification-status.md#first-sealed-room-on-the-wreck) built with delivered alloy. Both builders returned injured. Their next launch was blocked with the cargo still aboard.
- [x] Checkpoint 160 adds [automatic debris cover](docs/staffed-orbital-outpost-design.md#working-through-a-debris-pass). [Two injury-free visits](docs/verification-status.md#debris-cover-on-two-visits) paid for a cable and scrubber and delivered 16 air. Door losses left just 4.62 in the room.
- [x] Checkpoint 161 lets idle crew step clear of [Quick seal doors](docs/atmosphere.md#leakage-and-doors). [Seven occupied ticks](docs/verification-status.md#clearing-a-quick-seal-door) remained during active trips through the doorway. Six openings vented gas.
- [x] Checkpoint 162 adds [external gas supply](docs/gas-networks.md#external-gas-supply). With the door shut, [the vent delivered 5.99 units](docs/verification-status.md#supplying-a-room-through-the-wall) and the line retained 2.01. Pressure peaked at 45.5%.
- [x] Checkpoint 163 adds a [five-hex cabin](docs/construction-plans.md#two-crew-cabin) with two bunks, climate control, a scrubber and outside gas supply. A [crew already on site](docs/verification-status.md#building-the-two-crew-cabin) completed 27 paid jobs. The room remained cold and short of oxygen. The first night cut power to all three loads.
- [x] Checkpoint 164 adds [Recycle only](docs/atmosphere.md#recycle-only) to individual scrubbers. [The same cabin with one setting changed](docs/verification-status.md#keeping-air-deliveries-outside) lost no breathing mix at the door. At nightfall 21.41 of 64 units remained in the supply line.
- [x] Checkpoint 165 adds [full-cycle power extensions](docs/power-networks.md#plan-for-a-full-night). With materials at the dock, [five banks powered the empty cabin](docs/verification-status.md#powering-the-cabin-through-the-night) through the second night with 40 kJ left. The first sunset came before the banks were ready.
- [x] Checkpoint 166 adds [one-time air priority](docs/gas-networks.md#priority-delivery) and includes active deliveries in construction stops. All [64 units reached the tank](docs/verification-status.md#filling-the-tank-while-building) before sunset. Air was breathable through the second night. A separate arriving shipment filled a tank and triggered automatic recall.
- [x] Checkpoint 167 adds [heat boost](docs/temperature-and-climate.md#heat-boost). The [empty cabin reached 5°C](docs/verification-status.md#warming-the-cabin) at tick 767. The vent, life support and climate unit stayed powered and the air remained breathable through all 80 dark ticks.
- [x] Checkpoint 168 adds [depot pest control](docs/food-and-ecology.md#depot-pest-control). Crew built a biofilter in time to catch the first tibble. [At sunrise](docs/verification-status.md#intercepting-the-first-tibble) the colony had 45.75 extra portions after bait.
- [x] Checkpoint 169 adds [lichen cutting](docs/nutrient-recycling.md#cutting-lichen). With starter fertilizer locked, [a new colony](docs/verification-status.md#fertilizer-from-wild-lichen) supplied one recycler batch and delivered two fungalcap portions to storage.
- [x] Checkpoint 170 adds [crew supply buffers](docs/depot-reserves.md#crew-supply-buffer). Automatic pickups leave stock for residents, including during priority tank fills. A [loaded shuttle](docs/verification-status.md#crew-supplies-at-the-wreck) remained one unit short of flight air.
- [x] Checkpoint 171 adds [flight air with freight](docs/expedition-logistics.md#loading-flight-air-with-cargo). The home manifest checks reachable air and can reserve the base service supply with a full hold. [A controlled comparison](docs/verification-status.md#loading-both-air-supplies) reached ten service air. The extra trip to the terminal gave suits time to draw down.
- [x] Checkpoint 172 adds [suit refill planning](docs/expedition-logistics.md#planning-for-suit-refills). Compare crew oxygen, projected service air and reachable home supplies before paying for a shipment.

- [x] [One paid departure](docs/verification-status.md#planning-the-wreck-flight) left the monitored home room breathable through stationing. The home minimum applies when the crew places the order.
- [x] Checkpoint 173 connects [dedicated air depots](docs/workshop-supplies.md#a-dedicated-air-depot) to life support orders. [A new colony](docs/verification-status.md#breathing-mix-through-a-dedicated-depot) made air for a linked scrubber without consuming any of the 160 air at another store.
- [x] Checkpoint 174 adds [Refill a depot](docs/workshop-supplies.md#refill-a-depot). One [new colony](docs/verification-status.md#sharing-meltwater) built both processors early, mined ice and produced air and food while keeping water available for crew.
- [x] Checkpoint 175 adds [daylight-only work](docs/power-networks.md#daylight-only-work). In [one full night](docs/verification-status.md#an-entire-night-on-batteries), the scrubber recycled air for 80 dark ticks. Two ice seams contributed to the same stock target and the farm finished three batches.
- [x] Checkpoint 176 verifies [shared water priority](docs/production-orders.md#sharing-water-with-the-farm). [One priority change](docs/verification-status.md#sharing-water-by-priority) produced 20 air and one harvest. The scrubber received 15 air before sunset.

- [x] Checkpoint 177 adds [Meter breathing mix](docs/atmosphere.md#meter-breathing-mix). In [one home comparison](docs/verification-status.md#metering-through-the-night), the scrubber supplied eight units of fresh mix across 80 dark ticks while the colony kept its harvest.
- [x] Checkpoint 178 adds [stock source priority](docs/extraction-stock.md#prioritize-one-seam). In a [new colony](docs/verification-status.md#when-the-first-ice-seam-runs-dry), a second seam took over after depletion and replaced the ice committed to the processor.
- [x] Checkpoint 179 adds [flight cost protection](docs/standing-supplies.md#protect-home-reserves-from-flight-costs) to standing orders. A [home workshop](docs/verification-status.md#holding-air-back-for-home) made the extra air, and an automatic shipment departed above the home minimum.

- [x] Checkpoint 180 adds a playable [Relay K-07 challenge](docs/relay-supply.md). Both trips finished and the home habitat stayed breathable [through two nights](docs/verification-status.md#relay-k-07-through-two-nights). Only four water remained in the home depot at second dawn.

- [x] Checkpoint 181 adds [Automatic heating](docs/water-supply.md#automatic-heating) to ice processors. A [relay colony](docs/verification-status.md#ice-heating-during-a-supply-flight) delivered its first two water from mined ice while supporting the first shipment.

- [x] The crew [built a reachable depot and stationed one resident](docs/verification-status.md#planning-the-wreck-flight) at the prepared wreck. The landing dock kept enough public food, water and air for two at the check.

- [x] A configured [standing stock order](docs/standing-supplies.md) now completes two native shipments with Quick seal and shuttle assistance. The original default-settings trial still records an unfunded second departure. Its service-supply guard and shortage regression remain in place.

</details>

<details>
<summary>Production chains, crew needs, planetary seasons and freight</summary>

- [x] Checkpoint 136 adds [production for supply flights](docs/dispatch-production.md). In a fresh colony, a paid home processor produced two batches of air and the shuttle reserved its first shipment at tick 71. The later configured trip pair is verified above. Sustained habitation remains open.

- [x] Checkpoint 135: [shared paid-job supply assistance](docs/job-supplies.md). Optional global policy lets available haulers deliver existing paid parcels; one worker retains actual work, and ordinary hauling wins priority ties. All 256 distinct focused/affected/native cases pass, including a complete finite external-base loop at tick 465 within its original caps.

- [x] Checkpoint 134/135: [external-planet production and expansion](docs/external-base-loop.md). The original run stopped during revisit loading. With optional paid-job assistance enabled, a fresh run completes supplied construction, native mining/refining, locally paid expansion, surplus export, home unloading and persistent revisit at tick 465 of 800 using 86 of 128 commands. Original stage caps retained; conservation, save roundtrips and bounded recording reconstruction pass. Sustained habitation remains open.

- [x] Checkpoint 133: [direct producer-output supplies](docs/construction-output.md) connect ordinary paid work to unrestricted finished output, preserving source claims, routes and bounded refunds. All 429 focused/affected cases pass, including the prepared ore-to-floor chain at tick 73 within its original 80-tick cap.

- [x] Checkpoint 132: [usable-stock extraction targets](docs/extraction-stock.md) connect finite ore/ice sources to usable supply thresholds while protecting custody and active work. All 189 distinct focused and affected cases pass, including exact older-save continuation and a native wait/reserve/resume cycle completed at tick 43 under its 64-tick cap.

- [x] Checkpoint 131: [construction-driven ore extraction](docs/construction-extraction.md) connects finite selected sources to pending alloy/component building demand, sharing stock and work commitments without cancelling active mining. The original 190 focused/affected cases pass; checkpoint133 completes the declared native floor endpoint at tick 73 within its unchanged 80-tick cap, with conservation, saved continuation and replay.

- [x] Checkpoint 130: [automatic reactor charge control](docs/reactor-reserve.md) connects finite fuel generation to actual circuit battery reserves while preserving manual controls, overheat shutdowns and protection replanning. All 160 focused and affected cases pass, including an eight-tick finite charge/hold/restart cycle and exact older-save continuation.

- [x] Checkpoint 129: [seasonal planetary temperatures](docs/planet-seasons.md) connect annual cycles to physical heat exchange, water/ice and native plant growth in new worlds. Old climates remain compatible; daylight timing and orbital baselines are unchanged. All 128 focused and affected cases pass, including exact older-save continuation and a native seasonal boundary.

- [x] Checkpoint 128: optional [crew work shifts](docs/crew-shifts.md) follow local day/night cycles and preserve safe work, cargo, rescue and boarding handoffs. All 133 focused and affected cases pass, including genuine123 continuation and a paid day-to-night refinery handoff completed in12ticks under its24tick cap.

- [x] Checkpoint 127: [minimum depot reserves](docs/depot-reserves.md) retain selected resource quantities through shared whole-request budgets, while paid work and carried cargo keep their supplies. Multiple ingredients use a feasible allocation across depots. All 317 focused and affected cases pass; an original-stock mining/two-batch journey completes at tick110 within its160tick cap. Sustained settlement remains open.

- [x] Checkpoint 126: optional [workshop battery reserves](docs/production-power-reserve.md) suspend power and operating work at low actual circuit charge, then resume after recovery. Manual enable, paid work and supply deliveries remain intact. All 143 focused and affected cases pass; one supplied native batch completes at tick45 through repeated holds and exact saved continuation. General programmable automation remains open.

- [x] Checkpoint 125: new natural frontier landings and surveyed sectors use local daylight for their outside temperature baseline. Existing heat exchange, water/ice, plant and exposure rules remain physical; older saves preserve original temperatures. All 92 focused and affected cases pass, including finite room-heat accounting and genuine prior-build continuation. [Rules and limits](docs/planet-climate.md).

- [x] Checkpoint 124: new frontier planets use deterministic local day/night cycles shared by solar power, natural light-dependent flora, observations and displays. Home and older saves retain their original timing. All 96 focused and affected cases pass, including native transition/save/replay checks and genuine previous-build continuation. [Rules and limits](docs/planetary-daylight.md).

- [x] Checkpoint 123: grain mills turn actual raw siltgrain into equal-mass flour with preserved lot ages. Native construction, staffing, power, orders and hauling connect milling to flour flatbread and curd pastry. All 101 focused and affected cases pass, including a bounded paid mill-to-galley chain and genuine older-save continuation. [Rules and verification](docs/grain-milling.md).

- [x] Checkpoint 122: optional automatic tending waters and harvests existing cultivated beds through finite native jobs. Exact plant identities, physical site/floor targets, pause/removal custody and bounded scheduling are preserved. Shared actions, saves and hidden controls are implemented and verified within focused scope. [Rules and verification](docs/cultivation-orders.md).

- [x] Checkpoint 121: habitat food reserves use the same public source definitions as personal meal recovery. Count complete, unpromised units per reachable source; production output and isolated fractions must first be moved into usable stores. All 64 focused and affected cases pass, including genuine previous-build meal continuation and preserved water/bunk requirements. [Rules](docs/staffed-orbital-outpost-design.md#readiness-measures-the-current-habitat).

- [x] Checkpoint 120: habitat readiness uses native personal-bunk access and drinkable public-water rules, including finite holds, pickup claims and routes. One usable water per proposed resident is required; existing residents and saves are retained. All 51 focused and affected cases pass. [Rules](docs/staffed-orbital-outpost-design.md#readiness-measures-the-current-habitat).

- [x] Checkpoint 119: personal bunks at every base/floor retain exclusive ownership during travel and use the existing sleep, comfort and room systems. All 126 focused and affected checks pass, including prepared remote sleep and genuine older-save continuation. Ownership does not establish settlement or supply a habitat. [Rules](docs/housing.md).

- [x] Checkpoint 118: standing policies collect real remote surplus for home targets and protect overlapping destination reserves/construction demand. The frozen floor is checked again before native return loading; completion waits for home unloading. All 282 focused and affected cases pass; a supplied-stock automatic trip finishes at tick142. [Rules](docs/standing-supplies.md#collect-surplus-for-home).

- [x] Checkpoint 117: pickup-only trips collect remote goods without outward cargo and record arrival separately from delivery. All 181 focused and affected cases pass, including original-stock salvage extraction and home unloading at tick 156. [Rules](docs/supply-runs.md#pickup-only-trips).

- [x] Checkpoint 116: optional return cargo on supply runs connects local goods to home through physical loading, crew travel and unloading. All 172 focused and affected cases pass, including the original-stock round trip at tick194. [Rules](docs/supply-runs.md#optional-return-cargo).

- [x] Checkpoint 115: persistent crew species and real food/water tradeoffs are implemented. All 166 focused cases pass, including earlier paid consumption, saved appearance/rate continuity, recruitment and recording. Compatibility is reconciled: 3,443 distinct cases pass across the recorded scopes. One historical skip, the standing two-trip TODO and sustained habitation remain open. [Rules](docs/crew-physiology.md) · [Verification](docs/verification-status.md).

- [x] Checkpoint 114: physical crew drinking, paid bedside water care and hydration safety recall are verified. All 140 distinct focused cases pass; compatibility is reconciled, with 3,395 distinct passes across the original and targeted runs. The final care fix passed 74 targeted checks. Sustained habitation and the standing two-trip acceptance remain open. [Rules](docs/hydration.md) · [Verification](docs/verification-status.md).

- [x] Checkpoint 113: staffed water recovery converts finite waste into packaged water, retaining native power, work, hauling, plumbing and heat ownership. All 72 focused cases pass; sustained external habitation remains open. [Rules](docs/water-recovery.md).

- [x] Checkpoint 112: standing supply orders can explicitly include pending building costs above destination reserves, crediting committed production and cargo. All 81 focused cases pass; two test-only inputs corrected. [Rules](docs/construction-imports.md).

- [x] Checkpoint 111: refinery/fabricator production follows enabled construction plans, accounting for committed supplies, component ingredients and reclaimed materials. All 90 focused cases pass first run. [Rules](docs/construction-production.md).

- [x] Checkpoint 110: equipment plans atomically include or reuse paid floor prerequisites. All 70 focused cases and a paused browser check pass; an original-stock floor/battery sequence completes at tick27 with finite costs and six exact save boundaries. [Rules](docs/construction-plans.md#paid-floor-prerequisites).

- [x] Checkpoint 109: pending construction plans wait for local access and materials, then hand off to ordinary paid jobs. All 74 focused cases and a paused browser check pass. The bounded mine/refine/planned-build journey remains open after its stop with alloy still being hauled. [Rules](docs/construction-plans.md).

- [x] Checkpoint 108: piped water follows the selected crop or meal recipe, allowing finite sunberry and stew orders to receive their full inputs. Eight new and nine affected checks pass, including remote upper-floor delivery, heat conservation and save continuation. [Rules](docs/plumbing.md#inventory-adapters-and-hauling-claims).

- [x] Checkpoint 107: atomic rectangular resource designations, filters, compact drag controls and existing-order preservation. Thirty-three focused checks and a bounded browser selection check pass. [Behavior](docs/extraction-orders.md#select-an-area).

- [x] Checkpoint 106: persistent per-target extraction counts and finite exhaust orders, using ordinary mining jobs and physical output. All 42 focused cases pass; an original-stock crew completes two ice batches by tick 20. [Behavior and limits](docs/extraction-orders.md).

- [x] Checkpoint 105: install physically delivered power cells at remote banks and recognize daylight on natural planetary outcrops. Thirteen new and fourteen affected checks plus bounded native charging pass. [Behavior and scope](docs/remote-base-essentials.md).

- [x] Checkpoint 104: remote-dock freight loading through existing reservations, crew hauling and persistent cargo rules. Fifteen new and 143 affected checks plus a bounded native loading run pass. [Behavior](docs/remote-freight.md).

- [x] Checkpoint 103: bulk-resource Move and hold plus ground-pile pickup policies. Native source/carry/staging ownership, food-loss reporting, save validation, compact controls and bounded delivery/cancellation are verified; the reconciled regression gate passes 3,046 cases. [Rules and scope](docs/resource-relocation.md).

</details>

## Earlier milestones

Version 0.1.15 shipped on December 1, 2026 with colony save 102, region 3 and observation/recording 36. The entries below retain the earlier milestones and open questions.

- [x] v0.1.13: move browser colony saves to IndexedDB, with ordered transactional writes, preserved legacy saves and commit-aware save/import controls. This supports larger persistent worlds and the supplied sector travel below.
- [x] v0.1.13: generate 48 × 48 home and 32 × 32 remote maps with connected terrain, native ecology, finite ore/ice/water and local exterior temperatures. Save76/region3 preserves existing worlds without regeneration.
- [x] v0.1.13: assemble and launch a paid survey satellite through ordinary delivered engineering work; reveal a selectable planet atlas with live known-landing readings and same-generator unvisited-sector previews. Observation10 records planet identity and launch. [Mechanics and limits](docs/procedural-maps.md).
- [x] v0.1.13: prepare actual supplied trips to surveyed sectors, deploy paid first-landing docks, ship construction materials, build locally and revisit persistent maps. Native animals and their services use the actual settlement and floor. Save77 preserves old worlds; observation/recording11 exposes canonical destination metadata. [Rules](docs/sector-travel.md).
- [x] v0.1.15: select one exact tool for one native reclamation batch. Normal hauling supplies that identity; an unavailable selection waits without substitution. Pending cancellation preserves goods, and committed work retains its tool. [Rules](docs/item-reclamation.md), [verification scope](docs/verification-status.md).
- [x] v0.1.15: reserve a specific public tool or keepsake, have crew carry it to a chosen same-site cell and hold it on arrival. Cancellation preserves its actual source or cargo owner; priority and normal work rules apply. [Rules](docs/item-relocation.md), [verification scope](docs/verification-status.md).
- [x] v0.1.15: hold a specific physical tool or keepsake from future pickups without blocking other identities. Existing cargo, equipment and paid work retain ownership. [Rules](docs/item-holds.md), [bounded verification](docs/verification-status.md).

- [x] v0.1.15: workshop tool reclamation consumes a real supplied alloy/composite tool and returns fixed raw resources. Source holds and routes apply; committed batches preserve identity until consumption. Exact-tool designations are covered above; broader recycling remains open. [Rules](docs/tool-reclamation.md), [bounded verification](docs/verification-status.md).

- [x] v0.1.15: depot supply holds block future colony withdrawals across jobs, hauling, direct expenses and personal use. Paid work, owned cargo, incoming deliveries and physical stock remain intact. [Rules](docs/depot-holds.md), [bounded verification](docs/verification-status.md).
- [x] v0.1.15: food depot sorting by raw/prepared portions, ingredient/recipe, quality and freshness. Selective reservations protect personal meals and paid work; native cooking/delivery and one carrying-rule reroute are verified. [Rules](docs/depot-food-filters.md), [bounded verification](docs/verification-status.md).
- [x] v0.1.15: depot rules sort physical tools by kind/material/quality/condition and keepsakes by style/quality. Matching-ID pickup, per-item evacuation and native carried rerouting preserve custody. An original-stock paid tool journey and one actual carrying-boundary reroute pass. Save96/observation30; [item sorting](docs/depot-item-filters.md).
- [x] v0.1.15: preferred and avoided traffic areas guide actual crew routes, permitted chamber walking and livestock handlers. Physical movement and return-time allowances remain separate from preference scores. A real paid-delivery comparison changes the carrier's steps and restores the original route when cleared, conserving the same parcel. Save95/observation29; [traffic rules](docs/crew-areas.md#traffic-preferences).
- [x] v0.1.15: named crew work areas restrict routine destinations while retaining supply access, care and travel. Explicit shelter calls physically set down reserved cargo and move crew to currently safe designated cells. A native seven-crew interruption, shelter, resumed construction and admitted mining journey passes. Save94/observation28; [rules and limits](docs/crew-areas.md).
- [x] v0.1.15: conditional staffed work orders use actual available resource levels, preserve paid batches and carried input, and share hauling/piped-refill demand. A native two-batch mining/refinery sequence verifies automatic waiting and a shared threshold edit. Save93/observation27; [rules](docs/production-conditions.md).
- [x] v0.1.15: workshop input depot/dock and output depot links constrain future physical pickups, preserve carried deliveries and survive saves. An original-stock paid depot/mining/refinery journey delivered selected output by tick102. Save92/observation26; [rules and limits](docs/production-links.md).

- [x] v0.1.15: one finite supply order loads, flies, delivers and physically returns its selected crew through native transport. Shared actions, persistent progress and manual interruption preserve physical custody. Standing schedules now have implementation and focused coverage; their two-trip acceptance and sustained outpost habitation remain open. [Supply runs](docs/supply-runs.md).
- [x] v0.1.15: supplied direct travel between known remote docks, physical passenger boarding, retained home fuel, persistent cargo/sites and shared player/agent controls. Save87/observation21. [Rules and limits](docs/direct-travel.md).
- [x] v0.1.15: retain a bounded typed chronicle of observed world/crew/faction milestones, with stable IDs, filtering, strict saves and recording-independent behavior. Save88/observation22; [scope](docs/world-chronicle.md).
- [ ] Add generated civilization history, broader discovery and sustained ordinary habitation at new settlements.
- [ ] Extend the [supplied planetary expedition](docs/external-base-loop.md) into repeated settlement and trade. [External-planet progression](#external-planet-development-and-base-building).

- [x] v0.1.13: couple room pressure to temperature across breathing, gas flow, life support, vents, exhaust, suit transfers, airlocks, fire and reactor cooling. Schema75 preserves old physical state and updates derived readings. Automatic supplies batch tiny deficits while retaining finite partial deliveries.
- [x] v0.1.13: carry finite gas energy through rooms, pipes, tanks, vents, exhaust and leaks; couple node pressure and airlock predictions to actual temperature. Save78 preserves prior physical quantities and room temperatures; observation12 exposes thermal diagnostics. [Model and limits](docs/gas-heat.md).
- [x] v0.1.14: carry finite sensible water heat through floors, pipes, reservoirs, pumps, leaks and stair/riser transfers; exchange with actual rooms/exterior and preserve energy through save79. Observation13 adds temperatures and carried heat. [Rules and limits](docs/water-heat.md).
- [x] v0.1.14: freeze and thaw condensed water through finite latent energy; keep ice in its actual owner, include it in capacity, and allow only liquid flow/consumption. Save80 preserves mass/energy; observation14 records phase and named transitions. [Rules](docs/water-phases.md).
- [x] v0.1.14: integrate vapor, finite evaporation/condensation and vacuum loss into room/gas heat and water custody. Gas equipment retains liquid/ice; save81 and observation15 preserve owners and conversions. Focused checks and targeted compatibility repairs pass; all 121 original full-gate failures are resolved. [Rules](docs/water-vapor.md).
- [x] v0.1.14: apply finite paid compression to gas pumps, vents and extractors, retain useful work in receiving gas and account for the entire drive allocation as work or motor heat. Save82 and observation16 retain strict ledgers and named events. Twenty-three primitive, nineteen integration/migration and five safety cases pass. Focused follow-ups resolved all 50 failures from the initial compatibility run. [Rules and limits](docs/gas-compression.md).
- [x] v0.1.14: model ice expansion in rigid water pipes, relief through open connections, rupture damage and thaw leaks. [Freezing and thawing](docs/water-phases.md).
- [x] v0.1.15: preserve the heat and phase of sealed water through recovery, transport, storage, stack splitting, mixing and unpacking. [Packaged water](docs/water-heat.md#packaged-water-in-the-development-build).
- [x] v0.1.15: carry mined ice temperature from seams and comet volatiles through freight and the staffed ice processor. Melting uses paid electricity, and partly melted batches retain their heat. [Ice processing](docs/water-supply.md#processing-and-shared-demand).
- [x] Track the heat of packaged breathing mix from the processor through hauling, gas tanks and scrubbers. Preserve the heat in oxygen transferred to or from a suit. [Gas heat](docs/gas-heat.md#packaged-breathing-mix-and-suit-oxygen)

Release v0.1.13 builds on v0.1.12’s engineering kits and three-planet, eight-site system. It combines larger maps, paid surveys and persistent sector visits with durable saves, finite gas heat, routed protection, recruitment, depot limits, herd warnings, power-cell installation and staffed fuel synthesis. Existing colony worlds remain intact. Next checkpoints include wider industry, bounded upstairs habitation and sustained outpost supply.

- [x] v0.1.13: add disposable two-terminal fuses with immediate overload opening, paid physical replacement, separate box repairs, finite salvage and actual-floor controls. Schema74 preserves existing breakers.
- [x] v0.1.13: route finite power through physical contacts and trip overloaded breakers after three supplied ticks. Preserve battery backfeed, simultaneous/cascaded trips, upper risers and final-only fuel/energy effects; shared controls and schema73 retain old breaker state. Disposable fuses now use the same mechanism.
- [x] v0.1.13: accept or decline recruits, land at the actual pad, and integrate appended crew with food, paid work, housing, relationships and care. Schema72 preserves existing people and custody.
- [x] v0.1.13: set per-resource depot delivery limits. Count shared space, reserved stock and incoming claims; preserve refunds and reroute cargo after policy changes. Shared actions, per-floor observations and schema71 migration keep physical custody intact.
- [x] v0.1.13: surface bristleback herds fall silent before a debris forecast. Reconcile herd loss in the same tick; preserve old saves and expose named transitions to local agents.
- [x] v0.1.13: haulers install one stored power cell as 100 kJ in a surface battery, including an upper floor. Injection waits for the finished job; cancellation returns the cell. Schema70 preserves schema69.
- [x] v0.1.13: add staffed, paid fuel synthesis using finite solar cells and water, shared power/hauling/orders and schema69 persistence.
- [x] v0.1.12: generate multiple planets with distinct finite landing/derelict sites and a hierarchical map. Preserve existing world catalogs through schema68; verify native return/revisit on every generated destination.
- [x] v0.1.12: manufacture and equip engineering kits for native construction/maintenance; preserve finite wear, actual-floor transport, supplied same-identity repairs and family/material stock targets through schema67.
- [x] Use shared alloy/composite material definitions for tools and paid habitat parts. Preserve floor/structure ownership, physical costs, supplied repairs, cancellation, rounded refunds, thermal paths and schema66 saves.
- [x] Generate two playable orbital sites per new colony, with finite resources, paid visits, saved construction/depletion, separate residents and initial surveys. Preserve old four-site colonies through schema65.
- [x] Resolve crew fire exposure, wreck shelter and docked-shuttle protection on the actual floor; identify exposure tiles consistently for crew and animals.
- [x] Manufacture alloy/composite mining tools from delivered materials; preserve item identity through native pickup, actual mining wear, repair and schema64 saves. Keep player controls and structured actions aligned.
- [x] Make solar generation respect overhead terrain and structures; expose the blocking floor to players and agents, preserve finite battery accounting, and migrate older saves through schema59.
- [x] Extend paid airlock-controller construction, admission, cycling, recovery, rescue passage, controls and persistence to upper floors. Keep per-floor assemblies isolated, validate exposed-walkway pressure and reject unowned stair/gas-riser bypasses. Bounded checks pass; ordinary upstairs endurance remains incomplete.
- [x] Enable upper-floor fire suppression and automatic repair/service using the existing finite water/alloy delivery, crew duties, stair routes, cancellation and save rules.
- [x] Add paid planter beds and upper-floor planting, watering and gathering through actual stair routes, finite propagules/moisture, floor-aware controls and schema62 saves. Preserve water on bed destruction; use overhead sunlight checks for sunberries.
- [x] Recover finite impact ore and declared natural resources/salvage on actual floors, with native Mining work, stair hauling, capped reserves, source revalidation, construction interruption and schema63 persistence.
- [x] Connect fire spread across open/damaged stair hatches, preserving destination fuel/oxygen/water checks, hatch containment, named ignition events and existing suppression/save behavior. Bounded checks pass; ordinary upstairs endurance remains unfinished.
- [ ] Extend terminal-specific work when broader orbital logistics introduces destinations beyond the current fixed ground terminals.
- [ ] Complete the ordinary upstairs build-and-live journey, including supplied care and operation through a full night.

- [x] Enable animal movement and handler escorts through stairs, upper-floor post assignment and supplied care/collection, floor-aware carcasses and births, safe stair removal, and schema58 persistence. Bounded checks pass; ordinary upstairs living remains unverified.

- [x] Implement shared stair damage, paid repair and safe dismantling. Claim both endpoints, retain materials when closure is blocked, preserve cancellation and multi-floor save custody, and show the same job at both landings.
- [x] Connect floors with paid power, gas and water risers, retaining independent utility isolation and finite contents.

- [x] Connect the floor selector, upstairs map/inspection/build controls, crew navigation, stair artwork and hatch controls. Invalidate held clicks on view changes and identify floor-specific hazards. Verified with focused UI/control/render tests; the broader build-and-live acceptance remains incomplete.

- [x] Build stairs through paid physical jobs, bootstrap only an empty upper grid and landing, enforce support beneath upper floor extension, and persist declared floors/links through schema55. Preserve legacy saves and cancellation custody. Upper airlocks and solar occlusion are implemented in later checkpoints above.

- [x] Implement the shared stairwell connection core: routed crew/cargo/patient movement, hatch controls, finite gas/smoke/heat exchange and bounded downward water flow. A declared-link scenario carries inputs upstairs and finished output back down. Paid construction, multi-floor saves and the selector are covered by the later milestones above; animal traversal is covered by the later checkpoint above.

- [x] Carry input and output through a staffed production cycle on a declared floor; record actual inventory owners. Extend paid medical treatment, bedside meals, hygiene and rescue to the same floor, preserving physical delivery and waste custody. Six bounded scenarios cover these interactions; later stair/save milestones above connect these floors.

- [x] Run staffed production and basic crew needs within a declared floor: physical machine operation, meals, safe bunks, downtime and finite suit refills. Eight bounded synthetic scenarios cover the new behavior; later stair/save milestones above connect these floors.

- [x] Run paid basic construction within a declared floor: reserve reachable local supplies, assign a worker, carry materials, complete the correct tile and preserve cancellation custody. Crew walking and automatic doors retain the floor. Vertical connections and multi-floor saves remain pending.

- [x] Extend explicit deck targets to eleven production, storage, room, housing, maintenance and gate controls. Scope job cancellation/priority, haul claims and occupancy checks to the actual floor; retain committed materials. Staffed production and basic needs now also execute within a declared floor.

- [x] Route sixteen equipment controls through explicit optional deck targets, preserving player bindings, device protections and ground defaults. Reject undeclared floors before mutation. Construction and living-space commands are now converted; airlock commands remain pending.

- [x] Separate pastures, mating, birth occupancy, grazing, pest food searches and trap capture/payment by deck. Observation9 records full pasture cells and distinct upper plant/pasture IDs; extra floors still await shared controls, movement and presentation.

- [x] Give room-purpose anchors deck ownership; keep occupants, residents, furniture, waste, comfort, shelter destinations and outpost diagnostics on their actual floor. Save54 migrates old assignments without changing physical state.

- [x] Keep fire spread, reactor cooling and debris damage on their actual deck. Save53 preserves forecast/history positions; upper fire and maintenance jobs remain explicitly blocked until movement and shared commands support them.

- [x] Keep gas pipes, water pipes, pumps, leaks, dismantling recovery and horizontal floor spills on their own deck, with scoped transfer records. Vertical fluid connections and gravity through openings remain pending.

- [x] Separate cable networks, batteries, loads, breaker branches and wet-fault diagnostics by deck; preserve ground save identities. Paid vertical utility connections are implemented with explicit endpoint isolation.

- [x] Separate stacked room reservoirs, horizontal gas/heat flow and rebuilding by deck; migrate old room ownership without changing stored gas or heat. Vertical openings and utilities remain pending.

- [x] Persist full airlock positions and migrate active cycles, ownership and reservations without resetting gas, power or progress. Additional playable decks still depend on environment and command conversion.

- [x] Return recovered extractor gas through a real passive refill path, preserving finite supplies and existing safety gates.
- [x] Cover finite pocket transfers, closed idle/paused ports, all hex orientations and save continuation in 60 affected checks.
- [x] Correct release pressure drift through existing finite transfer phases, refusing to seal an occupied doorway or split party.
- [x] Complete two synthetic cargo roundtrips with native load/unload, finite oxygen makeup, physical supply delivery and healthy crew return.
- [x] Replenish bound supply tanks through finite native deliveries, preserving recovery headroom and queued admission gates.
- [x] Complete two finite cargo rounds after native exterior-tank replenishment, retaining singleton custody and the existing resource budget.
- [x] Add a bounded one-batch production/delivery helper with finite payment, typed records and preserved partial work.
- [x] Finish the actual ten-air delivery, survive finite night standby and restore daytime controls and balanced crew routines from the preserved stop.
- [ ] Establish durable airlock makeup across repeated supplied cycles; the finite two-round check passes, while ongoing production/resupply remains pending.
- [ ] Prepare a paid tank retrofit with ore refining, component fabrication and preservation of stored gas and production capacity.
- [ ] Complete the ordinary finite cargo return with sufficient chamber oxygen and native cargo custody throughout. Paid loading/unloading passed; return stopped on habitat sanitation injury. Waste containment now removes exposure, while both parcels remain carried and medical recovery is pending.
- [ ] Establish overnight thermal conditioning before claiming sustained airlock operation.

## Current direction: strengthen shared simulation systems

Ordinary hauling now has named quantity records for pickup, partial/full delivery and setdown, alongside existing item identity records. Five focused cases verify quantities, sanitary output, rejected pickup and save/recording parity. Broader inventory flows retain their specialized events; sustained supply and cargo acceptance below remain unfinished.

Build future gameplay on reusable resource, job and simulation rules. Finite emergency suit resupply connects local physical storage to crew recovery when no safe room is reachable; it preserves gas accounting and shared movement rules. A manual suit-to-room valve now transfers finite personal oxygen into the occupied sealed compartment, with shared controls, capacity checks and typed ownership records. This gives emergency agency; it does not establish recovery of the stopped colony. Crew work assignment and structured observations now share one readiness function with stable blocker codes; current work eligibility includes all simultaneous constraints. Workstations also distinguish qualification from personal availability and preserve valid current operations. The simulation rules and thresholds are unchanged. Destroyed traps now respect building condition, and capture events expose their physical bait cost. Focused checks cover healthy and broken traps, insufficient bait, multiple traps and paid repair before capture resumes. The current local fixes preserve fresh food after an older portion is eaten and count delivered dock imports toward machine stock targets. Focused checks cover interrupted meals, save continuation, actual freight unloading and food recipe filtering. See [verification status](docs/verification-status.md) for the combined checks.

The reviewed colony is at tick 2167 with the infestation cleared and two curd portions delivered through ordinary livestock work and hauling. The direct air-production route exceeds the sole available operator’s fatigue budget. Next: review a distinct recovery dependency before another attempt; home air and full suits remain unfinished. Paid ice/water processing has a real colony trace; sustained supply and the ordinary livestock/kitchen journey remain unfinished.

A separate fresh-colony airlock trial now proves paid assembly: mining and manufacturing finished at tick 322, and all 22 placements were installed by tick 418. At assembly, commissioning was unfinished. The run stopped at tick 518 during crew return, with unsafe home air and insufficient packaged-air reserve. A finite suit-to-room release briefly restored breathable air, but the continuation stopped at tick 548 with one crew member on the inner door. All seven remain uninjured. The paid continuation subsequently completed sixteen replacement-air batches and returned all seven crew to safe home air at tick 1076. Before gas recovery began, debris damaged a chamber wall at tick 1200; all seven remained uninjured and the habitat stayed safe. One remaining ore was subsequently refined, and one alloy paid for the wall repair at tick 1245. The return trial stopped at tick 1292 with exhausted packaged air, unsafe habitat and chamber air, and one engineer still in the chamber; all seven remain uninjured. The reusable recovery helper then advanced that preserved state to tick 1372: two water paid for 20 air, all seven crew returned home uninjured, both rooms had safe air, ten air remained reachable and the battery held 120. The recorded run used 80 full ticks and 16 other commands; independent gas-family, water and energy accounting closed within 1e-8. The [bounded commissioning helper](tools/paid-airlock-commissioning.mjs) then recovered chamber gas and established the owned idle controller at tick 1400. All seven crew were healthy and home, the doors were closed and intact, the empty chamber was at vacuum, the predicted refill mixture was source-safe, ten air remained reachable and the battery held 120. Original crew labors, balanced routines, farm and scrubber were restored, with no jobs. This single run took 28 full ticks and 25 other commands; all 53 actions succeeded, 430 records were contiguous and independent gas-family/energy errors were zero. Next: verify the named parcel outward/return journey and its finite air/power needs. These results leave the separate tick-2167 colony's recovery unresolved. See [verification status](docs/verification-status.md) for exact limits.

The [local construction example](tools/paid-airlock-example.mjs) now reproduces the paid build through shared commands and can export its colony. Its distinct command schedule reached assembly at tick 407 with breathable home air and all seven crew uninjured. The focused recorded check covers physical deliveries, typed work, finite reserves and save import. The separate preserved continuation completed replacement-air production, repaired debris damage and exhausted its air during crew return. The [offline recovery helper](tools/paid-air-recovery.mjs) subsequently restored its finite air supply and crew return; its 14 focused mechanics checks pass. The commissioning helper passes ten focused mechanics checks and established one ordinary commissioning checkpoint. Passage and endurance remain unfinished.

## Earlier paid component recovery

The tick-951 colony completed one paid satellite salvage trip, returning three components to usable surface storage at tick 1127. The 176-tick, ten-command run preserved all original crew and animal health. Resource/gas accounting, recorded transitions and six exact reloads passed independent review. These parts make the existing ice processor affordable without removing the atmosphere processor.

The stop has 16 alloy, three components, 6.5 water and 5.38 air mix aboard the shuttle. Home oxygen is below the breathable limit; suits remain 86.475–96.7% full. Next, verify paid construction, finite ice extraction, water production and air recovery. This accepts a material prerequisite, not an ongoing supply chain.

## Earlier supply chain with incomplete recovery

The paid continuation from tick 1127 to 1927 completed construction, four ice extractions and twelve water-processing batches: 24 ice became 24 water, and twenty atmosphere batches consumed 20 water to make 200 air. Both machines ended paused with no unfinished batch; 10.5 water remains. The 800-tick, thirteen-command run stopped at its limit without meeting full recovery. No retry or rewind was performed.

Home air was breathable for 101 measured ticks, then fell below the limit again. A debris strike at tick 1200 damaged wall 14,8, which remained at 65% condition and leaked. Tibbles consumed all thirteen stored food portions and produced six offspring. A subsequent paid repair restored wall 14,8 to full condition at tick 1942: one alloy, 15 ticks, everyone healthy, with exact reloads and reconstructed recording verified. A subsequent paid trap and two wild harvests cleared eight tibbles by tick 2080, but all four food portions were consumed (two for bait, two for pest feeding). The run stopped at its tick-2122 ceiling with no positive food reserve. A subsequent 45-tick livestock collection delivered two curd portions into storage at tick 2167, with everyone healthy. Next: check available crew and review a further paid water/air continuation. Full suit recovery, ongoing food supply and colony endurance remain unverified.

## Earlier local acceptance: finite room and suit reserves

The unchanged v0.1.4 runtime completed one reviewed 460→951 continuation: 491 ticks/four commands, 24 paid batches including the prior committed batch, 240 air from 24 water. Every end-of-tick check was breathable across both nights; all seven suits reached 100% and all seven crew/five animals remained fully healthy. Three exact reloads and conserved quantities passed independent review.

At the stop, room pressure was 100% and pressure-adjusted oxygen 18.003%. Only 10.5 water and no packaged air remained; the processor was paused and empty. This accepts the measured finite room/suit reserve, not a universal 24-water recipe, sustained exterior readiness or indefinite endurance. The original tick-144 and tick-384 stops and tick-460 minimum-air checkpoint remain preserved below. The runtime and save version are unchanged.

## v0.1.4: explain air limits and recover finite supplies

- Shared breathing reasons distinguish oxygen concentration from pressure-adjusted oxygen. The hidden inspector explains the failed limit; local-agent observations use the same classification. Gas arithmetic, thresholds and save schema remain unchanged.
- Save import preserves the actual prior speed, including pause, across completion, failure and cancellation. Local browser review confirmed the paused tick-144 import and readable full-width warning.
- The full local gate passed 1,282 checks, zero failures and one intentional skip. After the warning layout changed, only the seven affected presentation checks were rerun and passed.
- Preserve both earlier stops: ordinary livestock play stopped at 144 on home air; a separate paid recovery reached its 384 budget with one ten-air batch and no breathable tick. The reviewed 384→460 continuation produced 40 air from four water in 76 ticks/three commands and reached 12 consecutive breathable ticks. All seven crew/five animals stayed healthy, with three exact reloads.
- The endpoint has exactly 56 room oxygen units, the breathing minimum, and suits at 76.79–78.49%. It establishes bounded recovery only. Exact hosted verification belongs to the [v0.1.4 release record](https://github.com/Jaredcastorena/spacefortress/releases/tag/v0.1.4); the local results above retain their stated scope.

See [atmosphere](docs/atmosphere.md) and [verification status](docs/verification-status.md) for quantities, source scope and remaining work.

## Published v0.1.3: physical bodies and meat meals

Version 0.1.3 collects seventeen development commits since v0.1.2 and the new butchery increment. Hex construction, finite air recovery, crops and meals, native plants, cultivation, veterinary care and inherited traits are included. Local verification covers 1,264 distinct passes and one intentional skip, including the exact repair of one stale recipe-option fixture after the first full run. Focused food/body/interface/integration coverage is 8/49/9/77. See [release readiness](docs/release-readiness.md) and the linked release record for local and hosted scopes.

- Death leaves one physical body while retaining the animal's identity and ancestry. Handlers must collect and carry fresh bodies to a post before processing them; spoiled bodies can be discarded. Age continues through every phase.
- Tame adults can be ordered for slaughter with breeding disabled and no carried brood. Fixed yields are four bristleback meat or three glazefoot meat per adult; naturally dead juveniles yield one. Processing creates 0.25 waste. No skill or trait yield bonus applies.
- Bristlecap braise and Sunberry glaze roast bring the galley to ten recipes. Both combine one meat and one plant ingredient into two prepared units, retaining ingredient age and existing quality rules.
- Schema 46 migrates hex schemas 40–45 without creating food from historical deaths. Square schemas 1–39 remain incompatible and protected for export.
- Focused mechanics and migration checks pass. The ordinary trial stopped on unbreathable home air at tick 144 after two paid posts and two care deliveries, before slaughter or meat; all seven crew and five animals stayed healthy. Complete ordinary chain acceptance remains pending. Fat, bone, hide, fibre, disease, old age and broader food webs remain future work.

See [butchery](docs/butchery.md) for controls, costs and scope.

### Next: habitat air and the ordinary livestock/kitchen journey

Paid water production, wall repair and paid trap construction have ordinary traces through tick 2122. The current infestation is cleared; a subsequent ordinary livestock harvest delivered two curd portions into storage at tick 2167. Full home/suit air recovery remains. Complete that recovery, then verify finite exterior-work demand and air isolation without losing safe habitat conditions. Sustained supply, paid airlock commissioning and a parcel roundtrip remain unverified. Continue only from reviewed physical state to prove ordinary taming, slaughter, body carrying, butchery, ingredient delivery, cooking and eating while keeping the colony safe. This precedes wider ecosystem expansion. The earlier supplied food/breeding trials and the two-night indoor reserve do not replace that acceptance.

## Recent increment: inherited livestock traits

- Individual bristlebacks and glazefoots have inherited thermal preference and metabolic pace. Temperature specialization shifts both limits by up to 5 °C; production speed and nutrition drain move together by up to 20%.
- Actual production, juvenile/adult nutrition, thermal injury and veterinary recovery use the same profile. Yields, work, growth time, brood duration and existing injury/pasture gates remain fixed.
- Conception freezes ordered parent genomes and selected child traits; birth copies that result. Founders vary deterministically without consuming global randomness. Existing hex colonies migrate to balanced current performance, with segregation possible in later offspring.
- Focused domain 49, integration 85 and panel 12 distinct checks pass. First full regression: **1,210 passed, zero failed, one intentional skip**, with 229 dependencies unchanged. An actual old save and supplied family/injury cases migrate without physical changes and reload exactly. One supplied-parent/pasture trial stopped at the first healthy inherited hatchling at tick 301/three commands, with six exact reloads and no physical inventory changes. Folded founder/brood/offspring details, breeding policy and a 390-pixel layout passed browser review. Ordinary herd construction and long-term balance remain unverified.
- Mutation, disease, old age, fibre, wider ancestry rules, fuller ecosystems and ordinary herd-construction/endurance acceptance remain future work.

See [animal traits](docs/animal-traits.md) and [breeding](docs/breeding.md). These systems are included in v0.1.3.

## Recent increment: cultivated ground beds

- Crew plant fungal caps or sunberries using one matching raw-food portion, real delivery and Production work. Watering delivers a finite 0.5 dose; dry or dormant beds keep their progress.
- Managed beds retain moisture and regrow into the existing physical harvest, hauling and cooking chain. Floor absorption, unused doses and removal preserve water through explicit transfers and ledgers.
- Schema 44 preserves earlier hex colonies and labels each bed generation so stale orders cannot target replacement plants. Folded inspector choices keep the map prominent.
- Domain 36/36, panel 12/12 and 113 distinct job/migration checks are covered. Combined regression: 1,177 distinct passes and one intentional skip; two stale schema assertions were corrected after the full run and passed their affected checks. Actual planting/watering cancellation, growing/mature beds, harvest availability and a 390-pixel browser layout passed.
- One fresh-colony propagation-to-harvest cycle passed at tick 853 with six commands and no grants: one raw fungal-cap portion plus one water yielded two portions. Everyone stayed healthy; 24 checkpoints reloaded exactly. Longer-term balance and a complete ordinary livestock/cooking construction chain remain unverified.
- Spreading, wild-soil moisture, orchards, soil chemistry and broad ecosystem balance remain future work.

See [cultivation](docs/cultivation.md) for the physical costs and conditions. These systems are included in v0.1.3.

## Recent increment: livestock health and recovery

- Implemented: species temperature tolerances, persistent fire/thermal injuries, manual medicine treatment and gradual recovery at husbandry posts. Injury and substantial thermal strain pause products, collection, growth and brood development without discarding progress.
- Medics physically reserve, carry and apply one medicine through 20 Medicine work. Treatment covers up to 20 injury; a fed animal recovers at its intact post. Feeding and treatment can share the post, with feeding first; cancellation, death, post loss and transport preserve located supplies.
- Schema 43 adds neutral condition records to earlier hex saves without changing health or granting treatment. Shared actions, observations and named injury/recovery events remain available to local agents.
- Verification: 1,150 Node checks passed, zero failed and one intentional skip. The supplied injured-adult/post trial completed at tick 116: one medicine, ten injury healed gradually, 20 Medicine experience, everyone healthy and five exact reloads. Actual browser treatment/cancel, recovery display, save/reopen and narrow layout passed. A final display-only label correction was verified in the refreshed browser.
- Diseases, detailed wounds/surgery and fibre production remain future work. Physical bodies and meat are covered in the current increment above. The ordinary farming/livestock construction chain and longer-term husbandry balance still need acceptance. Inherited traits are covered above.

See [veterinary care](docs/veterinary-care.md) for the care loop and its scope. These systems are included in v0.1.3.

## Recent increment: flora, livestock and food variety

- Implemented: fungal caps, siltgrain and sunberries; fungus-fed glazefoots producing eggs; distinct bristleback curd; eight initial galley recipes; Production skill gates and four meal-quality tiers.
- Ingredients remain physical goods, with exact food kinds, spoilage ages, animal feed reservations and prepared-meal provenance. Recipe changes preserve committed batches and return incompatible waiting supplies.
- Native lichen, fungal caps and sunberries have persistent biomass, visible growth stages and environmental dormancy. Real Production work gathers mature plants into typed ground goods for hauling and cooking; grazing nutrition reflects actual biomass eaten.
- Schema 42 migrates schema-40/41 hex saves; legacy food, animals and lichen are preserved, with no edible-plant grants. No dependencies or remote assets were added.
- Historical flora regression gate: 1,120 passed, zero failed and one intentional skip. Focused checks cover growth, dormancy, grazing, harvesting, interrupted jobs, migration and structured observations. A fresh colony built a galley and completed gathering→hauling→fungal stew at tick 66 using five commands, with four exact reloads and everyone healthy. Browser checks cover the plant inspector, gathering/cancellation, maturity explanations, save/reload and a narrow screen.
- The previous supplied crop→care→eggs→omelet→eating trial passed at tick 605. Building that entire farming/livestock chain from a fresh colony remains unverified.
- Next ecology depth: wild-soil moisture, plant spreading, orchards and full biomes; diseases, fibre products and more preservation. Physical bodies and meat are covered above. Inherited traits are covered above; connected physical decks remain separate work.

See [food and ecology](docs/food-and-ecology.md) for current recipes and boundaries. This expansion is included in v0.1.3.

## Current direction: hexagonal construction grid

Actual hexagonal terrain and building tiles are implemented, retaining the isometric view. Shared six-neighbor geometry now drives movement, walls, sealed rooms, utilities, livestock boundaries and airlocks, with matching rendering and picking. Schema 40 identifies hex saves; square schemas 1–39 are rejected with their original bytes protected for export. The independent gravity-based elements lab remains square.

**Historical hex baseline:** focused physical and geometry checks, a full regression run of 1,057 Node passes / one intentional skip and retained 26 Python passes, and scoped Chrome checks for real hex rendering, pointer selection, a build ghost, utility overlays and a narrow inspector. Per-edge flow rates are retained, so six neighbors can increase total exchange compared with four.

**Next acceptance:** build and commission a cycling airlock using ordinary finite supplies from a fresh hex colony; move a named parcel through it and return it. The actual held-pointer form submission now passes; the wider outpost endurance/resupply/care journey remains incomplete. The hex grid and experimental airlocks are included in v0.1.3.

Ordinary finite play has reached a preserved **tick-3173 checkpoint**. Mining, manufacturing, replacement-air production, exterior construction, waste containment and a complete care-and-supply cycle have now passed within their recorded limits. All seven founders are healthy, with construction materials restored through real mining and production. The trial also exposed and fixed microscopic refill requests displacing useful hauling. A bounded air-replenishment trial then completed ice processing but reached its time limit with three air batches still pending because of limited power. A one-alloy scrubber repair and a measured battery-charging schedule subsequently finished the three pending batches while keeping everyone safe. A single supplied exterior trip then repaired two damaged solar arrays and restored daytime generation with a full battery, preserving the enclosure materials. Next, acquire enough replacement air, finish the paid enclosure, commission its gas reserve and complete the named-parcel journey. The [verification record](docs/verification-status.md) preserves the intermediate stops and limits.

## Completed within the current scope

### Playable colony and expedition baseline — complete

- Seven original alien founders; duties and skills, food, rest, social needs, housing, injuries and supplied medical care.
- Mining, physical hauling and construction, finite depots, staffed production, food preservation, farming, recycling and livestock.
- Compartment atmosphere and heat, gas distribution and retained exhaust, water plumbing and spills, fire/smoke, electrical circuits, batteries, reactors and wet-fault breakers.
- Supplied two-person expeditions to fixed wreck, comet and solar destinations; physical boarding, finite cargo, salvage return and paid upgrades.
- Isometric presentation with hidden detail drawers, local saves, shared player/agent actions, stable IDs and optional local recordings.

These systems have documented simplifications. The [ordinary colony-to-orbit journey](docs/orbital-colony-loop.md) demonstrates the current playable loop; broader compatibility, performance and feature coverage remain ongoing work.

### Outpost phase one: ownership and persistence — complete and verified

Save schema 37 adds separate arrival/return rosters, wreck residence records, durable shuttle freight and dock imports. Site-qualified reservations, cargo ownership, metadata/spoilage, migration, observations and physical shuttle presence are integrated. Tests cover resident-job preservation, local cargo isolation, physical pickup/return boundaries and rejected invalid state.

The schema37 foundation provided ownership primitives. The v0.1.2 preview now exposes freight, local construction, readiness, residence/return controls and site-local care. Complete ordinary outpost endurance and resupply remain unfinished. The [outpost design](docs/staffed-orbital-outpost-design.md) distinguishes the implemented foundation from those proposed systems; the [verification record](docs/verification-status.md) scopes the accepted tests.

## v0.1.2 preview — implemented systems, remaining acceptance

The v0.1.2 release published the tested schema38 preview at the user’s request. It implements physical freight, wreck construction, measured habitat checks, residence and return selection, site-local crew care and a one-pilot visit to an established wreck for final pickup. The evidence below keeps unfinished gameplay acceptance visible.

| Milestone | Current evidence |
| --- | --- |
| 1. Physical freight | Scoped simulation, ownership, save and player-control checks pass. |
| 2. Supplied wreck habitat | Real freight/construction and bounded commissioning have passed. A complete current-source construction/endurance recipe is pending; gas, heat and night power need further integration. |
| 3. Settlement and resident care | Focused local behavior and real named-resident player controls pass. Ordinary remote care and one complete fresh-colony resident journey remain pending. |
| 4. Delayed resupply and recovery | Physical pickup boundaries and finite parcel recovery pass scoped checks; the complete delayed-supply journey is pending. |

Paid departure loading now refreshes its air target in useful batches. A courier whose personal recovery is blocked can put down the actual parcel for another worker, retaining local job reservations and item metadata. These fixes preserve finite supplies; they do not supply a habitat. See the [evidence index](docs/verification-status.md).

## Playable milestones — acceptance requirements

### 1. Physical freight through shared actions

Expose a cargo manifest, supplied loading and unloading, cancellation and return-passenger selection through the same validated actions used by players and local agents.

**Acceptance:** workers physically move existing goods through reservation, carry, shuttle hold and dock imports. Capacity includes competing commitments; flight service reserves remain protected. Partial loading/unloading, cancellation, dead carriers and save/reload preserve quantities, food ages and item IDs. Rejected orders change nothing.

### 2. A supplied wreck habitat

Authorize local construction at the wreck, with reachable imports, local hauling, a depot, a sealed compartment, power and supplied life support. Reuse existing colony construction and utilities.

**Acceptance:** a fresh colony pays for and transports every required material. Crew build and commission the habitat through normal controls. New rooms begin empty and cold; actual gas, power and heating establish measured safe conditions. Local construction cannot spend distant stock, and a blocked route produces a recoverable delay.

### 3. Settlement and resident care away from the surface

Add explicit settlement controls and extend the existing work, eating, rest, shelter and care rules to residents at their physical site. Keep residence, location and flight membership distinct.

**Acceptance:** a named resident remains after the shuttle departs and continues useful work, eating, sleeping and receiving supplied care while the surface is viewed. Local shortages and hazards affect real needs. Settlement requires actual readiness; assigning residence or changing views never moves a body or refills supplies.

### 4. Delayed resupply and physical recovery

Join freight, construction and care into the first complete staffed-outpost journey. Make remote problems visible through compact site alerts and details on demand.

**Acceptance:** from an untouched colony, establish the habitat, leave a resident, return and deliver another shipment. Delay a later shipment using ordinary controls; show finite food, fuel or other consumed reserves decline and cause observable consequences. Recover by delivering supplies or physically collecting the resident, including a supplied response to an injured passenger. Save through each ownership boundary; remaining residents, jobs and stores stay at the wreck.

### 5. Pressure-cycling airlocks

Experimental automatic cycling is implemented and has scoped physical and control coverage: admit a crew member, close the entry door, recover air into finite storage before exterior release, and refill before opening toward the habitat. It uses gas extractors, pumps, reservoirs, vents and actual electrical power. The [cycling-airlock design](docs/airlock-cycling-design.md) defines the broader acceptance checks; ordinary paid assembly is verified; parcel traversal remains pending. The previous v0.1.2 build had manual doors and vestibules.

**Acceptance:** an ordinary supplied colony builds the assembly and physically carries goods out and back. Doors interlock; gas species, smoke and energy retain actual owners across repeated cycles. A normal cycle wait preserves the crew’s task and parcel. Full storage, empty reserves, power loss, damage and a carried patient produce measured safe pauses or explicit manual recovery. Save during partial transfer and traversal, replay named transitions, and verify compact player controls.

### 6. Connected local vertical decks

**Implemented foundation:** paid stairs, declared floors, floor selection, utility risers, airlocks, production, hauling, care, cultivation and livestock work now retain actual-floor positions. Floor-specific crew fire exposure, wreck shelter and terminal protection have been corrected. The ordinary supplied upstairs build-and-live journey through a full night remains incomplete.

Implement the [local-level design](docs/vertical-slice-design.md): two decks in one settlement, constructed connections, level selection and complete spatial references. Local height and orbital travel remain separate systems.

**Acceptance:** crew carry materials between decks, commission a second compartment and respond to a blocked connection or utility failure. Pathfinding, jobs, atmosphere, liquids, power, care and recordings respect their appropriate vertical connections. Migration preserves the existing floor without granting gas, heat or stock; both decks continue simulating when one is hidden.

### 7. Seeded planets and a wider universe

**First region implemented in v0.1.10:** one stable home planet groups the original sites plus a seeded outcrop and derelict. Finite deposits, route times/costs and debris differ. Both sites complete bounded supplied extraction, construction, return and revisit checks; focused synthetic cases cover independent residence and local work without the shuttle. Survey and action catalogs discover actual sites. Existing saves retain four sites without regenerated stores.

**Planet grouping in v0.1.12:** new worlds contain three planets and eight sites, including a resource landing and derelict at each frontier planet. Every generated destination passes bounded native supplied extraction, paid construction, return and persistent-revisit checks. Planet/site navigation is view-only, and prior four-/six-site worlds remain exact under schema68.

**Local planetary daylight:** new region3 frontier planets have distinct seeded cycle lengths, daylight durations and phases. Their sites and surveyed sectors agree; solar arrays and light-dependent surface plants use the local cycle. Home and older saves retain their previous timing. [Surface temperatures](docs/planet-climate.md) now follow local daylight in new colonies. [Seasonal temperatures](docs/planet-seasons.md) now affect surface heat and native growth; orbital eclipses and seasonal day-length variation remain open. [Lighting rules](docs/planetary-daylight.md).

**Larger maps and satellite survey:** new region3 worlds retain three planets/eight sites while enlarging the home grid to 48 × 48 and remote grids to 32 × 32. Biomes add real native flora, bounded wildlife, finite resources/pools and exterior temperature variation. Paid satellite assembly unlocks a 24 × 12 sector atlas; the known landing reads current physical state, and other sectors use the same generator for initial surveys. Existing worlds remain intact under save76. The bounded paid-launch fixture starts with one explicitly synthetic recovered cell; it does not establish the complete fresh-colony acquisition chain.

**Still pending:** a larger discovery/history system and sustained ordinary habitation. Supplied travel between known remote destinations is implemented in local save87. Prepared survey sectors now support persistent paid first landings and settlement construction. The bounded route check pauses production to retain starter air for travel; it does not prove a self-sustaining colony.

Expand the [upward/outward progression](docs/orbital-progression.md) into generated destinations, persistent planetary identities, multiple settlements per planet, resource bodies and varied debris/solar hazards.

**Acceptance:** the same seed reproduces the same region and its finite opportunities. Survey information supports a meaningful destination choice. Travel consumes real supplies; revisiting preserves depletion, construction and occupants. Creating another settlement does not regenerate existing stores or reset its history.

#### External-planet development and base building

**Confirmed direction:** external planets should support a repeatable resource-gathering and base-building game loop. A supplied expedition has completed the first build, export and return visit. Sustained settlement and repeated trade are still goals.

**Planned progression:**

1. Survey another planet and choose a landing using its resources, flora/fauna, liquids, temperatures and hazards.
2. Prepare a paid expedition with crew, transport reserves and a finite base starter kit.
3. Gather and process local resources through the existing mining, hauling and production systems.
4. Establish a persistent base with storage, power, air, water, food and shelter suited to that environment.
5. Use local output to expand the base; export useful surplus and import supplies the planet cannot readily provide.
6. Grow the settlement into a staging point for further planetary and orbital exploration.

**Current systems increments:** [Personal housing](docs/housing.md) now works at remote bases and on upper floors; assigning a bunk remains separate from residence and physical travel. [Pickup-only trips](docs/supply-runs.md#pickup-only-trips) can collect local goods without an outward shipment, while [two-way supply trips](docs/supply-runs.md#optional-return-cargo) combine delivery and collection. Both use physical remote loading, crew return and home unloading. [Standing surplus collection](docs/standing-supplies.md#collect-surplus-for-home) now selects pickups or two-way trips from real remote surplus while protecting local reserves and pending construction demand. [Crew hydration](docs/hydration.md) connects water supply to actual personal recovery, paid bedside care and travel readiness; focused and compatibility checks are complete, including dependent-patient care priority and automatic hydration recall. Sustained external-base habitation remains open. [Water recovery](docs/water-recovery.md) provides finite waste-to-water processing through ordinary staffing, power and physical delivery, with partial pipe/haul transfers preserving heat. [Construction-aware supply orders](docs/construction-imports.md) can request direct building materials above a configured destination reserve, counting local production and incoming freight before dispatch. [Construction-driven production](docs/construction-production.md) lets refineries and fabricators make pending build materials through ordinary staffed work, including the alloy needed for components. [Construction plans](docs/construction-plans.md) now preserve build intent while local materials and access are unavailable, then start ordinary paid jobs. Equipment plans can now include or reuse a separate paid floor and wait for actual floor completion before reserving their own inputs. [Persistent extraction orders](docs/extraction-orders.md) add per-target repeat counts and finite exhaust requests through ordinary jobs. [Construction-driven extraction](docs/construction-extraction.md) can now gate selected ore sources on unmet building demand. [Usable-stock extraction](docs/extraction-stock.md) adds selected ore/ice targets above held and reserved quantities. Rectangular area selection is implemented in checkpoint107; freehand brush designation remains planned. [Remote power cells and planetary plant daylight](docs/remote-base-essentials.md) support local energy and food production. Checkpoint108 makes [piped water](docs/plumbing.md#inventory-adapters-and-hauling-claims) follow selected crop and meal recipes, so finite orders receive their full water inputs. [Deliberate freight exports from remote bases](docs/remote-freight.md) are implemented in checkpoint104. Gathering, refining, local construction and persistent revisits already have shared mechanisms; a selected manifest can now use the actual remote dock with the existing reservations, crew hauling, holds, capacity, cancellation and saved cargo ownership. The complete ordinary gather/process/build/export journey remains an open milestone.

**Systems approach:** reuse colony jobs, utilities, ecology, crew needs and physical inventories at every base. [Direct producer-output supplies](docs/construction-output.md) allow paid jobs to use unrestricted local output without requiring a depot round trip. Different planets create different supply problems and production opportunities. Bases retain their people, structures, depleted resources and stocks across departure, return and save/reload.

**First journey completed.** The [external base run](docs/external-base-loop.md) used ordinary controls and finite imports. The original crew stalled while loading for the return visit. With hauling assistance enabled, another crew reached the base again at tick 465 and found its construction and resource changes intact. Sustained habitation and automatic resupply need separate checks.

### 8. Materials, tools and deeper production

**Materials in v0.1.16.** Use the [periodic chart](docs/mineral-laws.md) to compare formulas, then choose a supported material in construction or a workshop. Sunwire cuts fast and conducts heat. Frostglass resists wear and insulates. Their processing windows overlap only at 19–22 °C. Ore hardness affects refinery work. [Incoming ore filters](docs/ore-composition.md#keep-seams-separate) can keep seams separate before mixing. The chart predicts 256 formulas and workshops can manufacture four. Free-form synthesis remains open.

**First chain implemented in v0.1.9:** finite extraction, refining, fabrication and workshop manufacture produce alloy/composite tools. Routed pickup, material/quality speed, actual-work wear, same-identity repair and schema64 saves are verified in a bounded staffed scenario. Shared structural properties now extend to floors, walls and doors in v0.1.11. Additional equipment families and deeper industry remain future work.

**Structural materials implemented in v0.1.11:** alloy and composite now share definitions across tools and supplied habitat parts. Floors and structures retain separate owners; composite changes physical construction/repair costs, solid conductivity and wall/door damage. Finite slab heat exchange, native upstairs delivery, cancellation and genuine schema65 migration pass focused checks. Floor collapse and exterior slab radiation remain future work.

**Engineering equipment in v0.1.12:** paid alloy/composite kits improve matching construction and maintenance work, wear only on that work, and use existing physical pickup, stairs, storage and same-identity repair. Stock targets distinguish family/material and committed repairs. Native paid manufacture→pickup→construction→wall repair→kit repair is covered; wider equipment families remain unfinished.

**Power-cell installation implemented in v0.1.13:** one stored cell becomes 100 kJ in one surface battery, including an upper floor, only after a hauler finishes the job. Cancellation and a bank that cannot accept the cell return it. Schema70 preserves schema69. Checkpoint 105 extends the same physical installation path to remote banks with available local stock and workers.

**Fuel synthesis implemented in v0.1.13:** recover solar cells, supply a paid workstation with cells and water, and manufacture fuel under the same skill, power, air, temperature and output-capacity rules as other staffed industry. Finite output can feed existing shuttle preparation and reactor buffers. This is an abstract shared fuel resource, not separate propellant/reactor chemistry.

Expand material properties, distinct manufactured items, recipes, equipment condition and repair from this shared foundation. Track the remaining industry families in the [conversion inventory](docs/conversion-inventory.md).

**Acceptance:** at least one complete extraction-to-tool production chain makes material choice and tool condition affect real work or failure. Items retain identity and properties through manufacture, transport, use, repair and saves. Required inputs and labor cannot be bypassed by an abstract global stock total.

### 9. Persistent history, factions and broader society

**The persistent chronicle** records actual simulation milestones across travel/reload, with linked entity IDs, recent-entry retention and durable first-visit/death facts. Filters stay in the existing Log drawer. This does not generate civilization history or introduce institutions. [Rules and limits](docs/world-chronicle.md).

**The merchant encounter** adds Tether Exchange visits, finite components/cells, physical alloy delivery and paid exchange work. Successful deliveries persist in faction history and reduce later prices after three exchanges. The home Trading panel uses shared actions. Paid exchange, cancellation, expiry, saved continuation and a supplied wreck round trip with purchased freight are verified in bounded cases. Broader factions and markets remain pending. [Trading](docs/trade.md)

**Colony exports** add provisions, ore and ice in return for finite merchant alloy. Existing hauling, food replacement and cancellation rules govern payment. Typed receipts preserve food provenance and ice energy, while older visiting merchants retain their original catalog. This expands the same faction economy; changing markets, broad diplomacy and currencies remain open. [Trading](docs/trade.md).

**First recruitment implemented in v0.1.13:** player-initiated contact, accept/decline, a timed independent ferry and a real ground-pad arrival. A blocked landing waits then diverts. Up to64 stable crew records retain existing people, relationships, claims and goods. Newcomers use ordinary meals, duties, paid industry, housing, social bonds and medical care; they bring no colony supplies. Strict schema72 migration preserves seven-founder saves without starting recruitment. This establishes arrival and integration; births, aging, generations, departures, factions and institutions remain unfinished. [Mechanics and bounded checks](docs/recruitment.md).

Build connected histories, populations, trade and faction relationships on persistent sites and physical logistics. Expand ecology, culture, institutions and threats in bounded slices from the conversion inventory; direct-character adventures remain later scope.

**Acceptance:** a small faction/trade encounter produces lasting consequences for supplies, relationships and recorded world history across travel and reload. Later systems must interact with that history and the colony economy. Background text alone does not satisfy these milestones.

## Standards across every milestone

- Keep the map prominent, controls compact and details hidden until needed. Extend original alien art and readable equipment states with the simulation.
- Preserve finite ownership and deterministic saves. Verify both failure and physical recovery through ordinary play, alongside focused tests.
- Use shared actions, stable entities and named state-change events. Recordings stay optional, bounded and local.
- Keep dependencies small and deliberate; retain offline local play and documented asset provenance.
- Update this roadmap and the evidence index when a playable acceptance passes. The conversion inventory remains the long-term coverage record.
