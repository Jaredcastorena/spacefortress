# Verification status

## Ice heating during a supply flight

**Two units of water from local ice reached the home depot at tick 137.** This was a separate branch from the [Relay K-07 opening](relay-supply.md). Loading that save from schema 160 changed only the header. The trial set a fungalcap stock target of 20, an ice target of six across (17, 14) and (18, 14), and a paid ice processor at (9, 8). At tick 16, once construction finished, the player enabled Daylight only, Auto standby and [Automatic heating](water-supply.md#automatic-heating), then chose Supply workshops with 40 extra water. The only remaining commands advanced one tick at a time.

| Tick | What happened |
| --- | --- |
| 46 | The shuttle launched with 18 breathing mix. |
| 60 | The operator completed 20 work and left 136.6 kJ of heating to the processor. |
| 61–131 | The heater drew 213 kJ over 71 ticks. The operator spent 16 ticks working in hydroponics. The flight crew returned at tick 101. |
| 131 | The batch reached 546.3 kJ. Both units stayed inside the machine. |
| 132 | The original operator returned to finish the batch. |
| 134–137 | A hauler collected two water and delivered both to the depot with 546.3 kJ intact. Depot water rose from 31 to 33. |

The run stopped on that first delivery. The check compared recorded and unrecorded state, replayed observation changes, checked energy and item ownership each tick and reloaded at the handoffs. Chrome opened the tick 60 save and toggled the setting at desktop and phone widths. The earlier two-night trial used a different configuration. This result leaves long-term water balance open.

## Relay K-07 through two nights

**The second crew landed back home at tick 282, during the first night.** All seven founders stayed at full health through tick 600. The [playable opening](relay-supply.md) used seed 74219, regional schema 2 and nine ordinary player orders. After setup, the only input was one `simulation.step` per tick.

| Shipment | Booked | Launched | Unloaded | Returned | Delivered at the wreck |
| --- | ---: | ---: | ---: | ---: | --- |
| First | 1 | 63 | 95 | 118 | 18 breathing mix |
| Second | 178 | 231 | 259 | 282 | 7 breathing mix, 2 food, 2 water, 1 component |

Each trip used two food and one fuel at launch and one more fuel to return. The dock held the full target at the second return and at second dawn. All five later checks found the target met. The launch at tick 231 happened after sunset.

The second battery finished at tick 11. During ticks 220–299 and 520–599, the batteries discharged 3 kJ each tick. The scrubber recycled gas and supplied 0.1 fresh mix every dark tick. **Both nights used the full 240 kJ.** The home room stayed breathable across all 600 readings. There was no stored power to spare at the end of either night.

The farm finished 32 fungalcap batches. The home depot went from 40 water to four and from 160 breathing mix to 56.7. At tick 600 the farm held another two water and the wreck had the two shipped units. No new water was made. Replacing the water, living at the wreck and repeating the trip from the older shortage setup remain separate tests.

The check captured the two-trip result within the original 500-tick budget and continued only for the second dawn. It compared recorded and unrecorded saves every tick, checked item custody and energy, reloaded at travel transitions and reconstructed observations from recorded changes. Chrome imported the opening paused at 1440 × 900 and 390 × 844.

## Holding air back for home

**The shuttle left with one alloy aboard and 160 air still at home.** A fresh regional schema 2 colony on seed 74219 set [flight cost protection](standing-supplies.md#protect-home-reserves-from-flight-costs) on a standing order for the wreck. Two crew needed ten air for departure. The order kept 155 at home. To isolate flight demand we put the scrubber on Recycle only. An unprotected comparison had allowed the booking at 160, enough for the flight but five short of both requirements.

| Tick | What happened |
| ---: | --- |
| 1–31 | Four checks held the shipment. The crew built an atmosphere processor at tick 15 and it received a Supply flights order. |
| 35–43 | The processor made ten air. Six reached the depot at 41. The flight now had enough, but a crew member was still busy. The remaining four arrived at 43. |
| 51 | The order booked one alloy with 170 air available at home. |
| 147 | The shuttle launched. All seven crew had full health and the depot still held 160 air. |

The four orders and 147 steps agreed across recorded and unrecorded copies. The run checked crew and item ownership, energy, save reloads and 37 observation windows. A separate genuine schema 159 save migrated with only its version changed. The focused checks passed 152 distinct JavaScript cases, eight export tests and 44 browser checks each at 1440 × 900 and 390 × 844. The existing two-trip test remains open. This check ended at launch, before arrival, return or a second shipment. It did not combine fresh scrubber demand with flight loading or run a full regression.

## When the first ice seam runs dry

**The second seam restored the usable ice target at tick 97.** On the current regional map for seed 74219, the colony started with no mined ice. We set a minimum of six ice at the original depot and a shared usable target of six across two natural seams. We raised (17, 14) to High, kept (18, 14) at Normal and ordered an ice processor at (9, 8). The crew received no further orders.

| Tick | What happened |
| ---: | --- |
| 1–20 | The preferred seam got the first two jobs. The crew built the processor at 14, mined six ice at 15 and another six at 20, exhausting the seam. |
| 39–52 | Two loads reached the depot. The second seam waited while the existing stock and deliveries covered the target. A hauler claimed four ice for the processor, leaving two usable above the minimum. |
| 53–70 | The second seam got a job against the four-unit shortfall. The processor received four ice at 56 and another two at 65. The miner finished one six-unit batch at 70. |
| 84–97 | A hauler collected the batch and delivered it to the depot. With 12 ice on hand, the second seam waited and kept its final six underground. |

At the 120-tick limit, the depot held 12 ice, the processor held four in its input and two in a batch. That accounts for all 18 mined units. The operator had finished the work, but the batch still needed 37.2 kJ of heat. The run demonstrated automatic replacement of raw stock. No water had come out of this processor yet.

Four setup orders and 120 single steps agreed across the recorded and unrecorded copies. All seven crew finished at full health. Ice totals, item custody, energy, milestone reloads and 31 observation windows passed. The focused checks covered 147 distinct JavaScript cases, eight export tests and 43 browser checks each at 1440 × 900 and 390 × 844. Full regression and repeated settlement cycles remain open.

## Metering through the night

**The scrubber added fresh breathing mix on all 80 dark ticks.** It drew 0.1 units each tick while the room was breathable. Both runs used the same [Urgent processor setup](#sharing-water-by-priority). At tick 125 we loaded that save, enabled [Meter breathing mix](atmosphere.md#meter-breathing-mix) at (7, 7) and stepped to sunrise without issuing another order.

| Home colony measurement | Normal | Metered |
| --- | ---: | ---: |
| Breathing mix made / delivered to scrubber | 20 / 15 | 20 / 15 |
| Fresh mix used before night | 15 | 4.8 |
| Fresh mix used during ticks 220–299 | 0 | 8 |
| Stored in scrubber after tick 300 | 0 | 2.1 |
| Pressure just before night | 88.98 | 86.07 |
| Pressure at sunrise | 88.35 | 87.76 |
| Completed harvests | 1 | 1 |

The metered scrubber received one unit at tick 171, four at 172, six at 198 and four at 235. It started the night with 6.2 units. The delivery at 235 kept it supplied until morning. The scrubber spent another 0.1 at sunrise. Five units stayed protected for crew above the depot minimum of 160. Pressure recovered more slowly with metering, and the room stayed breathable throughout. All seven crew finished at full health.

The batteries discharged 3 kJ and the scrubber recycled gas on each of the 80 dark ticks. Both banks emptied by tick 299. The colony made the same two air batches and harvested the same two fungal caps as in the comparison. Repeated nights, launches and sustained settlement remain open.

A genuine save 158 loaded with only the version changed. One switch and 175 steps agreed across recorded and unrecorded runs. Milestone reloads, physical ownership, energy balance and 44 observation windows passed. All 144 focused JavaScript checks passed. They cover 143 distinct cases because one legacy square save test appears twice. Eight export checks passed. The corrected browser probe passed 50 checks each at 1440 × 900 and 390 × 844, including saved selection, focus and suspension during Recycle only. An initial probe syntax error produced no browser result. Full regression remains open.

## Sharing water by priority

At tick 125 in [the battery run](#an-entire-night-on-batteries), the crew had just installed an atmosphere processor at (8, 8). The farm at (7, 9) had a shorter route from the depot at (8, 10). Both workshops were on Low. We kept the original result and loaded that save once to change only the processor’s priority to Urgent. Both runs stopped at sunrise on tick 300.

| From tick 125 through sunrise | Both Low | Processor Urgent |
| --- | ---: | ---: |
| Water delivered to processor / farm | 0 / 5 | 3 / 2 |
| Breathing mix made / supplied to scrubber | 0 / 0 | 20 / 15 |
| Completed fungal cap harvests | 3 | 1 |
| Dark ticks with battery discharge and air recycling | 80 | 80 |
| Pressure at the scrubber at sunrise | 83.99 | 88.35 |

With Urgent, the processor completed two batches at ticks 151 and 187. Haulers deposited all 20 units of air. The depot retained its minimum of 160 air plus five for the crew. The scrubber used its last delivery at tick 208, before sunset at 220. It recycled air through the night with no fresh supply. Both batteries emptied by tick 299. The room stayed breathable and all seven crew finished at full health.

The last two water deliveries arrived after sunset. At sunrise the processor had started another batch and the farm still held one water. Priority affects both hauling and staffing. A separate [pickup test](../tests/storage.test.js) isolated the route tie, priority change, protected water and in-transit delivery.

One priority order and 175 steps passed recorded and unrecorded comparisons, reloads, item ownership, energy balance and reconstruction across 44 observation windows. This comparison covers one home night. Sustained air replacement, multiple departures and repeated harvests at this setting remain open.

## An entire night on batteries

**Home life support recycled air on all 80 dark ticks.** Two healthy batteries started the night full and spent their last 3 kJ at tick 299. The monitored room stayed breathable. The atmosphere processor never received water, so the colony added no new breathing mix.

A fresh seed 74219, region 2 colony used its three initial components to build a second battery and a parts fabricator. The fabricator made the three components for the ice and atmosphere processors. All five staffed workshops used [Daylight only](power-networks.md#daylight-only-work) and automatic standby. The crew set Quick seal, locked the starting 40 water and 160 air, kept a one-person crew buffer and used [Refill a depot](workshop-supplies.md#refill-a-depot) at the original store. The water order included two extra water. No flight was ordered.

| Tick | What happened |
| ---: | --- |
| 11–20 | Crew finished the second battery at 11 and the fabricator at 20. A shared extraction target of eight ice drew six each from (18, 14) and (17, 15). |
| 52–125 | Three components finished at 52, 76 and 99. The ice processor came online at 71 and the atmosphere processor at 125. |
| 131–219 | The seam at (18, 14) ran out. The crew had mined 18 ice across two seams. Three melts produced six water. The farm took five and the crew buffer protected the remaining one. |
| 220–299 | With no solar generation, the scrubber drew 3 kW for all 80 ticks. All five workshops stopped drawing operating power. The unfinished crop and ice batches kept their ingredients and progress. |
| 300 | Daylight returned. The banks recovered 4 kJ and the ice batch warmed. The check stopped at sunrise. |

The farm finished three batches of fungal caps at ticks 152, 187 and 203. It had one water in the next paid batch and another awaiting use. The atmosphere processor made no air. The room at (7, 7) ended at pressure 83.99. All seven crew finished at full health. The second seam was already in use before the first ran out. This run leaves later handoff, repeat nights, new air deliveries and flight demand open.

At tick 299, the final battery transfer and recycling event both occurred. The end-of-tick power preview showed zero available power because the banks were then empty. The measured transfers and events establish what ran during that tick.

The run used 27 orders and 300 steps. Recorded and unrecorded results agreed, milestone saves reloaded and 76 observation windows reconstructed. A genuine version 157 save migrated with only the version changed. The focused checks passed 150 distinct JavaScript cases, eight export tests and 39 browser checks each at 1440 × 900 and 390 × 844. The browser used the sunset save to check the local countdown, toggle, focus and independent standby setting. Full regression remains open.

## Sharing meltwater

**The farm and atmosphere processor shared four water from mined ice.** Two water became 20 breathing mix. One water and a quarter fertilizer produced two fungal caps. One drinkable water stayed at the new depot for crew.

A new seed 74219, region 2 colony locked the original 40 water, held scrubber inputs during construction and used Quick seal. The original 160 air remained in another depot. By tick 17 the crew had built a cargo depot at (12, 9), an ice processor at (9, 8) and an atmosphere processor at (8, 8). Both processors used [Refill a depot](workshop-supplies.md#refill-a-depot) with that store as their sole output. The atmosphere processor and scrubber drew only from it. The farm could draw from any eligible depot.

The depot buffer covered one person. The initial air target was 15, including five for crew and ten for the scrubber. The initial water target was five, including one for crew, two for the atmosphere processor and two extra. The colony used workshop standby, surplus ice heating, heat storage and one finite seam with an ice stock target of two.

| Tick | Production and delivery |
| ---: | --- |
| 82–92 | Two water finished at 82, reached the depot at 86 and supplied one to the atmosphere processor at 92. |
| 108–135 | The first ten air finished at 108. Haulers delivered five to the scrubber at 132. The scrubber supplied all five to the room over ticks 133–135. |
| 132–149 | Two more water finished at 132. Haulers took one to the atmosphere processor at 147 and one to the farm at 149. |
| 163–174 | A second ten air finished at 163. The farm completed two fungal caps at 174. |

At the first harvest the depot held 15 air, six already claimed for pickup, and one drinkable water. The scrubber input was empty. The room at (7, 7) was breathable with pressure 91.17. All seven people had full health. The new depot still lacked its food target. The selected seam was depleted. Eight ice remained in inventory, including two in a third batch. No night or flight occurred before the stop.

A separate focused check verified that drinking a quarter unit wakes a water reclaimer and that a personal suit refill calls for more air. The colony run used 18 commands and 174 steps. The recorded and unrecorded copies agreed, milestone saves reloaded and 44 recording windows reconstructed. A genuine version 156 colony migrated with only the version changed. All 154 distinct focused JavaScript cases and eight export tests passed. At 1440 × 900 and 390 × 844, 45 browser checks each covered changing the extra water target and reading the resulting order. Full regression and sustained operation remain open.

## Breathing mix through a dedicated depot

**A linked scrubber received six units of newly made air while 160 stayed in another store.** The [wreck flight](#planning-the-wreck-flight) ended with no home atmosphere processor and only three alloy at its original depot. A processor costs eight alloy and two components. This check started with a new seed 74219, region 2 colony and built the equipment early.

The crew paused the farm to isolate water use and held scrubber pickups during construction. They built an atmosphere processor at (8, 8) and a depot at (12, 9). At tick 17 the processor had a single output depot and reported no shortage. Assigning that depot as the scrubber’s only input raised the [linked request](workshop-supplies.md#a-dedicated-air-depot) to ten. The extra target was zero.

| Tick | Observed transfer |
| ---: | --- |
| 24 | The processor started work with one water. A second delivered water remained in its input. |
| 38–45 | One batch produced ten air. Two carriers took six and four units to the new depot. |
| 47–53 | A hauler picked up six and delivered them to the scrubber. |
| 135 | The scrubber had supplied about 0.272 to the room and retained 5.728. Four remained in the depot. |

The run reached its 135-step limit before all ten reached the scrubber. With less than five missing, the scrubber had no further request. The run establishes production and physical delivery from a dedicated depot. It leaves repeat production, overnight demand and competing flights open.

The seven orders and 135 steps agreed with an unrecorded copy. Milestone saves reloaded and 34 observation windows reconstructed. Other checks passed 104 distinct focused JavaScript cases, eight export tests and 33 browser checks at each of 1440 × 900 and 390 × 844. The browser used the tick 17 save. This was a focused check.

## Planning the wreck flight

**One person joined the wreck settlement at tick 767.** The other traveler was on the return roster when the check stopped. Both were still at the wreck.

The crew began at tick 600 with a powered, heated cabin already built at the destination. They used the same visitors, two-person dock buffer and cargo as in the [previous attempt](#loading-both-air-supplies). This time they set a home door to Quick seal, enabled shared shuttle hauling and [budgeted for suit refills](expedition-logistics.md#planning-for-suit-refills). Several settings changed together, so the run cannot isolate the effect of any one change.

| Tick | What happened |
| ---: | --- |
| 600 | Two full suits and an allowance of 40 work ticks each gave a service target of 14. Nine were aboard. Paying for five more and ten cargo air left 19.648 reachable at home, above the chosen minimum of 18. |
| 617 | Four workers finished loading. The hold contained 4 food, 2 water, 10 air and 2 alloy. Service air was separate. |
| 622–658 | The crew requested departure at 622. Takeoff at 658 used one fuel, two food and about 0.571 air for actual suit refills. |
| 680–696 | The shuttle arrived at 680. Both visitors unloaded the hold by 690 and spent the two alloy on a depot at (6, 12), finished at 696. |
| 767 | The cabin was breathable at 5.14°C. The dock still held 4 food, 2 water and 10 air. Both visitors passed the readiness check together and individually. One became a resident. |

The home scrubber at (7, 7) supplied 25.512 units to the room. It started with 5.864 and received all 19.648 left within reach. **It ended with an empty input and was recycling only.** The room stayed breathable throughout the 167 steps. Pressure reached a low of 93.93 and ended at 94.00. All seven crew finished at full health. The order checks the home minimum once. The run ends before the return, an occupied night or a second shipment.

The original save advanced from version 155 to 156 with only its version field changed. The recorded and unrecorded runs agreed, milestone saves reloaded and 42 recording windows reconstructed the observations. The check used eight orders and 167 single steps. Other checks covered 77 distinct focused JavaScript cases, eight export tests and 73 browser checks at each of two viewport sizes. Broader regression coverage remains open.

## Loading both air supplies

**The crew loaded the full hold and brought service air to ten. The shuttle stayed home.** The [previous attempt](#crew-supplies-at-the-wreck) and this one began at the same point in the colony's day, tick 600. They used the same two visitors, destination buffer and shipment of 4 food, 2 water, 10 air and 2 alloy. Only the [home freight option](expedition-logistics.md#loading-flight-air-with-cargo) changed.

| Measure | Ordinary loading | With flight air |
| --- | ---: | ---: |
| Units for the cargo hold | 18 | 18 |
| Extra air reserved for service | 0 | 1 |
| Air delivered to the home scrubber after the order | 24.648 | 23.648 |
| Hauling trips by one worker | 3 | 4 |
| Loading completed at tick | 658 | 680 |
| Departure requested at tick | 665 | 680 |
| Oxygen in each selected suit at that request | 100% | 98.8% |
| Service air aboard / required at tick 780 | 9 / 10 | 10 / 12 |
| Home room pressure at tick 780 | 75.26 | 67.74 |

Each hauler can carry six units. The nineteenth unit needed another trip. When the two suits were each down 1.2 points, refilling them required about 1.143 units of packaged breathing mix. Adding the ten-unit reserve and rounding up gave a target of twelve. The extra fuel and food reached the shuttle at tick 704. The remaining two air were unavailable.

Both attempts stopped after 180 ticks. All seven people were at full health at the second stop. The shipment stayed on board. There was no launch, unloading, depot construction or stationing of residents. The home scrubber was using a finite stock and this check does not establish sustainable pressure.

**Local checkpoint 171 checks.** 96 distinct JavaScript cases, eight export tests and 86 Chrome checks passed. The browser ordered a full load on both 1440 × 900 and 390 × 844 screens. The recorded colony matched an unrecorded copy, including after reload. All 46 observation windows reconstructed. The original colony save migrated from 154 with only the version changing. These were focused checks.

## Crew supplies at the wreck

**The shuttle loaded the full 18-unit shipment. It stayed on the surface because it lacked one unit of flight air.** This journey branched from the [empty cabin](#warming-the-cabin) at tick 600. The crew buffer was set for two people at the wreck landing dock. The home depot had no buffer.

| Tick | What happened |
| ---: | --- |
| 600 | Freight claimed 4 food, 2 water, 10 packaged air and 2 alloy for a depot. The shuttle already held 9 air for flight. |
| 602–638 | Haulers moved the remaining 24.648 air from the home depot into the surface scrubber in five trips. |
| 658 | All 18 cargo units were aboard. |
| 665–689 | Two crew were selected for the wreck. Preflight required 10 air, 2 fuel and 2 food. Workers finished loading the fuel and food. |
| 780 | Flight air remained at 9 of 10. The ten units packed as freight stayed in cargo. All seven crew were alive at full health. |

The run ended at its 180-tick limit. It never reached the dock, tested a depot build or stationed a resident. A destination buffer has no effect on home supplies. A future run needs to keep the scrubber supplied while leaving enough reachable air for preflight.

In separate controlled conditions, two people qualified for a prepared habitat with 4 food, 2 drinkable water and 10 air at either a landing dock or a depot. Hot water failed the readiness check. A tank offered 12.25 packaged air collected only 2.25 with a two-person buffer in effect, including under priority delivery.

**Local checkpoint 170 checks.** 101 distinct JavaScript cases, eight export tests and 72 Chrome checks passed. The browser checks covered 1440 × 900 and 390 × 844. The recorded journey matched a second run without recording. All 46 observation windows reconstructed correctly, and reloads preserved the colony at the recorded milestones. These checks cover the changed systems and save versions. Full regression and sustained habitation remain open.

## Fertilizer from wild lichen

**One cut supplied a full fungalcap crop with all eight starter fertilizer units protected.** A new colony on seed 74219 received four orders before its first tick. Set the home depot fertilizer minimum to eight, set the farm to maintain two fungalcap portions, build a nutrient recycler at (7, 8) and [cut lichen](nutrient-recycling.md#cutting-lichen) at (2, 26). No supplies were added.

| Tick | Result |
| ---: | --- |
| 14 | The crew finished the wired recycler for 6 alloy and 1 component. |
| 28 | A Production worker cut 60 biomass. The patch fell from 84 to 24 and one waste appeared on the ground. |
| 50–75 | Haulers picked up the waste, stored it at the depot and delivered it to the recycler. |
| 76–90 | The recycler used that waste and 0.25 water to produce 0.25 fertilizer. |
| 91–98 | Haulers moved the fertilizer through the depot to the farm. The depot never dipped below eight. |
| 99–115 | Hydroponics used the fertilizer and one water to produce two fungalcap portions. |
| 120 | Both portions reached storage. The farm stopped at its target. Total food rose from 24 to 26. The patch had grown back to 28. |

The two recipes consumed **1.25 water** in total. Machines can also hold buffered water for future work. The two 2 kW machines had power when their batches started. All seven crew kept full health. The run ended on delivery, so repeated growing, meal collection, water recovery and off-world shipments still need verification.

The recorded and unrecorded runs agreed throughout 120 ticks and four orders. Observations reconstructed across 31 windows. Reloads covered assigned work, the cut, both active batches and their products. A prior schema 152 save advanced to 153 with only its header changed. Focused checks covered grazing, fire, cancellation, natural regrowth and malformed jobs. Chrome at 1440 × 900 and 390 × 844 verified inspecting a patch with a grazer, placing a cut order and cancelling it.

## Intercepting the first tibble

**One paid biofilter left 45.75 more portions at home by sunrise.** The earlier [tank delivery run](#filling-the-tank-while-building) and this replay used the same supplied test colony. We loaded the save at tick 299 and reproduced the shuttle return at tick 310. The colony matched the original save apart from its schema number. There were 58 portions in the depot, two at the farm and one tibble on the depot.

The only new command was [Plan biofilter trap](food-and-ecology.md#depot-pest-control) at tick 310. Builders committed three alloy at 311 and completed the trap at (8, 9, 0) at 316. It spent 0.25 food from the depot at (8, 10, 0) to capture the tibble at 320. The first bite in the original run came at 330.

| At sunrise, tick 600 | Original | Trap ordered |
| --- | ---: | ---: |
| Farm output since the shuttle returned | 28 | 28 |
| Portions eaten by pests | 46 | 0 |
| Bait cost in food | 0 | 0.25 |
| Live tibbles | 12 | 0 |
| Stored food | 42 | 87.75 |
| Remaining alloy | 5 | 2 |
| Remaining fertilizer | 0 | 0 |

There was no spoilage. In the separate [heating test](#warming-the-cabin) that continued the original run, tibbles ate all 42 remaining portions. The trap comparison stopped at 600. The farm was waiting for fertilizer, and all seven crew were healthy. Renewable production, food transport and residents living at the wreck are still open.

Recorded and ordinary controls agreed through 301 steps and one order. Observations reconstructed across 76 windows. Reloads included the pending order, paid job, completed trap and capture. Focused checks also cover rejected offers, shared fractional bait, deck isolation, blocked routes and the local warning. Chrome checks at 1440 × 900 and 390 × 844 verified planning from a live warning and reopening the report. The first compact check read the panel before the browser dispatched its toggle event. Both widths passed after the check waited for that event.

## Warming the cabin

**The empty cabin stayed warm, breathable and powered for a whole night.** The cabin had two bunks. Both crew members were still at home, so neither bunk was assigned. Moving them in also requires a reachable depot and accessible reserves of 4 food, 2 drinkable water and 10 packaged air.

The [priority delivery](#filling-the-tank-while-building) save at tick 600 held 45 kJ and a sealed five-hex cabin at −20.31°C. The only command was to enable [heat boost](temperature-and-climate.md#heat-boost) on its climate unit. The target stayed at 20°C. No equipment, supplies or crew were added.

| Measurement | Day, ticks 601–819 | Night, ticks 820–899 |
| --- | ---: | ---: |
| Solar generation | 2,628 kJ | 0 kJ |
| Routine consumption at 7 kW | 1,533 kJ | 560 kJ |
| Extra heating consumption | 535.96 kJ | 0 kJ |
| Curtailed energy | 4.04 kJ | 0 kJ |
| Battery charge at end | 600 kJ | 40 kJ |
| Room temperature at end | 19.90°C | 20.00°C |

The banks filled at tick 711. The boost drew power for 108 ticks starting at 712 and supplied 3,215.74 extra heat units. The room reached the 5°C minimum at 767, 167 ticks after enabling the setting. At the initial gas level, one intact unit at its ordinary rate would need at least 238 ticks even without losses.

During darkness the room ranged from 19.91°C to 20.00°C. The climate unit added 931.44 heat units in ordinary operation. Room heat changed by +11.30 units after all equipment and environmental exchanges. Air pressure ended at 125.99%. The gas network and room together retained 64 units of breathing mix.

Recording and ordinary execution agreed through 299 steps. Checks covered electrical and thermal accounting, gas conservation, saves during boost, the sunset transition and the end of the night. Occupation, sustained supplies and construction from a fresh colony remain open.

## Filling the tank while building

**[Priority delivery](gas-networks.md#priority-delivery) got all 64 air units to the tank before the first sunset. Construction finished 29 ticks later.** The unoccupied cabin had breathable air for all 80 ticks of the second night. It stayed below the 5°C minimum for residents.

The comparison began at the [same tick 173](#powering-the-cabin-through-the-night) with two visitors, 64 units of air, 31 alloy and five components at the dock. The new run requested 64 units of priority air before approving the same 12 construction jobs. Manual recall was due when both deliveries and construction finished, or at tick 400. In both runs the builders returned healthy.

| Measurement | Ordinary refills | Priority delivery |
| --- | ---: | ---: |
| Air delivered to tank | 12 | 64 |
| Air left at dock | 52 | 0 |
| Construction finished and recall issued | 255 | 284 |
| Crew home | 280 | 310 |
| Power through second night | 80 / 80 ticks | 80 / 80 ticks |
| Pressure at tick 600 | 20.73% | 108.66% |
| Temperature at tick 600 | −19.98°C | −20.31°C |

Ten six-unit parcels and one four-unit parcel reached the input buffer by tick 217. The tank finished loading at 219. When the first blackout began, 35.18 units had reached the room and 28.82 remained in the network. No breathing mix escaped. After power returned at 300, the air first met breathing requirements at tick 314. The batteries held 40 kJ at the end of the second night. Sunrise added another 5 kJ.

At sunrise 62.99 units were in the room and 1.01 remained in the line. Raising the temperature to 5°C at that gas level would require about 2,850 more heat units. At 12 units per tick, one intact climate unit would need 238 more powered ticks even with no heat loss. During the second night it provided 960 heat units, but the room retained only about 723. The cabin also lacked a reachable depot and the required food, water and air reserves.

A [separate supply test](../tests/priority-air-visit.test.js) began one tick before arrival with 12 air units on board. Without a build job, the visiting crew used the booked stop to unload and deliver air. A mid-delivery save continued identically and the crew began boarding before the deadline. Other cases cover manual recall, exhausted stock, urgent construction and timeout. These tests leave production, launch, resident provisions and occupied service open.

After an interruption, the first 140 actions replayed identically at nine saved checkpoints. The remaining 290 steps started from the matching crew-return save. Together they covered 427 simulation ticks and three commands, with recorded and unrecorded states compared throughout.

## Powering the cabin through the night

**After one full charging day the scrubber, vent and climate unit ran through 80 dark ticks. The empty cabin was still unsafe to occupy.**

The test branched from the [Recycle only cabin](#keeping-air-deliveries-outside) at tick 173 with two builders already on site and 64 units of air at the dock. Setup moved 31 alloy from home and supplied five components at the dock. One [full extension](power-networks.md#plan-for-a-full-night) order created 12 paid jobs. Crew installed a cable through the wall, one solar array, five floors and five banks. Construction finished at tick 255. Both builders were recalled then and returned healthy at 280.

| Phase | Powered ticks at 7 kW | Generation | Consumption | Charge left |
| --- | ---: | ---: | ---: | ---: |
| First night, 220–299 | 0 / 80 | 0 kJ | 0 kJ | 0 kJ |
| Day, 300–519 | 220 / 220 | 2,640 kJ | 1,540 kJ | 600 kJ |
| Second night, 520–599 | 80 / 80 | 0 kJ | 560 kJ | 40 kJ |
| Sunrise, 600 | 1 / 1 | 12 kJ | 7 kJ | 45 kJ |

The circuit reached the quoted 560 kJ at tick 411 after 112 daylight ticks. Storage filled at 419. The arrays curtailed 500 kJ over the day. Battery transfers and the energy ledger agree.

Two deliveries of six air units reached the tank at ticks 176 and 255. The remaining 52 stayed at the dock. The room stayed sealed and lost no gas. By tick 600 pressure reached only 20.73% and the warmest reading was −19.98°C. This test covered construction and charging with supplies in place. Ordinary freight, adequate filling and occupied operation remain open.

The 429 actions included 427 ticks, approval and recall. Recorded and unrecorded states agreed, with ten save checks and 107 reconstructed recording windows. Focused checks covered both quote sizes, pending and stale orders, payment boundaries, observation changes and the two screen layouts.

## Keeping air deliveries outside

**[Recycle only](atmosphere.md#recycle-only) eliminated all five door losses. At nightfall, less gas had reached the room.** The vent lost power while 21.41 units were still in the supply line.

The comparison used the [two-crew cabin](#building-the-two-crew-cabin) save from tick 110, immediately after the equipment orders. The visiting crew and 64 units of breathing mix were already at the wreck. The save migrated from 149 to 150 with only the header changed. All subsequent commands matched the original trial except for switching the scrubber to recycling only when it finished at tick 159. The team finished the cabin at 173, lost power at 220, recalled at 233 and returned at 256 with both crew at full health.

| Measurement | Normal refills | Recycle only |
| --- | ---: | ---: |
| Packaged air delivered indoors | 18 | 0 |
| Air loaded into outside tank | 46 | 64 |
| Air released by vent | 32.87 | 42.59 |
| Air lost through door | 5.64 | 0 |
| Air retained in supply line | 13.13 | 21.41 |
| Gas in room on return | 45.23 | 42.59 |
| Peak room pressure | 70.03% | 65.67% |
| Warmest temperature | −46.20 °C | −47.14 °C |

The crew cleared the doorway at tick 162. The outside tank loaded 32 batches from 177 through 208. The cabin stayed sealed while the vent supplied it. Both runs used 412 kJ locally. Pressure, oxygen and temperature remained unsuitable for residents. The next question is how much storage the three devices need to stay powered through the night.

The comparison used 148 commands across 146 ticks with 37 recording windows and eight save checkpoints. Checks covered reconstructed observations, parity with recording off, energy, gas species and inventory custody. Separate tests confirmed CO₂ conversion, smoke filtration, buffered heat retention, delivery completion and the effect on air orders. The cabin trial did not exercise sustained occupation.

All 93 focused and affected JavaScript cases and eight export tests passed. Chrome checked the toggle, focus and pause/resume behavior at 1440 × 900 and 390 × 844. The full regression suite was outside this check.

## Building the two-crew cabin

**Jun and Remy built the [five-hex cabin](construction-plans.md#two-crew-cabin) and returned healthy. The cabin remained unsafe for residents.** All three devices ran together from tick 173 through 219. At nightfall the two solar arrays stopped producing and the circuit had no storage. The warmest reading was −46.20 °C. Oxygen partial pressure remained too low.

The construction test began with a visiting team already at the wreck. The fixture placed 68 alloy and four components in dock imports and transferred 64 units of packaged air from home stock. The trial covered physical hauling, construction, heating, power, air movement and the trip home. Producing this stock and flying it out still need verification.

| Tick | What happened |
| --- | --- |
| 0 | Accepted 18 shell orders and enabled debris cover |
| 98 | Crew installed the door and Quick seal was selected |
| 110 | The five-hex room was sealed. Accepted nine equipment orders, including the tank floor |
| 173 | All 27 jobs finished. Both bunks, the vent, scrubber and climate unit fit inside |
| 219 | Pressure peaked at 70.03% with all three devices on one circuit |
| 220 | Night cut power to all three devices |
| 233–256 | Recalled the team. Both crew returned at full health. Pressure was 69.81% and temperature was −46.90 °C |

The outside tank loaded 46 units. The vent delivered 32.87 and the network retained 13.13. Direct deliveries to the scrubber supplied another 18 units indoors. Five door openings lost 5.64 units, leaving 45.23 in the room. The network itself lost none. The result leaves sustained occupation, night storage and a warm breathable room open.

The run covered 261 commands and 256 ticks. All 65 recording windows reconstructed the observations. Checks covered physical ownership, all paid orders, gas by species, electrical energy and parity with recording off. One planning test caught an isolated existing pipe being accepted as part of a new route. The correction requires a fresh line or a complete matching set of ports and orders. All nine saved stages loaded with the correction. Both approvals reproduced the exact saved states. The full trip ran before that correction.

Across the two revisions, 78 distinct focused and affected JavaScript cases passed, plus eight export tests. Chrome checked shell and equipment approvals, placement lists and installed state at 1440 × 900 and 390 × 844. The full regression suite was outside this check.

## Supplying a room through the wall

**The [outside tank](gas-networks.md#external-gas-supply) supplied air with the door closed.** Pressure rose to 45.47% and temperature reached −50.65 °C at the end. Neither reading was safe for occupants.

The second flight started from the first [debris cover](#debris-cover-on-two-visits) return at tick 184. The dock already held five units of air. Jun and Remy brought another three alongside 13 alloy and two components. This flight tested a new route with a different payload from the scrubber trial. The room had only one floor hex, now occupied by the vent.

| Tick | What happened | Air in room | Pressure |
| --- | --- | ---: | ---: |
| 271 | Haulers finished unloading at the dock | 0 | 0% |
| 304 | The last worker cleared the Quick seal door | 0 | 0% |
| 337 | The tank completed the five paid construction jobs | 0 | 0% |
| 345–349 | The tank loaded eight units in four batches. The vent first supplied gas at 346 | — | — |
| 351 | Recall, 80 ticks after delivery | 1.41 | 10.48% |
| 356 | Shuttle departed | 2.77 | 20.74% |
| 378 | Both crew returned home at full health | 5.99 | 45.47% |

All 33 vent deliveries occurred with the door shut. The remaining 2.01 units stayed in the network. The room lost no supplied oxygen or inert gas, and the network recorded no leak. The crew stayed outside during loading. Most pressure gain came after recall. Sustained occupation, heating, CO₂ removal and overnight power for the combined equipment remain open.

The trial used 200 commands over 194 ticks. All 49 recording windows reconstructed the observations. Recorded and unrecorded states matched, including save continuations. Checks covered item ownership, local electrical energy and gas balances by species.

All 74 focused and affected JavaScript cases and eight export tests passed. An initial panel test expected a distant circuit when the fixture contained no generator. Separate cases now cover missing generation and a distant source. Chrome checked the proposal, planning action and installed vent at 1440 × 900 and 390 × 844. These were focused checks.

## Clearing a Quick seal door

**Idle waiting in the doorway dropped to zero. Most of the air loss remained.** This comparison starts from the [second visit](#debris-cover-on-two-visits) at tick 290, immediately after the crew installed the scrubber. Both builds used the same save, the same 88 single ticks and the same recall at 342. Only ticks 291–378 are in the table. The earlier count of 41 idle ticks covered both trips, including construction.

| Reading | Before | With idle clearance |
| --- | ---: | ---: |
| Ticks with an idle crew member in the doorway | 28 | 0 |
| Ticks with any crew member in the doorway | 32 | 7 |
| Breathing mix supplied | 16 | 16 |
| Gas lost through the door | 11.38 | 11.15 |
| Gas left inside | 4.62 | 4.85 |
| Peak pressure | 38.51% | 45.23% |
| Final pressure | 35.16% | 37.11% |
| Final temperature | −49.82 °C | −48.80 °C |
| Breathable ticks | 0 | 0 |

At tick 291 Remy stepped from (6, 6) to (7, 6) and the [Quick seal door](atmosphere.md#leakage-and-doors) closed. Jun continued hauling. Six later openings vented gas. One was a turn back at the threshold. Jun stepped into the doorway at 318 and headed back to the dock at 319 for debris cover. This released 2.29 units even though Jun never entered the room on that approach. Both travelers sheltered at 325 and returned home at 378 without injury.

Door events accounted for all 11.15 lost units. The scrubber drew 237 kJ in both builds. The room remained cold and below the breathing threshold. To reduce losses further, test supplying gas without opening the door for each delivery. Heating and overnight service at the combined load remain open.

All 62 focused JavaScript cases and eight Pages tests passed. Recorded and unrecorded states matched, with 23 recording windows reconstructed. This comparison isolates the last part of one visit. It does not establish a complete settlement or a new two-trip run. The door inspector text was checked in panel tests. No new browser or full regression run was made.

## Debris cover on two visits

**Jun Park and Remy Cross completed both trips without injury.** The new colony used region 3, seed 74219 and the [same plans, crew, supplies and orders](#first-sealed-room-on-the-wreck) as the previous colony, with [automatic debris cover](staffed-orbital-outpost-design.md#working-through-a-debris-pass) enabled before departure. The first shipment again reached the dock at tick 95.

| Tick | Result |
| --- | --- |
| 124–130 | Jun walked six steps and Remy walked four to the dock. Both held there through the pass and retained their paid wall and solar jobs. |
| 140–156 | Remy finished the array at 140 and Jun finished the wall at 142. Remy completed the floor and sealed the room at 156, nine ticks later than in the exposed run. |
| 184–261 | The crew returned home at 184. The same team could fly again. Six alloy, one component and 11 air were aboard at 200. The shuttle launched at 239 and arrived at 261. |
| 262–290 | Unloading began at 262 and finished at 271. Jun installed the cable beneath the door at 281. Remy finished the scrubber at 290. Together the seven builds used 19 alloy and one component. |
| 300–325 | The scrubber gained power at dawn and supplied its first two units of air at 305. Both visitors walked back to the dock from 319 and took cover at 325. |
| 342–378 | The crew were recalled at 342, left at 356 and arrived home at 378. All seven founders had full health. |

The manual recall timer started when the freight left the shuttle hold at 262. This gave the crew **71 ticks after unloading**. A future 80-tick post-delivery comparison should use the completed unload event.

**The room still failed the habitation check.** Visitors were inside for six ticks in total. The compartment never became breathable or warm. An idle crew member stood in the doorway on 41 ticks. Quick seal closes only once the doorway is clear. The following measurements separate the two limits.

- **Air** — All 16 units reached the scrubber. The door vented 11.38 and 4.62 remained. The gas balance matched every tick. Pressure peaked at 38.51% of normal at tick 347 and ended at 35.16%.
- **Heat and power** — The array supplied the 3 kW scrubber for 79 ticks, using 237 kJ. The temperature rose from −60 °C to −49.82 °C. This one-hex room has no climate unit. Overnight electrical service with heating remains open.

The run ended after 378 single ticks and 394 commands. Recorded and unrecorded states matched through 95 windows. The focused checks passed 76 distinct JavaScript cases. A timing assertion initially expected the diversion to end during the impact tick. It now checks release on the following tick. Six genuine prior saves migrated with only the version changed. A separate five-tick comparison matched the earlier build with cover off. Chrome passed 106 checks across 1440 × 900 and 390 × 844, including toggling the control before launch and during work. All eight Pages tests passed. Full regression and physical touch remain unverified.

## First sealed room on the wreck

**The crew built a sealed room. Both builders needed treatment before they could take the second flight.** This was a fresh colony on region 3, seed 74219, separate from the [overnight power trial](#planning-for-a-full-night). The two results belong to different colonies.

The crew reused three intact walls at (5, 4), (6, 4) and (7, 4). The first supply run carried 13 alloy and five units of packaged air, with a 150-tick construction stop. The surface door at (10, 12) used Quick seal. Hauling assistance was set to the shuttle.

| Tick | Measured result |
| --- | --- |
| 63–95 | Jun Park and Remy Cross launched, arrived at Relay K-07 at 85 and finished unloading at 95. |
| 109–129 | The builders finished the door at (6, 6) and two walls at (5, 5) and (7, 5). These cost seven alloy. |
| 130 | Debris struck both builders outside shelter. Each lost four health and had four points of untreated injury. |
| 131–147 | The solar array at (6, 7) cost five alloy. The floor at (6, 5) cost one. The floor formed a sealed one-hex compartment at −60 °C and zero pressure. |
| 148–175 | The door opened during departure. The room sealed again at 151, the shuttle left at 153 and both builders returned home at 175. |
| 191 | The next load of six alloy, one component and 11 air was aboard. Launch with the same pair was rejected because Jun needed treatment. Remy was also injured. |

The second launch attempt left the save byte-for-byte unchanged. The cable and scrubber remained plans. All five units of delivered air were still at the wreck dock. No gas entered the room, no one occupied it and the array had no electrical load. [Debris protection](staffed-orbital-outpost-design.md#working-through-a-debris-pass) and a way to treat returning crew matter even before pressurization.

All seven founders survived. The run stopped on the rejection after 204 commands including 191 single ticks. The recorded and unrecorded runs matched through the last tick. Observation changes reconstructed 47 four-tick windows and a final three-tick window. This verifies construction and the launch refusal. Air delivery to life support, heating, occupation and night power in this configuration remain open.

## Planning for a full night

The [first crew returned](#power-after-the-builders-leave) at tick 146 on the region 3 map for seed 74219. This trial branches from that same homecoming. It preserves the original outage run as a comparison. The wreck already held the paid 4 kW array, a bank with 27 of 120 kJ and a life support unit drawing 3 kW.

The [night planner](power-networks.md#plan-for-a-full-night) found two independent shortages. The bank lacked 120 kJ of capacity. The array generated 20 kJ less than a full cycle required, even with a whole day to charge. The crew accepted the proposed placements and changed the standing check interval from 360 to 60 ticks. This made the order eligible for a fresh check. All other settings, including the 120-tick construction stop, stayed the same. There were no further interventions.

| Tick | What happened |
| --- | --- |
| 147–234 | The second shipment reserved 10 alloy and one component, launched at 206 and unloaded at 234. |
| 241–252 | Jun Park finished the floor at (4, 10). Remy Cross finished the array at (5, 9) at tick 247. Jun finished the bank on the new floor at 252. |
| 253–299 | There was still only 1 kJ stored. The remaining 47 dark ticks went without power. Both builders returned home at 275. |
| 300–347 | At dawn the arrays generated 8 kW. The load took 3 kW and the balance charged the banks. Both reached 120 kJ at tick 347. |

**The next full night had no outage.** The banks held 240 kJ at sunset. With no visitors or local generation, life support consumed exactly 3 kJ on every tick from 520 through 599. At 599 the final withdrawal left the banks empty. The panel then showed zero available for another tick. The energy ledger and recorded transfers confirm the last tick was paid. At tick 600 sunlight covered the load and restored 5 kJ to storage.

| Night | Energy at sunset | Forecast | Actual powered ticks | Energy remaining |
| --- | ---: | ---: | ---: | ---: |
| During expansion | 100 kJ | 33 | 33 of 80 | 1 kJ |
| After a full day | 240 kJ | 80 | 80 of 80 | 0 kJ |

This verifies electrical service for one full local night at a steady load. There is no margin for a longer night or another device. The site remains exposed to vacuum. A sealed room, breathable air, safe temperatures and sustained habitation are still open.

The trial ended at tick 601 with seven founders alive. From tick 146 it used 457 commands, including 455 single ticks. Across 114 recording windows, the recorded and unrecorded states matched. A four-tick window hit its 2,000-record limit during water phase changes. Replaying that window with a higher local allowance matched the entire recorded prefix and the exact tick 350 save before the remaining steps continued. In-game recording limits are unchanged.

All 153 focused JavaScript cases passed. Seven prior saves loaded byte-for-byte and a separate five-tick comparison matched the previous build. Seven export tests initially passed. Adding the planner to the asset manifest fixed the eighth. Chrome passed 280 checks across 1440 × 900 and 390 × 844 layouts, including submission of the displayed offer. Physical touch and full regression remain unverified.

## Power after the builders leave

**One shuttle load paid for a working circuit on the wreck.** Jun Park and Remy Cross installed a solar array, battery and life support on a fresh map. All three shared a single circuit across adjacent hexes. The [destination power](power-networks.md#destination-power) report forecast 33 powered ticks of darkness. The bank delivered exactly that before a 47-tick outage. Power returned at dawn without crew intervention.

| Site on the wreck | Work completed | Cost | Completion tick |
| --- | --- | --- | --- |
| (6, 11) | Floor | 1 alloy | 103 |
| (5, 10) | Solar array | 5 alloy | 109 |
| (5, 11) | Floor | 1 alloy | 110 |
| (5, 11) | Battery bank | 4 alloy, 1 component | 122 |
| (6, 11) | Life support | 5 alloy, 1 component | 123 |

The trial used seed 74219 on the current region 3 map. At tick zero the colony set Quick seal at home (10, 12), enabled shuttle hauling assistance and planned the three devices with alloy floors for the battery and life support. A standing order included planned construction with no additional stock targets. It kept 30 air, eight food and four fuel at home for dispatch, allowed a [120-tick construction stop](supply-runs.md#construction-stops) and used a 360-tick check interval. There were no further player orders.

The crew launched at tick 64 and unloaded all 16 alloy and two components at tick 96. Boarding began at 123. Both workers were home by 146, with 27 kJ already stored at the wreck. At 147 the empty site generated 4 kJ, spent 3 kJ on life support and banked 1 kJ.

| Tick | Supply to life support | Stored energy at the end |
| --- | --- | --- |
| 219, last daylight tick | 3 kJ | 100 kJ |
| 220–252, on battery | 3 kJ per tick | 1 kJ |
| 253–299, insufficient charge | 0 kJ | 1 kJ |
| 300–301, daylight restored | 3 kJ per tick | 3 kJ |

The wreck generated 448 kJ, used 393 kJ, curtailed 52 kJ and retained 3 kJ. All 132 recorded battery transfers matched changes in storage. The spare 1 kJ at night could not cover a full 3 kJ tick. **The wreck is still exposed to vacuum.** This measured electrical service to a scrubber. Crew survival in a sealed habitat and uninterrupted overnight service remain open.

The trial stopped at tick 301 after 307 commands including the single-tick advances. All seven founders were alive. Recorded and unrecorded states agreed throughout, with exact reloads at transitions and 76 reconstructed recording windows. Seven older save 148 snapshots also reloaded byte-for-byte. A separate five-tick comparison matched the previous build.

In focused verification, 180 distinct JavaScript cases passed. One current-save test initially required the obsolete version 117 and passed after it used the exported save version. Its byte comparison, resident list and water shortage checks remain intact. Eight export tests passed. Chrome passed 244 checks on daylight, night and outage snapshots at 1440 × 900 and 390 × 844. Physical touch and full regression remain unverified.

## Building on the second delivery

**Jun Park carried one alloy from the dock to the floor site and finished the floor at tick 302.** Both visitors were home by tick 325. Reloading the colony after their return preserved the floor at wreck (5, 11). All seven founders were alive.

| Tick | What happened |
| --- | --- |
| 1–119 | The first shipment carried 18 air. The crew left the wreck as soon as unloading finished. A floor plan placed after their return added one alloy to the next order. |
| 179–296 | The second booking included seven air, two food, two water, one component and the alloy. The crew unloaded at tick 296. The [construction stop](supply-runs.md#construction-stops) allowed work until tick 332. |
| 297 | The plan became a paid build job. The dock held no alloy. Jun carried the one alloy for that job. |
| 302–325 | The floor was complete. The crew started boarding early, departed at 303 and returned at 325. The dock held all 25 air, two food, two water and one component. |

This fresh colony used seed 74219, region 2, Quick seal at home (10, 12) and shuttle hauling assistance. An air processor at (8, 8) switched to Supply life support at tick 15. The [standing order](standing-supplies.md#building-during-a-visit) sent crew 2 and 4 on a 60-tick check interval. It included construction costs, advance preparation, home replenishment and a 36-tick construction stop. Home reserves were 30 air, eight food and four fuel.

**Limit** — The processor used starter water. Home had 19.57 reachable air against its target of 30 when the second return ended the trial. The separate mined-water shortage below and sustained occupation of the wreck remain open.

The trial used 331 commands including 325 single ticks, within the 520-command and 500-tick limits. Recorded and unrecorded play agreed through 82 recording windows. Four saved construction and return states reloaded exactly. Eight invalid variants of the paid job state were rejected.

There were 384 distinct passing JavaScript cases in the focused checks. Two historical comparisons first failed on the legacy calendar field. After verifying and excluding only that field from the comparisons, both original continuation hashes matched. Seven previous-version saves loaded with only the schema number changed. A separate previous-version colony matched for five ticks. Eight export tests and 178 Chrome layout checks passed at 1440 × 900 and 390 × 844. Full regression and physical touch testing remain open.

## Water supply across two trips

**The crew made both returns. The dock was seven air short.** The first version of [Supply workshops and flights](workshop-supplies.md#supply-workshops-and-flights) delivered 18 breathing mix, two food, two water, a component and an alloy to Relay K-07. The standing order requested 25 breathing mix. All seven founders survived. The run stopped at the 500-tick limit.

| Tick | What happened |
| --- | --- |
| 49 | A merchant received four alloy and paid two components. Building the ice and air processors used the three starter components. |
| 61–183 | The first booking followed a crew conflict. The shuttle took 18 air, departed at 128 and returned at 183. A new floor plan added one alloy to the remaining need. |
| 212–223 | The first melt produced two water. A hauler put both units in the linked depot at 216. The air processor received them at 223. |
| 229–299 | Neither processor had power. The second shipment booked at 243 with 11 air accessible at home. It omitted air and took the food, water, component and alloy. The ice deposit was exhausted at 243. |
| 300–337 | Power returned. The first ten air finished at 305 and the second crew returned at 337. |
| 358–485 | Two further melts completed. The air processor received water at 365 and 464 and completed its sixth batch at 485. |
| 500 | A fourth melt was still in progress. Home had four accessible water against 16 requested and 20 air against 30 requested. Two later checks at 397 and 457 had found no surplus air to send. |

The crew carried all six units of melted water through the selected depot to the air processor. Those six paid batches made 60 breathing mix. Home consumption continued throughout. The extra alloy is still at the dock and the floor awaits construction.

<details>
<summary>Colony setup and checks</summary>

Start from the [home replenishment setup](#home-replenishment-after-two-shipments) on seed 74219 and region schema 2. Keep the door setting and shuttle assistance. Contact a merchant and order components when the merchant lands. Put the refinery on standby and link farm inputs to the original depot. Build a depot at (10, 8), an ice processor at (9, 8) and the atmosphere processor at (8, 8) in that order. Keep the same cargo and add 16 water to the maintained home reserves.

On installation, choose **Supply workshops and flights** with six extra water on the ice processor and enable standby, surplus heating and heat storage. Set **Supply life support** with zero extra air. Link ice processor output and air processor input exclusively to the new depot. Set extraction at (17, 14) to keep two ice in stock. Plan the same floor at the first return. Use the previous run’s safety and booking checks and verify the finite ice and power balances every tick.

The run used 519 actions under limits of 500 ticks and 520 actions. It matched an unrecorded simulation with reloads at phase changes. All 126 recording windows reconstructed. The full air target check failed and the initial run ended there.

</details>

**Dedicated depot correction.** The first version counted unrelated stored water even when the air processor could draw only from an empty linked depot. The corrected forecast requested one melt on paused copies at ticks 166 and 183. By tick 212 the output or its delivery covered that route. A separate powered test began with two ice at the machine. Workers melted and delivered both water units through the linked depot while all 40 water in the original store remained untouched. No second long run was made. Meeting both air targets under these conditions remains open.

**Local checkpoint 155 checks.** Across the initial version and the route correction, 357 distinct focused JavaScript cases passed. The correction passed 33 targeted cases after a simulated operation received its missing source list. Six previous saves migrated unchanged apart from version. Seven water-run snapshots were compared without advancing them. Chrome passed 204 checks on the revised interface at 1440 × 900 and 390 × 844. The eight Pages tests passed. Full regression and physical touch remain unverified here.

## Home replenishment after two shipments

**Home air recovered to 39.70 at tick 387.** The processor used six water to make 60 breathing mix. Two automatic trips delivered all 30 originally requested units plus one alloy for a floor planned after the first trip. All seven founders survived. The floor still awaited a builder.

| Tick | What happened |
| --- | --- |
| 15 | The home atmosphere processor came online. The colony switched it to Supply life support with zero extra target. |
| 96–119 | The first trip delivered 18 breathing mix. When the crew returned, a new floor plan at Relay K-07 added a one-alloy requirement. |
| 179 | The second booking included that alloy alongside seven breathing mix, two food, two water and one component. |
| 225–300 | Reachable air fell to 27.57 at tick 225. The processor lacked power from ticks 229 through 299. The crew delivered the second load at tick 296. |
| 308–319 | One batch restored the target briefly. By the second return only 25.57 air remained available at home. |
| 347 | Accessible stock reached a low of 11.57. Ten more units were in transit to storage. |
| 379–387 | The order found the remote target covered. The sixth batch finished at tick 387, bringing reachable air above 30. Ten of the 39.70 units were still at the processor. |

**What the setting changed.** On a paused copy at tick 319 the crew had no flight to service, and the scrubber needed no refill. With [Replenish home reserves](standing-supplies.md#replenish-home-reserves) on, a shortfall of 4.43 air called for one batch. Turning it off removed the request. Turning it back on restored that request. The stock and trip record remained unchanged.

**Limits.** This is a production target. Stock can drop below it while a crew member hauls water or the workshop lacks power. The home colony had nine accessible water at the stop. Sustained water production, completing the planned remote floor and long-term settlement remain open.

<details>
<summary>Reproduce the replenishment run</summary>

Start a fresh colony with seed 74219 and region schema 2. Use the [two-trip setup](#two-automatic-round-trips) with these changes.

1. After enabling shuttle assistance and before configuring the standing order, send `job.order` with `{"site":"surface","x":8,"y":8,"z":0,"kind":"build","building":"atmosphere"}`.
2. On the standing order also set `includeConstruction` and `maintainReserve` to true. Keep the original targets, reserves, crew, interval and advance preparation.
3. When the processor is built, send `production.order` with `{"site":"surface","x":8,"y":8,"z":0,"mode":"air","limit":0}`.
4. At the first return, send `construction.plan` with `{"site":"wreck","x":5,"y":11,"z":0,"building":"floor"}`. Include the outstanding plan in the second booking’s target check.

Use one-tick steps and the same safety, custody and recording checks as the two-trip setup. Stop on the first failure, at 500 ticks, or once both trips have returned, a paid batch has finished and at least 30 breathing mix are reachable. Check the delivered goods, payment and surviving crew at the stop.

</details>

**Local checkpoint 154 checks.** All 97 recording windows reconstructed. Each step matched an unrecorded colony with reloads at phase changes. All 216 distinct focused JavaScript cases and eight Pages tests passed. Four save 145 states migrated unchanged apart from version. A five-tick comparison matched the prior engine with replenishment off. Chrome passed 124 checks across 1440 × 900 and 390 × 844. Full regression and physical touch remain untested here.

## Two automatic round trips

**Both selected crew returned home at tick 273.** One configured standing order delivered 25 breathing mix, two food, two water and one component to Relay K-07. The 18-unit hold required two shipments. All seven founders were alive when the second trip ended.

| Trip | Booked | Departed | Delivered | Crew home | Goods delivered |
| --- | ---: | ---: | ---: | ---: | --- |
| First | 1 | 64 | 96 | 119 | 18 breathing mix |
| Second | 179 | 222 | 250 | 273 | 7 breathing mix, 2 food, 2 water, 1 component |

The second booking followed the first return by exactly 60 ticks. Each trip spent one fuel outbound, one fuel returning and two food at launch. The dock held all four requested quantities at the second return. The next check was scheduled for tick 333. The run stopped immediately at the second completion.

**Home stock still needs attention.** The order left 136 and 51 units of accessible breathing mix at the two bookings, respectively. Both covered the 30-unit home reserve and outstanding departure requirements. Later operations left about 14.81 accessible at tick 273. The reserve checks exports when booked. It does not restrict ongoing colony use. This trial establishes two completed trips from finite supplies. Sustainable replenishment and the original unassisted scenario remain open.

<details>
<summary>Reproduce the configured journey</summary>

Use a fresh `createGame(74219, { regionSchema: 2 })` colony. Issue the following shared actions in order at tick zero. Leave the starter production, crew routines and labor settings unchanged.

| Action | Arguments |
| --- | --- |
| `door.mode` | `{"site":"surface","x":10,"y":12,"z":0,"mode":"quick"}` |
| `logistics.assistance` | `{"enabled":true,"scope":"shuttle"}` |
| `supply.policy.configure` | `{"site":"wreck","crewIds":["crew-2","crew-4"],"targets":{"air":25,"food":2,"water":2,"components":1},"homeReserve":{"air":30,"food":8,"fuel":4},"interval":60,"enabled":true,"prepareNext":true}` |

Use `simulation.step` with `{"ticks":1}` only. Stop at two completed returns or 500 ticks. Stop earlier on a disabled, cancelled or interrupted order, traveler death, invalid inventory, duplicated item identity, failed save continuity or recording mismatch. At each booking check the exact reserved job, capacity, unmet target, remaining home reserves for exported goods and departure funding. At completion check physical unloading, fuel expenditure, the original passengers at home, the completed count, the next assessment and the actual dock stock.

The original default-settings shortage remains a separate test. Quick seal, shuttle assistance and advance preparation were enabled together in this trial. The comparison cannot attribute the outcome to any one of those settings.

</details>

**Workshop checks.** The journey used normal starter production. On a paused copy of the first departure, a farm switched to **Supply flights** with depot food protected. It needed 12 food including service, cargo and reserve. Two in production left ten to make. Pausing the standing order cleared the request without changing the flight. In a separate prepared processor case, an operator needed power and spent one water to produce ten air. The batch finished after the order was paused.

**Local checkpoint 153 checks.** The journey matched an unrecorded colony with reloads at phase changes, and all 69 recording windows reconstructed. All 207 distinct focused JavaScript cases passed after two updated version expectations and a correction to a synthetic legacy input. Four prior save 144 states loaded unchanged apart from the version. An order with preparation omitted matched the prior engine for five ticks. Chrome passed 136 checks at 1440 × 900 and 390 × 844. All eight Pages tests passed. Full regression and physical touch remain untested here.

## Launch during a blackout

**The shuttle departed at tick 259 with Jun Park, Remy Cross, one alloy and fuel for the return leg.** All seven founders were alive. The home depot still held 158 units of breathing mix against a protected minimum of 155.

This fresh local checkpoint 152 trial used seed 74219 and region 2. The initial colony and every command through launch matched the [prior loading trial](#shuttle-loading-teams). The [new pickup rule](job-supplies.md#shuttle-loading-teams) let Remy take the single freight parcel directly to the berth. Freight reached the hold at tick 238, ten ticks earlier than in the preceding trial.

| Tick | Observed result |
| --- | --- |
| 80–219 | Four batches melted eight mined ice into eight water. Six completed atmosphere batches produced 60 breathing mix by tick 215. The depot protected 40 water. |
| 224–225 | The standing order booked a shipment. Remy picked up the alloy as the assigned loader. |
| 230–237 | The [air panel](standing-supplies.md#breathing-mix) showed six air claimed for life support, 14 still accessible and 11 required. Jun delivered the six to the scrubber at tick 237. |
| 238 | Preparation set aside the full 11 air, two food and two fuel. Three air remained accessible beyond the protected depot stock. |
| 240–259 | The grid supplied no loads. Three helpers collected the supplies at ticks 241–242 and staged them at ticks 252–253. |
| 258–259 | The passengers boarded. Departure spent one fuel, two food and about 1.83 air. One fuel and about 9.17 air remained aboard. |

The trial stopped at departure after 275 of 309 permitted commands, within its 300-tick limit. Recorded and unrecorded colonies matched. All 65 recording windows reconstructed their observations. The trial checked finite ice, the power ledger, physical cargo, item ownership and save continuity. It establishes launch through a power interruption. Arrival, unloading, return and a second automatic shipment were outside this run.

**Local checkpoint 152 checks.** All 145 distinct focused JavaScript cases passed. Four prior save 144 states loaded byte for byte. Six ticks each with assistance off and with broad assistance matched the previous build. Chrome passed 186 checks at 1440 × 900 and 390 × 844, including the prior three-air shortfall, the competing refill and the fully paid flight. All eight Pages tests passed. Full regression and physical touch remain untested here.

## Shuttle loading teams

**Two haulers delivered every reserved parcel. The shuttle still needed three air to depart.** The fresh checkpoint 151 colony used seed 74219 with region 2. It followed the [passenger wait trial](#waiting-for-a-passenger-to-finish-hauling) with one extra command at tick zero to enable [shuttle assistance](job-supplies.md#shuttle-loading-teams). The same 309-command limit left room for 293 simulation ticks.

| Tick | What happened |
| --- | --- |
| 224 | The same crew booked one alloy for the wreck. At booking, 20 air were accessible and the flight needed ten. |
| 248 | The alloy reached the hold. Preparation now called for 11 air, two food and two fuel. The job reserved eight air and all the food and fuel. |
| 251–252 | Jun Park picked up six air. Idris Vale picked up two air, two food and two fuel. Both carried their own loads at tick 252. |
| 255 | Mara Voss delivered a separate six air from depot stock to home life support. |
| 262–263 | Jun and Idris staged their parcels at the berth. |
| 268 | Remy Cross finished the loading job. The shuttle had eight air, two food and two fuel aboard. |
| 293 | All seven founders were alive. The depot still held the protected 155 air. The shuttle was waiting for supplies. |

The service job completed with the amount it had reserved. Booking did not guarantee that every unit the flight would need later would remain available. This run establishes concurrent delivery and physical accounting through loading. That trial stopped before launch. The [later trial](#launch-during-a-blackout) reached departure.

**Local checkpoint 151 checks.** All 159 distinct focused JavaScript cases passed after correcting an invalid resource name in a synthetic packing case. Three genuine save 143 states loaded unchanged apart from the version. Separate five-tick freight continuations matched the prior build with assistance off and with all jobs enabled. The new trial matched unrecorded play and reconstructed 74 recording windows.

Chrome passed 122 checks at 1440 × 900 and 390 × 844 after the probe focused the checkbox before clicking and checked assignment at the imported tick. The two carriers appeared while the finishing role was still unassigned. Enabling assistance on the older save preserved the existing carrier and staged goods. All eight Pages tests passed. The full regression suite and physical touch input were outside this check.

## Waiting for a passenger to finish hauling

**The shuttle booked at tick 224. It was still loading at tick 294.** A fresh seed 74219, region 2 colony used the same 309 commands as the [heat storage trial](#heat-storage-and-night-dispatch), with one change. The initial standing order allowed a 12-tick wait. It kept the same passengers, interval, route, cargo and reserves.

| Tick | Observation |
| --- | --- |
| 221 | Remy Cross picked up two water from the ice processor. The regular check found a passenger carrying cargo. A retry was available through tick 233. |
| 224 | Remy delivered the same two water and their heat to the depot. The retry found 20 accessible air against ten required and reserved one alloy. |
| 238 | The alloy reached the freight hold. The service job required 11 air, two fuel and two food. |
| 240 | The circuit had 1 kJ left and could no longer power a load. |
| 260 and 282 | Remy delivered six air and then five more with one fuel to the loading job. |
| 293–294 | Remy picked up the remaining fuel and two food. All seven founders lived. The command limit stopped the run during delivery. |

The service supplies were still staged or carried. Only the alloy was aboard. No launch, arrival or return is claimed. The run reconstructed all 74 recording windows and matched unrecorded play. A pending save at tick 221 reloaded exactly.

**Local checkpoint 150 checks.** All 177 distinct focused JavaScript cases passed after three test corrections. The delivery fixture now pauses the competing farm. The original schema 115 comparison projects only the neutral legacy daylight calendar and retains the original continuation hash. Finished unrestricted output counts once as available stock or construction coverage. Both historical expectations were checked against the previous build.

Three genuine save 142 states loaded unchanged apart from the schema. A controlled delivery with waiting disabled matched six prior-engine ticks and kept its regular schedule. Initial browser checks found horizontal overflow. The revised form passed 124 checks across waiting and loading at 1440 × 900 and 390 × 844. Eight packaging tests passed. Physical touch and the full regression suite remain unchecked.

## Heat storage and night dispatch

**The colony made 60 air before sunset. The shuttle stayed home.** A fresh seed 74219, region 2 colony protected 155 air and 40 water. It built both processors, extracted finite ice and used standby, direct surplus heating, [heat storage](power-networks.md#ice-processor-heat-storage) and Quick seal. The order requested one alloy for the wreck with two passengers. Its first retry was scheduled for tick 221. The water and air orders also targeted two extra water and ten extra air. The schedule and reserves changed from the previous trial, so the difference cannot be attributed to storage alone.

| Tick | Observation |
| --- | --- |
| 15 | The ice processor started storing heat while waiting for ice. |
| 63–80 | A worker started and finished the first two-ice batch. Stored heat began flowing at tick 64. |
| 127, 173, 219 | Three more melts finished. The four batches yielded eight water. Six atmosphere batches yielded 60 air by tick 215. |
| 220–221 | Solar output stopped. Remy Cross collected two water at tick 221 and was unavailable when the standing order checked for passengers. |
| 224–230 | Remy delivered both water to the depot at tick 224. By tick 230 the order preview showed 20 reachable air, a requirement of ten and no blocker. The next scheduled check was tick 441. |
| 259–294 | The battery emptied at tick 259. The 309-command limit ended the trial at tick 294 with seven living founders, 175 depot air, 42 depot water and no booking. |

The store received 156 kJ of electrical energy. It transferred 101.4 kJ to ice and shed 54.6 kJ. Direct surplus heating added 239.4 kJ and ordinary operation added 299.2 kJ, totaling 640 kJ for four melts. All stored heat moved during daylight in this colony. A separate disconnected, unpowered test verified passive transfer, the melting limit and the requirement for powered labor to finish.

**Local checkpoint 149 checks.** All 100 focused JavaScript cases passed, including a check that competing stores respect circuit priority and isolation. The colony matched unrecorded play and reconstructed 74 recording windows. Three genuine save 141 states loaded unchanged apart from the schema. A prepared prior-version melt matched after migration and two further ticks. Chrome passed 104 checks across charging and transfer at 1440 × 900 and 390 × 844. Eight packaging tests passed. These checks exclude physical touch and the full regression suite. A launch through the outage and two completed trips remain open.

## Active flight supplies — local checkpoint 148

**A standing shipment launched at tick 149 after a reserve change.** A fresh seed 74219, region 2 colony paused its farm, enabled refinery standby and Quick seal, ordered a home atmosphere processor at (8, 8) and requested one alloy for the wreck with crew 2 and 4. The first reservation occurred at tick 1. The player then raised the depot air minimum to 160. At installation on tick 15 the processor switched to **Supply flights** with standby enabled. No later intervention was needed.

| Tick | Observed change |
| --- | --- |
| 19 | The freight job finished loading the alloy. Departure preparation began. |
| 34, 52, 81 | Each completed batch turned one stored water into ten air. |
| 43 | Four air were set aside for loading against a target of 11. A planned ten-unit batch covered the remaining seven. |
| 135 | The shuttle held all 11 air and started boarding. |
| 149 | Both passengers departed with one alloy, having paid two food, one fuel and about 1.262 air for suit refills. The shuttle retained one return fuel. |

The depot kept 160 air. Life support injected 19 and the shuttle received 11. All seven founders survived. The 157 commands matched unrecorded play and reconstructed 38 recording windows. This trial used finite starter water in daylight. It leaves the overnight ice route, arrival, return and repeated shipments open.

**Checks.** All 82 distinct focused cases passed. One policy-edit fixture needed two different passengers because the destination lacked a settled base. Two earlier colonies at ticks 211 and 295 loaded without stepping and matched apart from the schema number. The latter now reports 8.013 air still needed for departure and ten for the scrubber. A prepared prior-build farm also demonstrated a valid standby change from 6 to 8 kW total demand without spending energy. Chrome passed 86 checks across both panels at 1440 × 900 and 390 × 844. No full regression suite or physical device check was run.

The first launch report omitted tick changes from its label count. A replay through tick 44 matched the first 11 cumulative observation hashes and the saved states at ticks 15 and 43. It confirmed three flight-service changes in that segment. The remaining launch assertions passed against the preserved final save and departure event. The label count covers only the replay segment.

## Quick seal and flight air — local checkpoint 147

**Cargo loaded in darkness. The shuttle still lacked departure air.** Two fresh colonies followed the checkpoint 146 setup with [Quick seal](atmosphere.md#leakage-and-doors) on the home door at (10, 12). Each began with 160 packaged air, protected 155 and produced 40 from four water units. The first checked the standing order every five ticks. The second changed only that interval to 20 ticks. Both kept all seven founders alive.

| Where the 200 air units ended up | Automatic, tick 296 (146) | Quick seal, tick 211 | Quick seal, tick 295 |
| --- | ---: | ---: | ---: |
| Depot | 155 | 165 | 155 |
| Carried by a hauler | 0 | 4 | 0 |
| Life support input | 0 | 5.505 | 0 |
| Injected into the habitat | 45 | 25.495 | 42.013 |
| Shuttle service stores | 0 | 0 | 2.987 |

These runs stopped at different times. The table tracks packaged air through its first use. Gas escaping the habitat comes from a separate room inventory and includes the starting atmosphere.

**Five-tick order.** At tick 211 the shuttle could reach the ten units required for departure and reserved one alloy for loading. The run stopped at that first reservation after 225 commands. Four occupied door ticks vented 23.62 of the site's 24.70 gas units lost. A separate controlled crossing confirmed identical first-tick flow with either mode. Automatic continued flowing for two additional ticks after clearance.

**Twenty-tick order.** Solar generation stopped at tick 220. At tick 221 the shuttle could reach 14 air and needed ten. The cargo job reserved one alloy. A hauler picked up six air for life support at tick 226. At tick 235 the alloy was aboard and the crew's departure target had grown to 11 air. The scrubber claimed another 5.013 at tick 236. The shuttle received 2.987 air, two food and two fuel. Its supply job finished at tick 281. The 309-command cap stopped the run at tick 295 in preparation. No launch, unloading or return occurred. The busy shuttle suspended the workshop's flight forecast. A third melt had started but the bank ran out of power.

**Verification.** The two runs reconstructed 53 and 74 recording windows, matched unrecorded play, checked ice and power conservation and reloaded key states. Genuine schema 138 and 139 colonies matched after migration and two more ticks except for the schema header. All 140 distinct focused cases passed. One new assertion was corrected to check the shared rejection code and separate airlock reason. Chrome passed 118 checks across 1440 × 900 and 390 × 844 layouts for the door and surplus heater, including notification placement. These checks exclude physical touch, live pacing and the full regression suite.

## Surplus ice heating — local checkpoint 146

**Two melts finished before sunset.** A fresh colony used seed 74219, region 2 and the checkpoint 145 orders with one additional action to enable surplus heating. The ice processor finished batches at ticks 104 and 167. Across 98 auxiliary heating ticks, about 270.15 kJ of electricity supplied 175.60 kJ to ice and released 94.55 kJ as waste heat. The atmosphere processor completed four ten-unit batches of air.

The 309-command limit stopped the run at tick 296. All seven founders survived and 75 recording windows reconstructed the observations. The depot held 155 air against a reserve of 155. The shipment needed 14 air and could reach zero. No loading reservation or departure occurred. A third ice batch remained unfinished. Repeated shipments and sustained settlement are still open.

Across 92 distinct passing focused checks, coverage included routing, battery priority, inspector controls, save validation, heating and labor. One test initially advanced the clock without updating atmosphere history. Using a normal simulation step corrected that fixture. The later [Quick seal check](#quick-seal-and-flight-air--local-checkpoint-147) covered the heater in Chrome. The full regression suite remains open.

## Workshop standby and night coverage — local checkpoint 145

**A full bank bought 20 ticks of heating in darkness.** A fresh colony used seed 74219, region 2 and the combined workshop and life support orders from checkpoint 137. The refinery and both new processors opted into standby. The ice processor completed its first melt at tick 145 and started another at 163. The atmosphere processor produced two ten-unit batches. At tick 219, the idle refinery and atmosphere processor were in standby. One 120 kJ bank was full. Life support and ice processing each requested 3 kW.

Solar output fell to zero on tick 220. The processor heated its second batch by 1.95 kJ per tick through tick 239, adding 39 kJ in darkness. The remaining heat requirement fell to 9.85 kJ. At that rate it would take six more powered heating ticks to finish the melt, followed by hauling and air production. The shuttle still lacked ten air for departure.

The 309-command limit stopped this trial at tick 297. The three standby settings counted against the same budget as the simulation steps. All seven founders survived, the ice and electrical balances held, and 75 recording windows reconstructed the observed state. The original two checkpoint 137 stops are unchanged. The builds and stopping ticks differ. The first loading reservation, repeated trips and sustained settlement remain open for this chain.

**Checks** · Across the implementation and the later read-only estimate, 134 distinct focused JavaScript cases and eight packaging tests passed. Two test inputs needed correction. The remote calendar check now uses the generated home planet ID, and the historical power-cell case starts with the older global calendar. An actual schema 137 colony loaded with only the version changed and matched its previous simulation for two ticks with standby off. A supplied refinery accepted a delivery, started work, reloaded mid-batch and returned to standby after fulfilling its order.

Chrome checked the standby toggle, reported reason, battery estimate and a worn wall repair at 1440 × 900 and 390 × 844. The opening circuit changed from 12 to 20 covered ticks. A loaded wall showed 98.15% thermal condition and accepted a one-alloy repair. The browser checks used paused colonies. Physical touch, live pacing and a full regression pass remain unverified.

## Installed thermal wear — local checkpoint 144

A fresh colony in the previous build used its own supplies to finish an alloy wall at tick 35. Loading that save changed only the schema number from 136 to 137. By tick 228, the wall had cooled from 8 °C to −29.23 °C and retained 98.15% thermal condition. Reloading during cooling and again with a repair pending preserved the colony exactly. Crew spent one alloy and finished the repair at tick 261. The wall retained its cold temperature and recovered to 100%. All seven crew survived.

Across the implementation and fixes, 100 distinct focused JavaScript checks and eight packaging checks passed. Prepared cases covered loss of a seal, heat transfer across a damaged upper floor, independent repairs under equipment and continuation after a reload. An initial fuse test expected the meter timestamp to stand still during work. The corrected check verifies the advancing timestamp and unchanged settings. The chart matched 10,000 histories from the preceding build.

This check covered one night’s cooling and repair. The [next checkpoint](#workshop-standby-and-night-coverage--local-checkpoint-145) checked the wall repair control in Chrome. Long-term balance and the full regression suite remain open.

## Map input and rendering — local checkpoint 143

The map accepts six keyboard directions. Clicks, taps and keyboard confirmation call the same tile handler. The keyboard test planned a bunk and produced the same serialized colony as the shared construction command. Tests also covered interrupted contacts, a second finger, key repeat, map edges, both zoom limits and a floor change during a pending selection.

The renderer now projects tiles once per frame and groups occupants by hex. Four scenes from seed 74219 reproduced all 9,904 recorded Canvas operations in order. Median draw times fell 22–41% with a simulated Canvas. This measures JavaScript work and excludes the browser’s painting cost. A separate fixture with one builder and idle machines paid for a stairwell by tick 20. Both installed floors survived a save and reload.

**First navigation capture** · All 52 Chrome checks passed. The keyboard and synthetic touch events selected the same hex at 1440 × 900 and 390 × 844. Both views imported the two-floor colony, switched floors using the menu and Page Up / Page Down, and remained paused at tick 20. The harness substitutes pointer capture during synthetic contacts. It cannot test the browser’s native touch handling.

**Chrome follow-up** · All 52 navigation checks passed again with the SVG cache, along with 34 checks for the thermal chart. Both screenshots were reviewed. At both widths the two sliders and four comparison bars fit the Build drawer. The preview showed fatigue at 58 °C, shock at 72 °C and 51.6% alloy condition after ten 40 °C cycles. The selected construction material stayed unchanged.

**Frame timing** · The renderer keeps reusable drawing surfaces for loaded SVGs, with a budget of 8,388,608 pixels. Only the original SVG sources ship. Each measurement covers 32 intervals while the camera pans over a paused colony. The two views share one headless Chrome window.

| View | Median before | Median with cache | 95th percentile before | 95th percentile with cache | Longest with cache |
| --- | ---: | ---: | ---: | ---: | ---: |
| 1440 × 900 | 150 ms | 33.3 ms | 183.4 ms | 49.9 ms | 200.1 ms |
| 390 × 844 | 133.4 ms | 33.25 ms | 166.7 ms | 49.9 ms | 199.9 ms |

Typical intervals fell in both views. Individual frames still took up to 200 ms. A single before-and-after capture cannot establish sustained performance during play.

**Thermal cycling** · The [chart experiment](mineral-laws.md#thermal-cycling-test) compares repeated heat changes to a single excursion. An independent calculation matched the turning-point model for 115,968 trials covering 256 formulas, every whole-degree swing from 0 to 150 °C and 1, 10 or 100 cycles. This verifies the fictional rules on samples. Installed structures do not yet accrue cycle wear.

Across the affected builds, 429 JavaScript cases in 60 files and 32 Python cases passed. Both entry points linked. All 262 runtime files matched the local export over loopback, totaling 754,175 bytes when compressed individually with gzip. Colony rules and save versions are unchanged.

**Still open** · Verify physical touch and frame pacing during live play. The full game regression suite remains open.

## Interface and SVG art — local checkpoint 142

The [standalone surface SVG](images/spacefortress.svg) shows seed 74219 at tick zero with cutaway on. It records the map drawing commands at 1440 × 820, without HTML controls. The renderer left colony state unchanged. A visual check caught foreground walls hiding the refinery. Cutaway now follows nearby floor tiles on the same deck.

Across the scoped builds, 442 distinct JavaScript cases in 56 files passed. Coverage includes catalog filtering, anatomy, construction previews, utility states, shuttle visibility, hex picking and floor controls. Eight packaging checks and seven local server checks passed. Both entry points linked. All 260 HTML, CSS and JavaScript files matched the local export byte for byte over loopback.

Gzip applied separately to each runtime file totaled 749,119 bytes after the layout changes, up from 716,729 at checkpoint 141. Six art modules account for 27,342 bytes of the new total. The standalone illustration compresses to 40,688 bytes and stays out of the game download. These are size estimates before transport overhead.

**First Chrome review** · At 1440 × 900 and 390 × 844, 81 of 84 automated checks passed. Build filtered solar plans at both sizes. Crew opened Work & shelter and kept the field focused through a refresh. Two false failures came from checking the map canvas instead of the Crew panel. The narrow opening prompt covered zoom. The narrow lab screenshot also showed an empty chamber even though its drawing buffer contained colors.

The compact camera now sits below the site title on tall screens. The stacked lab sizes the board from its available width. The checker targets the inspector disclosure and checks the chamber’s on-screen size and reachability before and after tool selection. Five focused game tests, eight packaging checks and two checker tests passed. The local export differs from the first review build only in the two stylesheets.

**Chrome follow-up** · All 114 checks passed across 1440 × 900 and 390 × 844. The four paired screenshots show the camera clear of the opening prompt, solar search results, the open Work & shelter form and the lab chamber with water and wiring visible. The compact chamber measures 356 × 218 pixels. The checker also started time, paused with a simulated Space keypress in the same task, selected Floor 0 and confirmed that Crew retained focus through a refresh.

**Scope** · The fresh colony had one floor. See [the map input follow-up](#map-input-and-rendering--local-checkpoint-143) for navigation coverage and remaining checks. Simulation rules, save versions and earlier stopped runs are unchanged.

## Pure mineral stock — local checkpoint 141

A fresh seed 74219 colony, region 3, paused its refinery and built a second depot at tick 9. Five Emberite reached storage by tick 46. An area order for five pure Miststone then selected two other seams. The forecast credited one five-unit mining job at tick 47, the delivery at tick 62 and depot stock at tick 87. The second seam waited throughout that transfer. Both depots held five units of their assigned grade at the stop. Per-tick physical mineral totals balanced and the final save reloaded exactly.

**Partial native result.** The trial checked for `completed` on the worked seam. Exhausting the terrain correctly produced `depleted`. The check stopped the run at tick 87 after six commands, before setting the depot reserve. A separate controlled test verified that a one-unit reserve reopened demand and admitted exactly one more five-unit job. A second physical shipment remains unverified.

Across the scoped builds, 279 distinct JavaScript cases passed, including 22 new cases. Eight packaging checks passed. Full game regression, live browser layout and sustained replenishment remain open.

## Depot ore sorting — local checkpoint 140

A fresh seed 74219 colony in region 3 paused its refinery and built a second depot for two alloy at tick 9. After nine commands in all, the original depot held five Emberite and the new one held five Miststone by tick 52. Only the second store supplied the refinery. One Miststone entered the batch at tick 63 for 20 work. Two alloy returned at tick 74, restoring the colony to 36. All seven founders were alive. The depots retained five Emberite and four Miststone. Mineral totals balanced at every tick. Saves reloaded exactly after sorting, at commitment and at completion. The trial used no grants.

The scoped checks passed 261 distinct JavaScript cases across development builds and eight packaging tests. The first rerouting fixture put its loose pile on a wall. Moving that test pile to a reachable floor exercised both pickup cancellation and redirection of an intact load. The controls were exercised through the player handler and agent actions. Live browser layout, the full game suite and sustained operation remain unverified.

## Ore custody and refining — local checkpoint 139

The fresh colony at seed 74219, region 3 mined five Emberite and five Miststone with only five commands. Both deposits reached the depot by tick 42. A single batch committed at tick 57 with 0.5 of each mineral, required 21 work and produced two alloy at tick 69. All seven founders were alive. The depot retained 4.5 of each. The run accounted for mineral quantities at every tick and reloaded exact saves at commitment and completion. It used no inventory, skill or power grants.

The affected gate and focused checks cover 588 distinct JavaScript cases across development builds plus eight packaging tests. The initial trade run found an outdated empty receipt expectation and a validation-order change. Both corrected cases passed. The focused refinery checks cover all grades, interruption, late deliveries, recorded reconstruction and caller-supplied metadata. The full game suite and live browser layout remain unverified. This case establishes a single mixed shipment and batch, with no endurance claim.

## Mineral laws — local checkpoint 138

The scoped checks cover 562 distinct JavaScript cases across development builds and eight packaging tests. The final focused pass includes all 19 new mineral tests. The full game suite and live browser layout remain unverified. The chart binding was exercised directly with a document test double.

- All 256 formulas were solved and selected. Four have manufacturing recipes. Invalid occupancy and charge were rejected. Finite impact deposits exposed the original seam again. Mining tests checked abrasion, quality, breakage during work and hand labor.
- Controlled workshop tests checked missing stock, skill, temperature, power loss, reselection during a paid batch, save continuation and measured reclamation. A Sunwire tool bound 11 cells and returned seven. Synthetic rooms checked heat transfer and damage. These are controlled fixtures, separate from the existing ordinary alloy and composite journeys.
- A genuine schema132 fixture retained its planned wall and depot filter through migration and continued to the same first paid job. Two older long tool tests exceeded the recorder limit. Splitting recordings into two-tick windows preserved their actions, gameplay ceilings and recorder limits. Both passed. Older observation and catalog expectations were updated for the ore assay and the existing milling recipe.
- Hauling still pools extracted ore. No ore-grade sorting, end-to-end new-material colony run or overnight flight acceptance is claimed.

## Water and air on demand — checkpoint 137

[Supply workshops and Supply life support](workshop-supplies.md) passed 23 focused JavaScript cases. Another 201 distinct affected cases passed across the two development builds. This includes 49 affected cases rechecked on the final source, with one assertion updated for the new span around the amount label. The eight packaging tests pass. There was no full-suite or live browser run.

**Two bounded trials reached their limit before dispatch.** A fresh seed 74219 region 2 colony in each trial started with a protected depot minimum of 40 water and 155 air. The farm was paused. Crew built an ice processor at (9, 8) and an atmosphere processor at (8, 8). The colony targeted two usable ice at (17, 14) and checked a one-alloy shipment to the wreck every five ticks. The crew were founders 2 and 4. No inventory, labor, power or skill was granted.

The original trial used flight-only air production. After adding the combined order, a fresh colony ran from the same initial bytes, with only the atmosphere order at tick 17 changed among 309 commands. Both trials stopped at tick 300 with all seven founders alive. Each preserved 76 reconstructed recording windows, recording parity, finite ice accounting and exact save checks. Both first stops remain final.

| Observed event | Supply flights | Supply life support |
| --- | ---: | ---: |
| First melt finished | 145 | 145 |
| Second melt started | 201 | 163 |
| Ten-unit air batches finished | 171 and 188 | 171 and 187 |
| Heating ticks for second melt | 20 | 58 |
| Heat still needed at tick 300 | 121 kJ | 46.9 kJ |
| Air delivered to the habitat after the melt | 20 | 20 |
| Air available to the shuttle at the stop | 0 | 0 |

Solar generation stopped at tick 220. The processor reported no power throughout the sampled dark interval and resumed heating on tick 300. The earlier start delivered 74.1 kJ more heat to the second batch. Both trials still lacked ten air for departure. The next question is how existing [stored energy and distribution](power-networks.md) can sustain processing through the night alongside other equipment. Late dispatch, two round trips and sustained habitation remain unverified.

The [native schema 131 fixture](../tests/fixtures/workshop-water-schema131.provenance.json) preserves a prior paid freight reservation and standing order. Its two-tick continuation matched the earlier runtime after normalizing the version alone. Current tests also cover fractional water recovery, selected recipes, parallel producers, hauling claims, depot floors, remote sites, restricted output, invalid saves, shared controls and recording replay.

## Production for standing supply flights — checkpoint 136

[Supply flights](dispatch-production.md) passed **14 focused JavaScript cases, 211 affected cases, eight packaging checks and one fresh colony scenario**. The scope included 16 complete affected files and ten targeted schema selections. No full-suite or browser run was performed.

- In the prepared tick 204 shortage, a supplied processor converted one existing water into ten air. An actual service gap of 2.19 cleared while the automatic manifest still excluded air from exports. The fixture supplies the processor, its power and an adjacent operator. It does not show that the original colony built it.
- In the fresh seed 74219 region 2 scenario, the colony paid for its own processor. A 155-air depot minimum left five reachable at the start. Two batches supplied 20 air. Crew availability blocked dispatch at tick 66. At tick 71 all seven founders were alive and the first one-alloy shipment entered loading. The run used 75 shared commands including 71 single ticks, within limits of 124 commands and 120 ticks. All 18 observation windows reconstructed, recording left the colony unchanged, and the terminal save reloaded exactly. The experiment ended before launch.
- The [previous native save](../tests/fixtures/dispatch-schema130.provenance.json) retained its standing policy, assistance and farm stock order. Migration and a two-tick continuation matched the prior runtime after normalizing only the save version. The shared controls, rejection cases, event recording and replay passed.
- The initial focused run had two fixture failures. One operator had been placed on a wall and the inspector check matched a CSS class as visible text. The corrected cases passed. An affected test also expected a finished unrestricted component to remain unavailable. The prior runtime reproduced that failure. The corrected case distinguishes promised, finished and held goods. All counts above use distinct cases.

The original two-trip acceptance, full target satisfaction and sustained habitation remain open.

## Shared paid-job supply assistance — checkpoint135

All **256 distinct cases pass**: 47 new focused cases, 208 affected cases and one fresh native external-base journey. The first focused pass retained46 successes and one synthetic fixture failure; positioning that test helper at its next pickup cell corrected the case without runtime changes or weaker assertions. Its original failure is preserved. Thirty-five filtered exclusions do not count as passes.

The scope covers shared finite delivery and one work owner, normal-haul priority ties, readiness/shift/area/boarding/deck gates, food/item/fluid metadata, strict optional save admission, genuine schema129 two-tick continuation, shared commands, pure observations, recording reconstruction and folded controls. The affected gate and native journey pass without source changes, further failures, timeouts or cancellations. Independent static review found no blocking issue. This is a focused/affected scope, not a full-game suite. See [policy and boundaries](job-supplies.md).

## External-planet production and expansion — checkpoint134

A fresh checkpoint135 run with optional [supply assistance](job-supplies.md) enabled passes the full finite loop at **tick465/800 with86/128commands**. The second visit takes59/120ticks. All original seed/resource/crew/position/endpoints and caps remain; one shared enable action is added. All seven crew survive; ore/alloy conservation, depleted source and retained base condition, production/final save roundtrips, named endpoint events and complete bounded recording reconstruction pass. This does not establish sustained habitation or the separate two-automatic-trip acceptance.

The original checkpoint134 [native integration run](external-base-loop.md#acceptance-boundary) is preserved as **one failed full acceptance case**, with its first stop preserved. A fresh default region3 colony imports a finite 14-alloy/4-air kit, builds a depot/refinery/floor/solar setup on another planet, extracts five ore, refines one into two alloy, uses one alloy for expansion and exports the other through physical remote loading, return and home unloading. These preceding assertions complete by tick 403. All crew remain alive, ore/alloy balances hold at those stages, and the production-state save roundtrip and bounded recording reconstruction pass.

At tick 523, the second departure is still loading: 30 air is staged, while 1.285714 air, 5 fuel and 2 food remain in a reserved source. The fixed 120-tick revisit stage cap expires; the overall 800-tick/128-command limits remain unchanged. No evidence establishes a deadlock or missing supplies. Final second-arrival, persistence and final-save assertions remain unexecuted. No runtime policy, resource or deadline change was made to clear this gate; the later135 run exercises the separately implemented supply assistance policy.

## Direct producer-output supplies — checkpoint133

All **429 distinct focused and affected cases pass**: 45 new cases and 384 affected cases across 43 files. Coverage includes payment priority, routes/holds/claims, physical pickup and cancellation, food/fluid/item metadata, strict old/current saves with genuine schema128 continuation, freight, detached observations and named ownership events. The first gate recorded 421 passes, 8 failures and 17 filtered exclusions. One passing metadata test had an incorrect expectation and is explicitly superseded; 420 unaffected passing claims are retained with 9 corrected passing cases. Filtered tests never count as passes.

Repairs correct two fixture API calls, the explicit grain-mill equipment list, the expected new output-payment behavior, and an old-save rejection fixture that now starts from genuine schema103 bytes. Two event tests exhausted their 2,000-record capture limits; larger bounded capture and an explicit recording-active assertion preserve their original gameplay assertions and 60/30-tick caps. Both diagnostic failures and the original eight failures are retained. A review finding also removed acceptance of noncanonical empty item metadata; native inventories already omit or reject it. No recorder defaults or gameplay timing were changed.

The unchanged prepared ore-to-floor case completes at tick 73 under its 80-tick cap, with paid native pickup, conservation, exact saved continuation and full action replay. This closes the specific checkpoint131 floor endpoint. Fresh planetary acquisition, sustained habitation and the separate two-trip supply milestone remain open.

## Usable-stock extraction — checkpoint132

All **189 distinct focused and affected cases pass**: 53 new stock-extraction cases and 136 affected cases across 26 files. The scope covers usable ore/ice custody, depot minimums and pickup holds, stock versus input transit, inbound cargo, finite unique mining promises, active work and source lifecycle, same-pass scheduling, atomic area selection, strict current/legacy saves, genuine schema127 continuation, shared commands/observations and hidden controls. Seventeen filtered cases are excluded from the pass count. No selected case was repeated and no failures occurred.

The prepared twelve-ore source completes one batch at tick 15. Its three ore reach the real depot at tick38; a shared command then protects them with a minimum of three. Native extraction resumes and completes a second batch at tick43, below the fixed64tick total cap. Six ore are extracted, three remain protected by the depot minimum and six remain in the source. Saved waiting-state continuation and full action replay match exactly; all crew survive. No inventory, worker, skill, clock or needs were granted.

An independent static review approved the shared budget, the construction-budget refactor and fresh-job gating. This proves finite extraction and response to a physical depot reserve; it does not prove production consumption, the separate131 floor endpoint, fresh planetary acquisition or sustained settlement. Runtime source and selected tests remained unchanged through the gate.

## Construction-driven ore extraction — checkpoint131

**190 distinct focused and affected cases pass**: 51 new cases and 139 affected cases across 26 files. They cover per-refinery fractional buffers, paid/queued backing, stock and transit custody, finite mining promises, source/order lifecycle, strict persistence with genuine schema126 continuation, shared controls/observations and hidden panels. Two faithful DOM test fixtures were corrected without changing runtime handlers or assertions. Filtered cases are excluded from the pass count.

**The declared native floor endpoint later passes with checkpoint133.** Its original run stopped with an unfinished floor at tick 80; mining, refining, paid admission and pickup had progressed normally. The original failures and matching diagnostic stop remain preserved. Direct producer-output payment now lets the same fixture finish at tick 73, within the original 80-tick cap. The final floor, conservation, saved continuation and replay assertions all execute successfully.

Independent static reviews approved the budget and the bounded failure diagnosis. The later success proves this prepared finite chain; fresh planetary acquisition and sustained settlement remain open.

## Automatic reactor charge control — checkpoint130

All **160 distinct focused and affected cases pass**: 35 new reactor-reserve cases and 125 affected cases across 21 files. The scope covers inclusive thresholds and hysteresis, actual circuit/deck bank ownership, missing-bank holds, final breaker/fuse replanning, manual and thermal safety, finite ledgers, strict save admission, genuine schema125 continuation, observations/replay and hidden inspector controls. Fifteen filtered cases are excluded from the pass count. No failures occurred and no selected case was repeated.

The explicitly prepared circuit completes charge/hold/restart at tick 8 under a 12-tick cap. Its two fuel were transferred from colony stock; it consumes 0.015 fuel for 30 electricity and 18 heat while preserving exact saved continuation and replay. Holding consumes no reactor fuel and produces no new reactor heat. Prepared installed hardware and failed solar panels isolate the controller; this is not fresh construction, full-night endurance or sustained settlement acceptance.

An independent static review approved the power/controller changes within their recorded scope. The runtime source and selected tests stayed unchanged through the execution gates.

## Seasonal planetary temperatures — checkpoint129

All **128 distinct focused and affected cases pass**: 32 new seasonal cases and 96 affected cases across 19 files. The scope includes deterministic annual profiles and daily temperature steps, shared planetary/sector timing, fixed orbital climates, physical water/ice and plant responses, strict save admission, genuine schema124 continuation, observations, replay, local work shifts and existing thermal behavior.

A fresh seed 543 colony crosses a frontier quarter at tick 1 and finishes at tick 2 under a 3-tick cap, with exact saved continuation and replay. Separate prepared thermal/growth fixtures check finite water freezing and native sunberry growth response. These checks do not establish annual colony endurance or sustained external settlement.

The first pass retained one failure: malformed seasonal calendars reached thermal validation before the expected calendar rejection. Moving the season validator directly after daylight validation fixed that ordering without changing predicates, test assertions or simulation ticks. All 12 new save cases and two selected existing calendar/thermal admission cases passed on the corrected source. Unaffected passing results were retained; the successful native journey was not repeated. Filtered cases are excluded from the pass count.

## Local crew work shifts — checkpoint128

**133 distinct passing cases across15 files:41 new and92 affected.** Coverage includes local calendar boundaries, current work eligibility, safe cargo/rescue/boarding handoffs, visiting crew, hidden controls, strict save ownership, genuine schema123 continuation and observation/replay. Filtered cases do not count as passes. These are focused and affected checks, not a repeated full-game compatibility suite or browser playtest.

A prepared legacy-clock colony starts at tick218 with one finite ore input and adjacent day/night operators. The day operator begins the paid refinery batch at219; the night operator takes over at220 without resetting its inputs or progress. It finishes at230, after12test ticks under the fixed24tick cap. One ore becomes two alloy. Saved continuation from the handoff matches exactly. Initial state, actual step commands, handoff and terminal state are retained. This prepared time/input fixture does not prove218elapsed colony ticks or sustained habitation.

Independent static review found that finished recovery could fall through into a new off-shift haul and that visiting salvage could bypass duty. The final new-work check and visitor downtime now cover both paths while keeping collected cargo and rescue custody. The first execution found three test setup failures: two omitted the required atmosphere clock from prepared saves, and one expected a lower-priority pile instead of the actual air shipment. The inputs were corrected; native validation, physical walking and the24tick cap remain intact.

Two additional direct-API regressions reproduced non-string shift coercion and an absent crew location borrowing the default home clock. Canonical input/location guards now reject those cases. All14core cases and the three corrected integration cases pass; unrelated passing scopes were retained. Five original failure occurrences remain recorded. Package0.1.15 is unchanged; local save124/observation61 are unreleased.

## Minimum depot reserves — checkpoint127

**317 distinct passing cases across27 files: 74 new and243 affected.** Quantity floors compose with absolute holds, exact food/item selection, pickup promises, atomic multi-source payments and physical losses. Coverage includes direct personal consumers, carried and paid custody, incoming stock arithmetic, hidden controls, shared actions, observation reconstruction/replay and genuine schema122 continuation. Save123/observation60 retain the optional policy without creating supplies.

The native acceptance used original colony stocks, one five-ore seam, ordinary mining/hauling and depot-linked refinery inputs. A minimum of four ore admitted one batch and held the next; that boundary was saved at tick77. Lowering the minimum to three admitted the second batch, completed at tick110 under the fixed160tick cap. Three ore remained and four alloy were produced; continuation from the saved boundary matched exactly. Initial state, actual action sequence, boundaries and terminal state were retained. This is a bounded home-colony supply test, not sustained external habitation.

The original gate passed309 cases and failed one existing tool-status assertion, with six deliberately excluded cases. The new quantity guard had shadowed the earlier held/claimed identity reason; restoring check order retained both guards and the existing assertion. Independent review also found a missing multi-source ingredient case. Seven added regressions reproduced five failures on the original source. A deterministic residual allocation now coordinates construction queries/payments, recipe readiness and actual next-batch hauling while preserving selectors, routes, claims, carry limits and partial finite supply. All47 dependent checks pass after these repairs. The original ore journey and unrelated passing scopes were retained without rerunning them; no test assertion was weakened and all original failures remain recorded.

The final317 count combines distinct scoped cases, not repeated invocations. This was not a fresh full-game compatibility pass. Sustained settlement, protected two-trip/upstairs acceptance and the full game remain open. [Rules](depot-reserves.md).

## Workshop battery reserves — checkpoint126

**143 distinct passing cases across fifteen files: 40 new and 103 affected**. Actual circuit banks control optional per-workstation reserve hysteresis. Coverage includes isolation and bypasses, upper-floor risers, missing or damaged banks, strict actions and owners, hidden controls, semantic observations, replay and genuine schema121 two-tick continuation. Save122/observation59 retain the policy latch without recalculating it during load.

One explicitly supplied ore input became one refinery batch under real solar charging and ordinary crew work. It completed at tick45 within the fixed 120-tick cap, after four low-charge holds. Committed ingredients and progress survived; a save made during a paid hold continued exactly to completion, with one ore consumed and two alloy produced. This journey retains terminal state and transition measurements; the separate two-tick recording case verifies replay. It does not prove fresh acquisition or sustained settlement.

The first gate passed141 and failed2. One test directly changed bank charge without balancing its energy ledger; it now reaches107 through exactly7 native charging ticks before its original2tick threshold/replay check. The negative ownership test encountered earlier machine-inventory validation, then earlier thermal-ledger validation on its next repair. Those two inputs now expect the exact earlier loader errors and still require direct reserve-validator rejection. Original failures remain recorded. Runtime and admission predicates never changed; only the two failed names reran, and excluded cases were not counted as passes. Independent bounded integration review found no concrete issue. [Rules](production-power-reserve.md).

Sustained external habitation, the protected two-trip and ordinary upstairs acceptance, general automation and the full game remain open. No new release or package version is implied by this local checkpoint.

## Local planetary surface temperatures

Checkpoint125 covers **92 distinct passing cases across twelve files: 25 new and 67 affected**. New natural frontier landings and surveyed sectors use local daylight for an 8 °C day/−35 °C night baseline, with existing tile offsets. Home and orbital rules remain intact. Calendar1 saves retain their prior thermal behavior even when they already use planetary lighting. Original schema120 rejects calendar2; current calendar2 requires planetary mode and region3.

An unmodified seed13 colony reaches local sunset at tick1. Two native ticks verify actual ambient-transition events, thermal ledgers, current-save continuation and recorded/unrecorded action replay. A genuine previous-build schema120 save retains its exact two-tick continuation across that same lighting transition without gaining the new thermal model. New sector preparation initializes heat from its parent planet and leaves the live colony unchanged.

A prepared compartment copied from the starting habitat to a canonical frontier identity verifies finite heat exchange: the room cools gradually, while its lost heat is accounted through the existing ledger. Actual generated sunberries use the real day/night temperature and biome offsets. Existing thermal, water-energy, daylight, flora and sector-generation checks pass. This does not prove paid remote construction or sustained habitation.

The first gate passed 91 and failed one offset assertion. The test treated an absent optional tile offset as a nonzero number, producing an expected NaN. The corrected fixture selects real finite nonzero offsets and additionally checks that absent offsets contribute zero before and after sunset. Only that failed name was rerun; it passes. All original failures are retained and runtime code stayed unchanged. Seven filtered exclusions are not passes.

Save121 admits calendar2 surface climate; observation58 adds derived climate and `environment.temperature.changed`. Seasons, weather, orbital eclipses, complete climate physics and the protected settlement/two-trip/upstairs acceptance remain open. [Rules](planet-climate.md).

## Local planetary daylight

Checkpoint124 covers **96 distinct passing cases across eleven files: 35 new and 61 affected**. New frontier profiles are deterministic and do not advance colony RNG. Coverage includes the unchanged home/legacy schedule, exact sunrise/sunset boundaries and countdowns, parent-planet agreement for surveyed sectors, solar allocation and finite battery charging, shade/damage, finite cultivated water, orbital planting restrictions, hidden controls, observations and recording replay.

An unmodified seed13 colony has a frontier sunset at tick1. Two native ticks verify one event per affected loaded site, unchanged home daylight, current-save continuation and shared-action replay with identical recorded/unrecorded state. No clock, supply, crew or map edits are needed. A genuine schema119 colony retains its exact previous-build two-tick continuation after receiving explicit legacy calendar metadata.

The first gate passed91 and failed four fixture assertions. Two new shade cases had appended one roof cell instead of a complete declared deck; a sector case omitted its canonical registration. The older solar oracle also needed to account for neutral calendar metadata. The corrected four names pass, plus one new historical-projection guard/purity check. Historical projection may omit only the explicitly legacy calendar and rejects planetary timing, so it cannot conceal a changed old-world clock. Original failures are retained. Runtime source stayed unchanged throughout verification; filtered exclusions are not passes.

Save120 requires the versioned calendar mode; observation57 labels local phase and `environment.daylight.changed`. This is a lighting system, not a complete climate or orbit model. Seasons, orbital eclipses, local daylight-driven temperature changes, sustained settlement and the protected two-trip/upstairs acceptance remain open. [Rules](planetary-daylight.md).

## Local grain milling and flour meals

Checkpoint123 covers **101 distinct passing cases across eleven files: 35 new and 66 affected**. Checks cover age-preserving two-grain-to-two-flour conversion, wrong/prepared inputs, finite work, power and environmental interruption, skill, holds, production links, stock targets, recipe changes, spoilage, shared controls, hidden panels and semantic events. Existing crop and meal definitions remain unchanged.

A prepared native chain pays for and constructs a mill, hauls grain, mills it, hauls the flour and cooks flatbread. It preserves physical food and water accounting and identical continuation from an in-flight save. Construction and processing/cooking retain separate **60- and 160-tick caps**. The setup supplies a kitchen and wiring and relabels two existing food portions as grain; it is not an ordinary colony-startup trial. Genuine schema118 crop/cooking work retains its exact two-tick previous-build continuation.

The original gate passed95 and failed six current-save checks. Their synthetic replacement machine retained the old refinery maintenance record and cached power totals. Correcting maintenance exposed the second issue in the same six cases; refreshing the native power cache completed the fixture repair. The final eight affected current-save cases pass, including two negative tests strengthened to prove their unmodified bases reload successfully before mutation. These replace the original six failures and two potentially incidental passes. The other93 passing cases remain applicable. Original failures are retained; no runtime change or full-suite repetition was needed, and filtered exclusions are not passes.

Save119 and observation56 identify the new raw food, recipes and transformation event. This closes the bounded milling/cooking checkpoint. Sustained habitation, ordinary upstairs build-and-live, broader food processing and the earlier two-trip acceptance remain open. [Rules](grain-milling.md).

## Local automatic bed tending

Checkpoint122 covers **98 distinct passing cases across nine files: 64 new and 34 affected**. Optional watering/harvest orders pin an existing cultivated bed and use ordinary finite work. Coverage includes invalid atomic configuration, mature/dry/full conditions, holds and routes, remote/floor identity, other jobs on the target, pause/removal custody, replacement generations, cancellation, scheduling bounds, hidden controls and stale inspector actions.

A prepared mature bed completes native harvest and then paid watering within an **80-tick cap**, with physical food/water accounting, named completion events and identical in-flight save continuation. A second bounded case removes the order while its worker carries water and verifies that the native job still completes. Original schema117 planted-bed and meal saves retain their genuine previous-build continuation. Current-save validation, old-header rejection, detached observations, shared player/agent controls and recording replay also pass. Existing cultivation, upstairs work and telemetry checks remain intact.

The first gate passed97 and failed one held-water conservation assertion. That assertion omitted existing environmental vapor exports from the colony's water balance. The corrected test includes those exports and additionally checks that held depot water is unchanged; the failed name alone then passed. Original failure evidence is retained. Runtime source stayed unchanged throughout verification; filtered exclusions are not passes.

Save118 adds optional tending intent; observation55 labels order entities and transitions. No ordinary base-startup or endurance experiment was repeated. Prepared beds and affected floor work do not establish sustained habitation, the complete upstairs build-and-live journey or the protected two-trip acceptance.

## Local habitat food reserves

Checkpoint121 covers **64 distinct passing cases across nine files: 14 new and 50 affected**. Prepared habitats reproduced false readiness with food only in kitchen output and with eight separate half-unit piles. Food reserves now count whole, unpromised units separately at public storage, intact dock imports and loose piles. Physically combining parcels or moving output into public storage restores the corresponding reserve without granting food.

Checks cover source ownership, fractional quantities, food-lot metadata, holds, ordinary and selective reservations, atomic resident actions, player/agent parity, detached observations and hidden-panel explanations. A genuine schema117 meal-in-progress save from the previous build reproduces its exact two-tick continuation; named meal events and action replay agree. Existing water/bunk, personal recovery, carried freight and prepared-food checks pass. The first gate passed 63 cases; one intended prepared-food case was excluded by a mistyped name selector, then executed alone and passed. Source remained unchanged. Filtered exclusions are not passes.

Save117 is unchanged; observation54 describes the revised food reserve. These checks use prepared habitats and bounded recovery; they do not establish ordinary paid startup, sustained habitation or the earlier two-completed-trip acceptance. No endurance run was repeated.

## Local habitat readiness for water and personal bunks

Checkpoint120 covers **51 distinct passing cases across seven files: 15 new and 36 affected**. Before editing, prepared habitats reproduced both false-ready results: no drinking-water source, and all available bunks reserved for people outside the roster. Readiness now uses the existing drinking and personal-bunk predicates, plus finite availability and physical routes.

Checks cover liquid/temperature boundaries, public versus committed supplies, holds and pickup claims, unreachable stores, exclusive matching, equal coordinates across sites/floors, atomic resident additions, player/agent parity, immutable inspection, detached observations, existing-resident save preservation and hidden-panel labels. The first gate passed44 and failed7 new cases. Test-only repairs fixed an empty-packet merge that retained water, a shadowed variable and an upper-deck fixture that shaded the habitat solar panels. The seven targeted cases then passed. Game source remained unchanged during verification; original failures are retained and filtered exclusions are not passes.

No ordinary colony journey was added or repeated. Supplied inspector and arrival fixtures do not prove paid base startup, sustained habitation or the earlier two-completed-trip supply acceptance. Save117 is unchanged; observation53 describes the new derived readings. Other reserve types retain their previous accounting.

## Local personal housing at remote bases

Checkpoint119 covers **126 distinct cases across 12 files: 23 new and 103 affected**. The checks exercise site/floor ownership, assignment while away, native sleep and memories, invalid actions, current-save rejection, genuine schema116 migration and next-tick equivalence, player/agent parity, named ownership events, recording replay and collapsed UI controls. Existing room, comfort, recruitment and remote-care checks also pass.

A prepared safe habitat runs for **24 ticks**, with the crew member walking to their farther assigned bunk, sleeping and receiving the personal-quarters memory. A save loaded before the run produces identical state at the end of those24 ticks. The fixture supplies the room, air, warmth and residence; it is not ordinary paid construction or sustained habitation. Upper-floor coverage establishes assignment, room counts and save validity, not a newly verified upstairs walking journey.

The first gate passed120 cases and failed6. Four stopped on stale power totals in the prepared fixture; one assumed ground terrain at an orbital site; one retained the old remote-only no-owner sentinel expectation. Targeted corrections passed5 cases; the remaining upper-floor fixture then reached save validation and correctly rejected its sparse floor7 declaration. Declaring legal floor1 passed that last case. Runtime source remained unchanged throughout. Original failures are retained; filtered exclusions are not passes. No full-game or sustained-settlement completion is claimed.

## Local standing surplus collection

Checkpoint118 passes **282 distinct cases across 22 files: 65 new and 217 affected**, all on the first run. Coverage includes optional return plans, actual reachable stock, overlapping reserve/construction floors, physical inbound ownership, independent leg capacity, paid service funding, frozen active intent, collection-time reserve checks, outcome histories, genuine schema115 continuation, hidden controls and shared observations/recordings. Existing pickup and two-way native journeys also pass on this source.

A supplied-stock standing order completes one automatic pickup at **tick142 within a 240-tick limit**. Its fixture moves five finite starting alloy into the remote dock, without claiming a prior delivery. The scheduler requests two for home while protecting a remote minimum of two. Native loading and home unloading leave three at the dock; the policy counts completion only after home delivery and schedules its next assessment at the configured interval. Phase saves continue exactly, and the final home-unload recording replays to the same state.

This establishes scheduler and transport behavior from an explicitly supplied remote inventory. It does not establish a fresh-colony base startup, sustained habitation, or the earlier unfinished two-delivery acceptance. The existing construction-checkbox UI mock was updated to include its real owner and dataset fields before execution; its assertions were retained. No runtime repair or repeated gate was needed.

## Local pickup-only trips

Checkpoint117 passes **181 distinct cases across 17 files: 59 new and 122 affected**. Coverage includes atomic empty-manifest admission, native arrival and freight ownership, interruption and cancellation, honest absent outward proofs, exact phase saves, genuine schema114 continuation, hidden controls and shared player/agent recordings. Existing delivery-only, return-cargo and standing-policy paths remain covered.

An original-stock colony completes a pickup trip at **tick156 within a 240-tick limit**. Ordinary actions select explicit alloy collection, order the trip and designate one finite wreck salvage source after arrival. Native crew work extracts that source, loads one actual alloy from its ground pile and unloads it at home. The trip pays existing propulsion/service costs and preserves exact saves and next-tick continuation at every phase. This proves one gather-and-return journey; automatic surplus dispatch, base construction and sustained habitation remain separate acceptance work.

The first pass recorded 179 passes and two test failures. One new journey check misread the shared action's returned job ID and tried to designate mining twice. Another tried to preserve a named array property through JSON, which omits those properties; its rejection is now checked directly at the object boundary. Both corrected cases pass, without runtime changes or wider reruns. The 14 cases excluded by the exact save-case selector are not additional passes.

## Local return freight

Checkpoint116 passes **172 distinct cases across 18 files: 78 new and 94 affected**. Coverage includes optional manifest admission, native cargo ownership, interrupted and cancelled trips, each return phase, current saves, genuine schema113 continuation, the collapsed editor and shared player/agent observations and recordings.

An original-stock trip completes at **tick194 within a 240-tick limit**. Four distinct crew-worked freight jobs load at home, unload remotely, reload at the destination and unload at home. Each phase saves exactly and continues identically on its next tick. The journey returns one component from its actual outward delivery; it establishes transport, not remote production or sustained settlement.

The first pass preserved five failures. Four exposed a mismatch between native remote loading from dock imports and freight save validation; validation now accepts that actual dock owner while rejecting other positions and home import sources. One new delayed-admission test advanced the clock without its atmosphere history; it now uses an ordinary simulation step. The affected follow-up passed all 43 cases, including two new import regressions. Unaffected first-pass results were retained, without adding duplicate passes to the total. Standing two-trip delivery and sustained external habitation remain open.

## Local crew species

Checkpoint115 passes **166 distinct focused cases**: 47 new and 119 affected. The initial source passed 143 of145 cases:73core/recruitment/care,27interface/recording,6rootcare/medical/recording and37of39save cases. The two failures exposed validation order for malformed recruitment records. Legacy recruitment guards now run before physiology migration, and recruitment validation precedes final physiology validation. No rejection predicate was relaxed. All39save cases passed after the correction. Another21cases pass on that corrected source: two new bounded action-threshold comparisons plus19existing travel/recall cases. [Rules](crew-physiology.md).

Coverage includes all seven native food/water profiles, unchanged aggregate founder demand, stable artwork and recruitment identity, old-rate migration, strict current fields, finite paid consumption and recording reconstruction/replay. Each new action-threshold comparison uses identical finite starter stock and one tick per native/legacy branch: the higher-water profile consumes an earlier real water portion; the higher-food profile acquires an earlier real ration. A genuine schema112 save retains its original two-tick continuation exactly after projecting only validated neutral identity fields. Existing earlier-save and recruitment checks also pass.

One compatibility pass covered the remaining 366 files: 360 regular invocations and 67 exact selectors covering 68 cases in six longer files. All 427 invocations finished within their original simulation/action limits and 600-second cap, with no cancellation or timeout. The frozen inputs remained unchanged. The pass reported **3,249 passes and 27 failures**, plus one historical skip and the standing two-trip TODO.

All 27 failures are resolved through targeted follow-ups. Twenty-three synthetic historical-input cases now explicitly declare old founder rates before simulated time advances; old version headers are applied after guarded projection. A fresh comparison colony created inside the map-projection helper needed the same declaration. The declaration helper has a passing guard/purity case and cannot convert evolved colonies or recruited crews. All original assertions, genuine save fixtures, continuation oracles, resource checks and strict native-profile rejection remain. Four local command-line cases passed with child-process access. Their selected-test accounting excludes skipped parents and their unregistered nested cases; the initial accounting error is retained and corrected without another simulation run. Runtime source stayed unchanged throughout compatibility and these fixture repairs.

**3,443 distinct cases pass across the recorded scopes:** 166 focused, 3,249 first-pass compatibility, 27 corrected compatibility and one new fixture-guard case. Focused source scopes remain as described above; this is not a repeated full-suite run. Filtered cases are exclusions, not added passes. Independent reviews covered the implementation and initial fixture corrections; all first failures remain recorded. One historical skip and the standing two-trip TODO remain. Checkpoint91/109 stopped acceptance was not repeated, and sustained external habitation is still open. Earlier hydration results below retain their original source scope.

## Local crew hydration

Checkpoint114 passes **140 distinct focused cases**: 79 new and 61 affected cases covering drinking, bedside care, nursing, saves, interface actions, travel, medicine and recording. [Rules](hydration.md).

One compatibility pass covered the remaining 363 test files, excluding the original 13 focused files. It reported 3,148 passes and 39 assertion failures. All 39 failed cases passed after targeted corrections: historical save comparisons account for neutral hydration fields; current fixtures include required state; obsolete interface, building-list and observation expectations were updated; three local CLI cases required permission to start their child process. Current exact save roundtrips, original continuation hashes and archived fixture bytes remain unchanged. Runtime source stayed unchanged throughout that compatibility pass and its corrections.

Six files originally reached their 600-second file limit. One additional airlock case passed before its timeout. All **67 previously unproven cases now pass** through isolated selectors: two remaining airlock cases, 19 breeding, 16 husbandry, seven paid-night recovery, seven region cases and 16 water cases. Their original simulation, action, recording and assertion limits were retained, with a 600-second limit per invocation. The duplicate water-test name selected its two existing registrations once. These results closed the original coverage at **3,385 distinct passes**.

A subsequent acceptance review reproduced a real care-priority bug: critical thirst interrupted a dependent patient's paid meal, and a mobile cot patient left care to seek water. A narrow guard now preserves dependent care. After that change, **74 targeted cases pass**: 53 drinking/care/nursing, 19 travel/automatic-recall and two medical cases. Ten are new acceptance cases; 64 repeat affected coverage. The two patient regressions verify finite food/water ownership, exact current saves and identical results with optional recording disabled. Eight new automatic-recall cases cover the below25 threshold, reachable recovery, held/unreachable water, unsafe shelter and residents included in or excluded from the return roster. The positive drinking fixture initially used both allowed ticks walking; moving its start one step closer fixed that setup while retaining the two-tick cap and all safety and consumption assertions. Only its failed case reran.

**3,395 distinct cases pass across these recorded scopes.** The broad compatibility run precedes the final care guard; its affected behavior was rechecked in the 74-case gate. This is not a second full-suite run. One historical skip and the existing two-trip standing-supply TODO remain. Filtered cases in targeted reruns are exclusions, not additional passes. Initial failures and timeouts remain part of the evidence.

The initial 13 focused file launches stopped before TAP on one missing function brace; no cases executed. After that syntax correction, all 16 changed runtime modules parsed and the simulation imported. The first behavioral runs passed 122 and failed eight test setups/assertions: an incomplete upper-deck grid; four global-water assertions that also counted environmental hydrology; an outdated pointer-variable assertion; an action result treated as a job object rather than its ID; and a paused-machine fixture with stale power totals. Those eight named cases passed after test-only corrections. The pointer check now exercises click-versus-drag behavior. The 45 filtered exclusions in those reruns are not passes.

The revised local static export contains 214 byte-exact source assets, including 209 runtime modules, plus two generated files. Save112/observation47 remain local and unreleased. No ordinary sustained external-base run or previous checkpoint91/109 acceptance retry was performed.

## Local water recovery

Checkpoint113 passes 72 distinct cases:20new core plus2existing air-heat and18production cases;8new save plus4packaged-water cases;7new UI plus6start-condition panels;2new shared-action/recording and2new plumbing cases plus3existing water-device cases. Total39new/33affected. Initial runs passed68; four root test fixtures selected the wrong construction event, an unqualified crew identity, a tile instead of its water owner, or a claimant without living health. After correcting those setups, three cases passed and the partial-intake fixture exposed its missing initial pipe-water quantity ledger. That fixture now declares both initial quantity and energy. Only its failed named case reran; one filtered exclusion is not a pass. Runtime source stayed unchanged after readiness.

Coverage includes paid placement and floor pairs; native finite batch work, stock and fixed orders, committed/paused custody and environmental blocks; packet/room heat accounting and unchanged air packaging; partial intake capacity and pending haul claims; strict original/current saves, remote floor ownership and the genuine110 two-tick loading oracle; hidden menus, shared controls and local geometry. A synthetic near-complete batch finishes through one normal simulation tick, emits a named heat event and exactly reconstructs/replays with and without recording.

The water conversion starts from an explicit reference-energy boundary because waste chemistry is not modeled. UI checks are headless/VM/canvas commands. No new browser, full suite, ordinary external journey, repeated shipment or sustained habitation run was performed. The checkpoint91 and109 acceptance stops were not retried. [Rules](water-recovery.md).

## Local construction-aware supply orders

Checkpoint112 passes 81 distinct cases:15new import-policy cases plus10existing policy and20stock cases;9new save cases plus8existing saves;8new menu cases plus6existing panels;2new shared-action/recording cases plus3prior telemetry cases. Total34new/47affected. Initial runs passed79 and found two test assumptions: cells and components permit fractions under current rules. The rejection examples now use discrete tools; the save case also checks valid fractional components. Only those two named cases reran and passed. Their22filtered exclusions are not counted as passes. Runtime source stayed unchanged after readiness.

Coverage includes reserve-plus-direct-plan targets, construction-only policies, removed/paused/admitted plans, finite held/paid/transit/inbound/output owners, active reclamation and queued production, no duplicate upstream ingredient imports, home reserves/service/capacity/cadence, native loading ownership through future edits, strict original/current settings, and detached labeled observations. Genuine109 matches its original two-tick loading continuation; the existing genuine90 oracle also passes.

UI checks are headless/VM. No new browser, full suite, ordinary complete voyage, repeated delivery or sustained habitation run was performed. The open checkpoint109 ore chain was not retried. These focused results do not close the full external-base journey.

## Local production for construction

Checkpoint111 passes 90 distinct cases on their first runs:21new construction-production and18existing production cases;8new save cases and1prior genuine107oracle;8new menu cases and12prior routing/condition panel cases;2new shared-action/recording cases and20existing supply-stock cases. Total39new/51affected, zero failures or repairs. Eight name-filtered save exclusions are not counted as passes. The initial static estimate of83 missed seven parameterized supply-stock cases; actual named TAP confirms90.

Coverage includes exact pending-plan costs, lifecycle changes, held/committed goods, capped uncollected deliveries, real cargo replacing pickup intent, incoming freight, queued output, upstream component inputs, parallel factories, active tool-reclamation recipes, actual site/deck ownership and detached observation budgets. A bounded synthetic native operator case consumes one ore and completes two alloy while preserving its committed batch after plan removal. Factory output does not bypass ordinary haul/payment rules. Genuine108 and107 saves match the original two-tick continuations; supported modes, strict invalid saves and remote declared-deck roundtrips pass.

Source is unchanged since readiness. UI verification is headless/VM; no browser, ordinary colony, full suite, external-settlement endurance or repeat of the open checkpoint109 ore chain was run. The full gather/process/build/export journey remains open.

## Local paid-floor prerequisites

Checkpoint110 passes 70 distinct cases: 17 new and 13 existing controller cases, nine new and four affected save cases, seven new and 13 existing interface cases, two new and two prior shared-action/recording cases, and three affected native stair/floor cases. That is 35 new and 35 affected cases. One new save test initially changed a floor record's type and then incorrectly looked it up by its old type; its original failure is retained, the test captures the record first, and only that case was rerun. No runtime changes followed source readiness. Filtered exclusions are not counted as passing cases.

Coverage includes atomic pair admission and refusal, reused pending/paid floors, real support and current terrain, independent pause/remove/cancellation, retained native cargo, original107 duplicate rejection, strict paired saves, actual-floor and remote contexts, stale controls, both map markers, detached dependency observations and recording reconstruction/replay. A genuine schema107 floor-plan fixture preserves the original checkpoint109 two-tick paid-job continuation after changing only the version used for comparison.

One original-stock home colony completes the paid floor at tick10, admits its battery job at tick11, carries the equipment inputs at tick16 and finishes at tick27 within the declared 60-tick cap. The floor is admitted first at tick1; equipment inputs remain unreserved until the floor physically exists. Five alloy and one component are consumed across both builds. The new bank starts with zero energy. Six exact save boundaries, both named job handoffs and full observation reconstruction pass, with no grants, crew relocation or budget extension.

A browser check at paused tick16 creates both plans at surface13,13,0, shows the additional one-alloy floor cost, separate PLAN/FLOOR PLAN markers and collapsed floor/equipment summaries. Removing only the floor leaves the battery waiting with missing-floor guidance. Stock and clock stay unchanged during these actions; captured browser errors are empty. The temporary tab and server were closed. No remote or upper-floor browser claim is added.

Save108 permits only the canonical floor/equipment pair without new persisted fields; observation43 links prerequisites and both tile plans. [Rules](construction-plans.md#paid-floor-prerequisites). This does not close checkpoint109's capped ore/refinery/floor run, the full external-planet development journey or sustained habitation. The work remains local and unreleased.

## Local persistent construction plans

Checkpoint109 passes 74 distinct named cases on first runs: 13 new controller, 10 new persistence, 13 new interface and two new shared-action/recording cases, plus 32 affected construction/deck/outpost/stair/riser cases and four affected current-schema cases. Name-filter exclusions are not counted. No runtime repair followed source readiness. The genuine schema106 paid-floor fixture migrates without synthesizing plans and matches its original two-tick continuation after normalizing only the schema number.

The checks cover unreserved intent, finite local admission, holds and competing claims, actual floors, route/field-work changes, material choice, cancellation without respawn, bounded fair scheduling, changed placement, strict identities/ownership, detached readiness, player/agent parity and recording reconstruction/replay. Interface cases cover stale state/site/floor/intent guards and renderer markers. A paused browser check at tick1 creates one floor plan at surface14,14,0, shows its translucent dashed marker and collapsed panel, pauses/resumes it, and removes it. Stock and clock remain unchanged; captured browser error logs are empty. The temporary tab and server were closed.

One original-stock colony run attempted the ordinary mine/refine/planned-floor chain with a 40-tick depot cap and 80 additional ticks. A harness job-ID lookup error stopped the first launch at tick0; its bytes were retained and only that harness lookup was corrected. The actual run built a paid second depot at tick11 and completed one refinery batch, but stopped at tick91 with the two refined alloy still physically carried toward that depot. The plan correctly remained unpaid and waiting. Its 34 held starter alloy were untouched, total alloy remained 36 (36 initial minus two for the depot plus two refined), and the stopped save roundtrips exactly. No further ticks or colony adjustments were used. **Full native mine/refine/planned-build completion remains open**, as do the external voyage and sustained-habitation gates.

Save107 stores only pending intent; observation42 adds shared action/entity/event labels. [Behavior and limits](construction-plans.md). The work is unreleased; the full regression suite was not repeated for this increment.

## Local selected-recipe water delivery

Checkpoint108 passes 17 distinct cases on their first runs: eight new selected-recipe checks and nine existing plumbing/logistics cases. Finite sunberry and fungal-stew orders receive all required water and supplied ingredients; continuous buffers and remaining stock demand use the selected recipe. The checks preserve committed batches, incoming reserved/carried water, pauses, empty/frozen sources and default or absent recipients.

Remote upper-floor delivery retains actual parcel owners and named event locations, with water and heat conserved. Current save106 roundtrips and finite delivery continuation match exactly; observation41 remains unchanged. The new cases use supplied finite utility boundaries, zero colony ticks and bounded hauling calls. Typed stew ingredients replace equal starting food portions in the fixture. They verify input readiness, not crop/cook completion, paid construction, a voyage or sustained habitation. Existing logistics cases retain their separate bounded native farm coverage. No full-suite or browser rerun was needed for the two-line runtime correction. [Rules](plumbing.md#inventory-adapters-and-hauling-claims).

## Local area extraction

Checkpoint107 covers 33 distinct passing cases: eight new area-core, thirteen new view/helper/app-pointer/renderer, two new shared-control/recording cases, and ten affected single-order controller/telemetry cases. Two initial area-core cases needed fixture-only corrections for missing room data and an inaccessible synthetic active-job target; only those two were rerun. Original failures are retained, filtered cases are not additional executions, and runtime source did not change after readiness.

The checks cover reversed rectangle directions, resource filters, installed floors, deferred remote work admission, existing-order preservation, aggregate capacity and ID limits, atomic refusal, deterministic single-target equivalence, unchanged stock/RNG, save106 roundtrips, shared player/agent schemas, native one-tick scheduling and recording reconstruction/replay. UI checks include pointer/state/site/floor/mode guards, cancellation, outside-map release, one commit per gesture, ordinary pan/single extraction and actual hex renderer markers.

A bounded local browser inspection paused the starter colony at tick3. With the ice filter and area toggle, one drag created four orders; repeating it created none and kept all four. Escape restored Inspect mode and hid the panel. The displayed clock and depot stock stayed unchanged during designation, and the browser reported no errors. Mid-drag cancellation and preview colors were checked in focused cases, rather than separately captured in that browser run. The temporary tab and local server were closed.

Save106 remains unchanged; observation41 identifies the new action and summary event. The prior checkpoint106 native two-batch run remains evidence for ordinary mining execution; it was not repeated. No full-suite, external voyage or sustained-habitation claim is added. [Rules](extraction-orders.md#select-an-area).

## Local repeat extraction orders

Checkpoint106 covers 42 distinct passing cases: eight controller, six persistence, ten inspector, two shared-control/observation, fourteen affected extraction and two ice-heat cases. This is 26 new and 16 affected cases. Two initial controller cases failed because the test helper supplied a default count to exhaust mode; only those two were corrected and rerun. The six filtered-out cases in that rerun are not additional executions. No runtime change followed callable readiness. Save checks include copied orphan records, aliases, malformed descriptors, source/job references and the genuine schema105 fixture with its actual two-tick old-source continuation.

One original-stock seed1063 colony configured two batches at its existing surface ice seam. With no inventory grants, crew relocation or intervening management commands, ordinary crew work completed at ticks 15 and 20 within the predeclared 80-tick/81-action budget. The 12-ice reserve became 12 physical ice; reserve plus physical inventory was checked every tick. Input, configured, scheduled and both completion saves reload exactly. Named extraction/depletion events and all observed changes reconstruct the final state. The recording stayed within its explicit limits.

This verifies ordinary finite gathering at home. Remote use shares existing local-work admission; it does not establish the complete survey/gather/process/build/export journey or sustained external habitation. Controller edge cases use finite synthetic callback boundaries, and inspector checks are not a browser-session claim. The local export contains 199 byte-exact runtime modules. [Behavior and compatibility](extraction-orders.md).

## Local remote-base power and planetary daylight

Checkpoint105 covers 13 new and 14 affected cases: seven remote-cell checks, nine existing charging cases, six planetary-flora cases and five affected flora/cultivation cases. All 27 distinct cases pass. Two initial remote-cell tests needed corrections: the direct cancellation function returns no result, and a reserved job at valid home coordinates is not a malformed save. The corrected ownership case also reaches the earlier carried-shipment rejection rather than the later worker check. First failures are retained; only failed cases were rerun, and filtered-out cases are not counted. No runtime repair followed source readiness.

One supplied remote boundary with an empty bank and one physical cell completed autonomous collection at tick5 and installation at tick11 within 40 ticks. Exactly one cell became 100 kJ in the remote bank and its energy ledger; home injected energy stayed unchanged. Four exact save boundaries, the named installation event and observation reconstruction pass. The supplied bank, cell and mission are synthetic inputs: this is not a paid construction, harvesting, voyage or habitation acceptance claim.

A genuine schema104 original-stock save, with a native depot cell hold, migrates without state grants and matches its actual old-source two-tick continuation. Canonical outcrop daylight, orbital darkness, home/sector growth, night, temperature, overhead shade, dry beds and finite cultivated water are covered. New plant-stage observations preserve RNG and cargo state. [Behavior and compatibility](remote-base-essentials.md). The work is unreleased; full-game and sustained-base acceptance remain open.

## Local remote freight exports

Checkpoint104 extends selected loading to the actual remote dock through shared freight orders. Eight new core, four save/compatibility and three manifest-rendering cases pass. They cover actual cargo owners, pickup holds, capacity and salvage claims, cancellation, thermal and item metadata, upper-source event locations, original-schema rejection and genuine103 carried-shipment continuation. All 143 cases across 16 existing affected freight, actions, onward-travel and supply files also pass. That is 158 named checks for checkpoint104, with zero failures or skipped cases and no runtime repairs. The source fingerprint stayed unchanged. The static export contains all 196 runtime modules, and changed-document links and public-reference checks pass. The complete 336-file baseline was verified for checkpoint103; it was not repeated for this narrow extension.

One finite synthetic mission boundary also runs autonomous crew loading through shared commands: one loose alloy is collected at tick5 and loaded at tick11 within a 40-tick cap. Physical accounting, four exact save boundaries, remote semantic events and observation reconstruction pass. The setup moves finite starter supplies into a remote mission; it does not prove a paid fresh-colony launch, resource extraction, a voyage or sustained habitation. No repeated endurance run or rendered-browser acceptance is claimed. The local build is unreleased. [Behavior](remote-freight.md).

## Local resource moves and ground-pile holds

Checkpoint103 is implemented locally and remains unreleased. [Behavior and shared controls](resource-relocation.md) describe finite public-source reservations, crew delivery, held arrival and food losses without replacement.

- Core checks: 21 new named cases and 34 affected regressions pass, covering reservation/claims, multiple loads, thermal parcels, partial and total food loss, cancellation, pickup policies and structured events.
- Persistence checks: 18 named save/compatibility cases pass, including genuine schema102 migration and two-tick continuation, ownership boundaries, malformed policies and source/carrier corruption. These overlap some core regression coverage; their counts are separate scopes.
- Interface checks: 11 named source/quantity/picker/hold and stale-owner cases pass. These are focused interface checks, not a rendered-browser acceptance claim.
- Bounded ordinary colony check: seed1031 moves two units of starter alloy. Crew collect at tick5 and held arrival is verified at tick11. A branch from the first carrying boundary cancels at tick5 and reroutes cargo by tick6. Quantity accounting, boundary saves, recording reconstruction and shared-action replay pass without resource grants.

The full regression covers all 336 JavaScript files: **3,046 passed, zero failed, one historical schema36 capture-only skip and one existing standing-supply TODO** across 3,048 declared cases. Five files exceeded the ten-minute per-file limit; their original cases all passed when selected individually with unchanged simulation budgets. Four local CLI cases passed with child-process permission after the restricted runner blocked their launches. Original successful cases are retained; name-filter exclusions are not counted as tests. The runtime fingerprint remained unchanged throughout. Eight Python web-export and seven local-server checks also pass, and the static export includes all 196 runtime modules.

This work does not close sustained habitation, standing two-trip supplies or the complete external-planet development journey.


## v0.1.15 release scope

The first required full release run recorded 2,981 passing cases, 17 failures, one historical skip and one standing-supply todo across 3,000 declared cases. Repairs update stale version/identity expectations and UI fixtures while preserving their behavioral assertions, and handle absent legacy shuttle freight in read-only travel previews. The final full gate runs all tests in eight parallel groups; its outcome belongs to the release record below.

Version0.1.15 combines checkpoints83–102 (save102, region3, observation/recording36). The entries below preserve each checkpoint's focused checks and bounded native journeys. The [release record](https://github.com/Jaredcastorena/spacefortress/releases/tag/v0.1.15) records the final full CI, Pages and fresh-browser acceptance outcomes for the published commit. Standing two-trip/full-target and sustained habitation acceptance remain open; a release is not completion of the simulation.


Updated December 1, 2026. This is the compact evidence index for implemented and proposed systems. **Verified** means the named scope passed its stated check. **Pending** means evidence is not yet complete. **Failed** means a known check contradicts the requirement. None of these rows declares the whole game finished.


## Exact-tool reclamation in development save 102 and observation 36

[Exact-tool reclamation](item-reclamation.md) adds one-batch demand for a particular physical tool using native workshop hauling and production. Thirteen focused core cases, 149 affected existing cases, 12 new save cases, two shared-action/observation cases and one native lifecycle pass: 177 named JavaScript cases. Four affected existing recipe/food cases also pass after the final cancellation-event repair; these are subsets of existing coverage. The prior relocation-save file gate and both new/existing reclamation-panel file gates pass. UI files contain eight new and five prior declarations; wrapper results are not inferred named totals. Eight Python web-export cases pass.

The first approved ordinary colony run passed at tick 86 within a main cap of 180. Paid workshop construction, wiring and two manufacture batches created tools at ticks 41 and 55. The second was selected, cancelled and reselected at tick 55 without moving or reserving public stock. Native output hauling carried it at tick 59 and delivered it to the depot at tick 63. Only that second identity was then selected for workshop input hauling at tick 64; the first remained unchanged.

Applying a pickup hold to the actually carried second tool at tick 64 preserved its owned shipment. It reached input at tick 68 and committed to reclamation at tick 69. Selecting a future manufacturing recipe and zero future batches preserved the already committed identity and recipe. Completion at tick 78 consumed that tool exactly once for one alloy. Native pickup at tick 82 and depot delivery at tick 86 completed the run. Final 26 alloy, zero components, one unchanged first tool and next item ID 3 account for construction, two manufacture batches and one fixed-yield reclamation.

The sole branch from actual input-bound carrying at tick 64 cancelled pending demand without revoking cargo. The same unheld tool reached workshop input at tick 68 and remained unconsumed for three further ticks. The branch stopped at tick 71, using seven of fifteen permitted ticks. Its 25 alloy, zero components and two tools remain physical; the main state is unchanged. No inventory grants, crew resets, extra orders or native retries were used.

Twenty-five boundary reloads, per-tick recording/off and saved-continuation parity, 24 reconstruction windows and all 105 replayed actions pass. Main selected/cancelled/committed/reclaimed events carry the intended second identity; all three workshop completions are accounted for. First-tool metadata remains unchanged. The source stayed unchanged throughout the run. The harness permits legitimate same-tick output pickup while still requiring exact yield, physical ledgers and native transfer evidence.

The genuine schema 101 fixture is the previous ordinary colony's actual carried-relocation state at tick 45. Version-only migration and exactly two old-source continuation ticks to tick 47 match current code. Strict saves reject legacy, misplaced, aliased, accessor and malformed selectors while allowing held, moved or missing targets to wait. Valid empty batches with zero counters round-trip; selection normalizes empty batch storage. An empty `_items` array was already invalid under the existing whole-item validator, and its failed synthetic setup is preserved.

The paused browser check completed eight desktop/upper-floor actions before a narrow-layout fixture setup stop; only the remaining narrow segment was resumed, adding two actions. Both traces stay at tick 0 and have no runtime errors. Root reviewed desktop/narrow screenshots, replaced raw owner codes with readable locations and crew names, and passed the affected status case. All ten recorded actions, results, semantic events and reconstructed observations also match the final source without repeating browser actions or advancing the simulation.

First synthetic labor expectation, fixture metadata/topology, browser environment/selector/setup and read-only evidence-summary failures remain preserved. Review corrected cancellation events to name the current input owner before recipe reconfiguration and made held/claimed public output status explain its actual blocker. The final web export contains 200 files. Changed public files and the export are checked for private references. Bulk-resource dumping, broader recycling and sustained settlement operation remain open. No full-suite, endurance, commit or publication claim is made.

## Exact item relocation in development save 101 and observation 35

[Move and hold](item-relocation.md) reserves an exact public tool or keepsake for ordinary crew delivery to a selected same-site cell. Focused core checks cover eleven cases; 115 affected existing checks pass across construction, floors, item holds, freight, tools, work areas and crew arbitration. Ten new save cases and the previous item-hold save file gate pass. Two shared-action/observation cases verify matching player/agent results, inert rejection, detached ownership status, reconstruction and replay. These checks are distinct from the native lifecycle below.

The first approved original-stock, seven-crew run passed at tick58 within its cap of180. Paid workshop construction and wiring led to one tool manufactured at41. The same identity was reserved, cancelled and refunded to workshop output, then reissued with priority5 at41. Actual carrying began at45, staging at47 and placement at the exact requested tile with a pickup hold at49. It stayed there for four ticks. Release at53 allowed ordinary pickup at55 and delivery to the original depot at58.

One branch from the actual carried boundary cancelled the order at45 and returned the same unheld cargo to the depot at49, using four of its twenty permitted ticks. It did not change the main run. Both endpoints retain27 alloy, one component, one tool and next item ID2. No inventory grants, crew resets, extra orders or native retries were used. The source remained unchanged.

Eighteen saved boundaries and22 exact reload checks pass across main and branch. Recording on/off and saved continuation remain identical;17 observation-reconstruction windows and all72 replayed actions match. Named reservation, pickup, staging, placement and cancellation events retain the exact identity, along with normal job events. The cancelled carrying branch emits no placement or arrival-hold event.

Nine new UI cases and both existing hold/reclamation panel file gates pass. A paused synthetic browser fixture verifies eight shared player actions, exact floor0/1 targets, invalid-target retry, Escape/cancel, stale/site guards, priority and saved reload with no runtime errors. Desktop and narrow screenshots were reviewed. A real drawer-transition focus race was fixed and given a regression check; first assertion, fixture, environment and focus failures remain preserved. One early browser assertion failure did not export its recording before exit; its source/input/log/screenshot remain available. Later failures retain recordings. These UI fixtures prove no native transport or arrival.

Eight Python web-export checks pass. The final export contains197 files;31 changed public files and that export pass the private-reference check. Only browser focus restoration changed after the native run; simulation source is unchanged. The final runtime fingerprint is recorded in the version ledger. Requested generic freight/job gate filenames were absent; the existing freight-conservation/persistence and crew arbitration gates supplied the affected checks.

The genuine schema100 fixture is the prior ordinary colony's held workshop-output item at tick95. Version-only migration and two-tick continuation match the preserved schema100 implementation. Strict new saves cover both item families, public sources, carried/staged ownership, interrupted-source growth, legacy rejection, descriptors, aliases, exact metadata and dynamically blocked destinations. First synthetic core/save setup failures are preserved; their corrected affected cases pass. Bulk resource dumping, item-specific reclamation and sustained settlement operation remain open. No full-suite, endurance, commit or publication claim is made.

## Individual pickup holds in development save 100 and observation 34

[Individual item holds](item-holds.md) use actual physical identities across public-source availability, reservation and pickup. 142 named JavaScript cases pass: 19 focused core cases, 110 affected existing checks, ten new save cases, two shared-action/observation cases and one bounded native lifecycle. The final 19 focused cases are covered by the 17-case passing run plus a three-case affected subset after review repairs. The existing reclamation-save file gate also passes, with seven declarations. Three UI file gates contain five new, five reclamation and seven food-panel declarations; wrapper outputs are not inferred named totals. Eight Python web-export cases pass.

The original-stock/default-seven-crew lifecycle passed on its first execution at tick 95 within a global cap of 220. Paid manufacture produced a tool at 43, immediately held in workshop output. The second tool completed at 57. At 62, a hauler selected only that allowed second identity from the same output buffer; the first remained held. Applying a hold to the carried tool preserved its delivery, which reached the depot at 65. Selecting reclamation left the held item untouched through four additional ticks.

Release allowed exact pickup at 70 and workshop delivery at 73. Reclamation committed at 77. A new hold on the committed tool, followed by selecting a future manufacturing recipe, preserved its already owned batch. Completion at 86 consumed that exact identity with its held metadata and recovered one alloy. Physical hauling delivered the alloy at 95. The first held tool remained in workshop output. Final 24 alloy, zero components, one tool and next item ID 3 match paid construction, two manufacture batches and one reclamation batch.

Twenty-one saved boundaries, recording on/off parity, 24 observation-reconstruction windows and all 110 replayed actions match. Four hold transitions, two craft events, one reclamation event and three generic batch completions match the actual identities and yields. The source remained unchanged throughout the run. No additional colony ticks or retries were used.

The genuine schema 99 fixture is the actual carried-tool state at tick 56 from the previous checkpoint. It migrates version-only and continues exactly two ticks against the preserved old implementation. Current saves retain held public stock, cargo, workshop inputs/outputs/batches, personal items and freight; strict validation rejects legacy fields, malformed descriptors, aliases and misplaced metadata. Existing unique-item and whole-count checks still apply.

The paused synthetic browser check covers seven player hold actions across workshop input/output, depot, loose pile, carry, equipped tool and keepsake contexts, plus focus, hidden lists, stale controls, saved reload and 1360/390 px layouts. Root review checked both screenshots and replayed those seven actions against the final policy implementation to the exact saved hash. These checks do not claim native movement in those UI fixtures.

Review added an explicit arrival guard for held keepsakes during protected service and limited leisure-search refresh to released public keepsakes at the same site. First synthetic core/save fixture and UI fixture/listener/save-harness failures are preserved. The final export contains 195 files; all 40 changed public files and the export pass the scoped private-reference check. The requested legacy `tests/inventory.test.js` filename does not exist; explicit reservation/construction/hauling checks and the new focused cases cover the changed paths. This is bounded tool/keepsake policy verification; general dumping, item-specific reclamation orders, broad recycling and sustained settlement operation remain open. No full-suite, endurance, commit or publication claim is made.

## Tool reclamation in development save99 and observation33

161 named JavaScript cases pass: 12 new core and 131 affected existing checks, seven new save cases, eight previous hold-save cases, two shared-action/observation cases and one bounded native lifecycle. Two UI file gates also pass, containing five new reclamation and seven existing food-panel declarations; their wrapper outputs are not added as named totals. All eight affected Python web-export checks pass. [Reclamation rules](tool-reclamation.md).

The original-stock/default-seven-crew lifecycle ended at tick81 within a global cap of180. The paid workshop manufactured its alloy tool at43; the tool arrived at the held depot at51 and remained there through four further ticks. Releasing the hold allowed pickup at56 and workshop input delivery at59. Reclamation committed at 63. Selecting a future manufacturing recipe preserved that committed tool and reclamation recipe. Completion at72 consumed the actual identity and recovered one alloy; physical hauling delivered that alloy to the original depot at81. No replacement item ID was allocated. Final26 alloy, one component and zero tools account for paid construction, wiring, manufacture and recovery.

Fifteen saved boundaries, recording on/off parity, 21 observation-reconstruction windows and all95 replayed actions matched, including the rejected stock-target request. The semantic reclamation event retained the original tool metadata and exact yield, alongside two generic batch completions. The first native attempt stopped at56 because its test expected a delivery record without the legitimate existing recipe ID. Review authorized that assertion-only correction and one rerun; the source was unchanged. First failure evidence is retained.

Focused cases cover both materials, tool kinds, qualities and conditions; actual-source selection and altered intent metadata; holds/routes; mixed supplies and buffer capacity; active versus future recipes; raw-output projections; interruptions and physical spills; strict committed identity validation; and no tool output or new ID from reclamation. Genuine schema98 stock, tool and hold state migrates version-only and continues exactly two ticks. New recipe references and raw toolbench output cannot be smuggled through an older schema. The first synthetic save fixtures omitted a derived depot-total refresh; correcting only those fixtures resolved their failures.

The paused browser check uses a synthetic workshop at tick0, with six shared player actions, both recipes, batch/continuous orders, saved reload, focus, stale forms, repair/manufacture compatibility and1360/390px layouts. It establishes UI behavior, not native production. First UI fixture/local-listener failures and the focused core projection failure are preserved. Final export contains192 files; scoped public/export privacy and local-link checks pass.

This verifies bounded alloy reclamation in an ordinary paid colony and synthetic composite boundaries. Individual item designations, broader recycling, sustained settlement operation and the separate two-trip/full-target/habitation gates remain open. No full-suite or endurance claim is made; no commit or publication occurred.

## Depot supply holds in development save98 and observation32

132 named JavaScript cases pass: 11 new core and 90 affected legacy cases, 12 new consumer cases, eight new save cases, eight existing food-save cases, two shared-action/observation cases and one bounded native lifecycle. Four existing consumer file gates and two editor file gates also pass; their wrapper outputs are not inferred named-case totals. The final hold-editor gate contains nine declarations; the unchanged food-panel gate contains eight. All eight affected Python web-export checks pass. [Supply hold rules](depot-holds.md).

One original-stock/default-seven-crew lifecycle passed on its first execution, ending at tick 61 within a global cap of 160. The depot and workshop were paid before alloy was held, so their existing material parcels completed construction at ticks 9 and 17. A new cable purchase was correctly rejected while alloy remained held, without state mutation. Releasing the hold allowed paid wiring at tick 25. Holding the source again at the actual batch commitment at tick 30 did not revoke its materials; manufacture finished at tick 43.

The tool entered a depot holding tools at tick 51, confirming that holds permit incoming deliveries. Changing both depots' item rules made the stored tool eligible for ordinary evacuation, but its withdrawal hold kept it in place through four additional ticks. Releasing the hold allowed actual pickup at tick 56. Holding that source again after pickup left the owned cargo intact, and it reached the other depot at tick 61. Identity, maker, alloy material, quality 2 and condition 100 persisted. Final totals of 25 alloy, one component and one tool match paid buildings, cable and recipe costs. Ten saved boundaries, recording on/off parity, 16 reconstruction windows and 77 replayed actions match, including the intentional rejected purchase's exact result.

Focused checks cover mixed-resource offers, actual pickup rechecks, exact floors, source-aware direct payment including floating remainders, production-condition availability, personal meals, finite suit refill, saved equipment/keepsake claims, protected-service custody, paid care/freight paths, refunds and aging. Holds do not remove material from physical totals or make-to-stock counts. Wildlife consumption and environmental behavior retain their existing rules.

Genuine schema97 food and item policies migrate version-only and continue two exact ticks. The earlier food-save tests now compare the current schema dynamically while retaining their original minimum policy version. First synthetic fixture failures are retained. Browser checks found and corrected summary-keyboard handling before the editor was accepted. Visual review then replaced repetitive per-resource forms with a compact selected-resource editor. Only affected editor/browser checks were repeated; the native-tested engine files remained unchanged. The final browser check covers four player actions at tick 0, saved reload, focus, resource switching, stale forms and desktop/narrow layouts. This is one bounded local lifecycle, not a whole-game suite or sustained settlement claim. Standing supplies' two-completed-trip and habitation gates remain open.

## Depot food sorting in development save97 and observation31

88 named JavaScript cases pass: 12 food-sorting cases, 71 affected food/meal/hauling/item/deck/inventory regressions, two shared-action/observation cases, two actual personal-meal pickup cases and one bounded native journey. The independent save gate contains eight declarations and the two panel gates contain eight new food and seven existing item declarations; those runner outputs report file gates, so they are not added as named-case totals. All eight affected Python web-export cases pass. [Food sorting rules](depot-food-filters.md).

The original-stock/default-seven-crew journey built its depot at tick 9 and galley at tick 17, paid the enabling cable at tick 25, committed a batch at tick 30 and cooked at tick 43. Crew collected the two prepared portions at tick 48 and delivered them to the prepared-food depot at tick 51 within a global cap of 160. Both depots had priority 3, making admission decisive. One branch from the actual carrying boundary swapped raw/prepared admission and delivered the same meal to the original depot at tick 52 within 30 additional ticks. Batch identity, maker, quality 2, recipe and two-ration ingredient composition persisted; age continued from the ingredients to 51/52 instead of resetting. Both endpoints contain 27 alloy and 2 components after paid construction and wiring. Total food 28 includes four portions produced by the unchanged starter farm; cooking converts two raw portions to two prepared portions.

The first native check stopped at tick 28 because its test ledger incorrectly capped food at the initial 24. A recorded starter-farm batch explains the two added fungalcap portions exactly. The first state, test and log were preserved; only the accounting check was corrected, and the same actual tick 28 state continued under the original cap. No replacement colony, supply grants, labor tuning or extra production order was used. Seven saved boundaries, recording on/off parity, 15 reconstruction windows and 64 replayed actions match across the complete recorded journey and carrying branch.

Focused review also corrected malformed filtered-food admission and an action adapter that reported a rejected quality range as successful. The personal-meal tests verify both selective reservation protection and unchanged ordinary food behavior. Genuine schema96 item-filter policies migrate version-only and continue two ticks exactly. The zero-tick browser check exercises three Apply actions and one Clear, saved reload, preparation modes, null/empty lists, focus, stale forms and 1360/390 layouts. No sustained nutrition, refrigeration, whole-game suite or new settlement habitation is claimed; standing supplies' two-completed-trip gate remains open.

## Depot item sorting in development save96 and observation30

Six core/regression files pass: depot item filters, storage, depot limits, industry, tool inventories and industry supply batching. The final runner reports these as six file gates, so no aggregate named-case count is inferred from declarations. Separate checks pass for eight save cases, seven panel cases, two shared-action/observation cases, the native journey below and eight affected Python web-export cases. [Item sorting rules](depot-item-filters.md).

The sole original-stock/default-policy native run completed at tick 51 within a 160-tick cap. Crew built a depot at tick 9 and a workshop at tick 17, then paid wiring connected the configured workshop at tick 25. One batch committed at tick 30 and produced an alloy mining tool at tick 43. The original depot accepted engineering kits; the new depot accepted alloy mining tools, with both at the same hauling priority. A real carrier collected the tool at tick 48 and stored it in the matching depot at tick 51. A single branch from that actual carrying boundary swapped admission and rerouted the same item to the original depot by tick 52, taking four ticks within its 30-tick cap. Quality2, condition 100, maker and identity remained unchanged. Both endpoints contain 25 alloy, one component and one tool, matching the paid construction, wiring and recipe costs.

Seven saved boundaries, recording on/off parity, 15 complete reconstruction windows and 64 replayed actions match. Focused checks cover mixed identities, property matching, whole-item capacity, per-item source rejection, stale pickup identity/condition/policy, actual-floor addresses and carried ownership. Review closed a malformed-admission edge case: filtered shipments must validate the whole item set, preventing duplicate cross-family IDs or uncounted extra item metadata from passing admission. The direct helper reproduction did not demonstrate duplicated native cargo.

The genuine schema95 fixture preserves real traffic rules and area assignments through version-only migration and two exact native ticks. Browser checks exercise five player actions at tick 0, keyboard operation, separate drafts, Apply/Clear, save/reload, focus, stale selection and desktop/narrow layouts. Keyboard checks also exposed and fixed summary-Space propagation and numeric-field blur focus stealing. Unit checks cover floor/replacement ownership; the browser uses the original surface depot. First fixture, harness and admission failures are retained with their corrections. The planned workshop location was corrected before any native ticks so the paid cable actually enabled power. One seed and region2 are covered; no whole-game suite or sustained habitation claim is made. Standing supplies' two-completed-trip gate remains open.

## Crew traffic preferences in development save95 and observation29

173 distinct JavaScript checks pass: 40 new cases (19 routing, 6 command, 8 save, 4 panel, 2 shared-action/observation cases and 1 native comparison), 90 existing crew-area/deck/vertical/airlock-core cases, and 43 existing animal-transport, airlock-integration and expedition cases. All 8 affected Python web-export checks pass. [Traffic preference rules](crew-areas.md#traffic-preferences).

The first original-stock/default-policy native comparison reached tick 9 within its 40-tick main cap. A builder collected the real two-alloy construction parcel at tick2. Marking cell9,9 as Avoid left cargo, positions and job ownership unchanged, then the carrier physically followed9,10→10,10→11,9, delivered materials at tick6 and completed the paid depot at tick 9. A single branch from that same actual carrying boundary cleared the preference and restored the original9,9→10,9→11,8 route, also completing at tick 9 within 20 branch ticks. Both paths contain three walking steps; this proves route choice, not faster travel. Final alloy36→34 matches construction. Five saved boundaries, recording on/off parity, three complete reconstruction windows and a 13-action replay match. Source fingerprints remained unchanged.

Focused routing checks cover preferred detours, necessary avoided cells, conflicting overlaps, explicit floors, closed access, deterministic unchanged routes without preferences, pure queries, and physical return allowances distinct from traffic scores. A finite actual airlock cycle retains requests, chamber permissions and cargo; another check verifies the weighted permitted first step within a chamber. Handler collection and escort preserve paired movement and their native cadence. These are focused scenarios, not claims of sustained habitation or a broader completed expedition.

The genuine schema94 fixture contains real work/shelter assignments and an active shelter order; migration changes only the version and reproduces two native ticks exactly. Browser checks exercise actual keyboard selection, player actions, focus, current-floor overlay, saved Avoid reload, clearing to an absent default, and desktop/narrow layouts. Both browser traces contain eight records at tick 0; they make no movement claim. The initial routing-test failures concerned fixture assumptions about equal-length detours and a nonexistent traversal field; the first failures were retained before fixing the tests. No whole-game suite or long-term endurance claim is made, and the standing-supply two-completed-trip gate remains open.

## Crew work areas and shelter in development save94 and observation28

214 distinct JavaScript checks pass: 14 area mechanics, 15 save cases, 41 shelter and priority cases, 6 panel cases, 3 shared-action/observation cases, 4 travel precedence cases, 1 native journey and 130 existing crew-life, nursing, medicine, industry, expedition, airlock and production-readiness cases. All 29 Python tooling checks pass. [Work-area and shelter rules](crew-areas.md).

The first approved original-stock/default-policy journey ended at tick67 within its 140-tick cap. A builder collected two alloy outside the assigned work area at tick2. Calling all seven crew changed orders without moving anyone. At tick3, the parcel was physically set down at its real location, still reserved to its construction job; all seven crew reached the designated shelter by tick5. Cancelling shelter let native pickup and construction resume, completing the new depot at tick16. Expanding the work area then admitted the previously excluded mine, and five ore reached the designated depot by tick67. The excluded old depot received none. Alloy36→34 and ore0→5 match the paid work. A branch from the real carrying boundary verifies that an ordinary area edit preserves the parcel's original delivery through tick6, while excluding new construction work.

Eight saved boundaries, recording on/off parity, 17 complete reconstruction windows and an 83-action replay match. Focused checks cover safe work release, strict registry/policy admission, genuine schema93 migration, physical food/item/heat custody, current-floor shelter targets, opened meals, patient care, existing service jobs, immobile crew and active traversal ownership. Four synthetic travel cases use seven full ticks across five snapshots to check outward and return boarding, salvage set-down, and away/transit deferral; they do not represent complete paid journeys.

The browser verifies actual map add/erase, drag-pan without painting, Escape, a 35-cell compartment selection, assignments, individual and group calls, requested-order save/reload, site/reset ownership and desktop/narrow layouts. Its 44+7 trace records remain at tick 0; installed-floor invalidation has focused coverage. Browser checks do not demonstrate shelter movement or endurance. Initial fixture, test-import and browser-harness failures were preserved and corrected. No whole-game suite, complete shelter airlock cycle or sustained habitation claim is made. Standing orders' two-completed-trip gate remains open.

## Conditional work orders in development save93 and observation27

163 distinct JavaScript checks pass:13 condition mechanics,12 save cases,6 panel cases,3 shared-action/observation cases,1 piped-refill case,1 native journey,76 existing industry/readiness/route cases and51 existing production/floor/save/plumbing/route-observation cases. All29 Python tooling checks pass. [Conditional work-order rules](production-conditions.md).

The original-stock/default-policy native run reached tick115 within its160-tick cap. Mining made five ore available19; the eligible amount remained five through input carrying55 and waiting input61. First commitment67 moved one ore into its paid batch, leaving four available without destroying it. The now-false condition did not interrupt that batch; it finished78. Six waiting ticks produced no next batch despite waiting inputs. A shared threshold edit84 allowed the second batch85→96, which also finished after its commitment made the condition false. Both batches' alloy physically reached the depot109; six more ticks produced no third batch. Totals40alloy/3ore match two paid conversions. Twelve saved boundaries, recording on/off parity,29 complete reconstruction windows and120-action replay match; both start events retain exact precommit assessments.

Focused checks cover all-site/full-floor packaged stock, own-input and storage-transfer continuity, other-consumer claims, excluded committed/personal supplies, strict AND/band comparisons, new-pickup release, metadata preservation and continued paid work. A water-outlet check verifies the shared demand also stops new piped refill while preserving delivered water and total water. Condition-blocked operation events require that specific selected reason; an earlier pause does not get mislabelled.

A genuine schema92 linked-workshop fixture retains its original state and exact two-tick continuation. Strict validation rejects old-schema, unsupported-owner, shadowed and malformed state; saved carried water and committed batches continue. Browser checks verify actual map selection, keyboard rules/apply/remove, available/met diagnostics, save/reload, unrestricted reset, drafts/focus and desktop/narrow layout at tick 0. First fixture/fingerprint-format assumptions were preserved and repaired with affected checks only. No full game suite, new native food/thermal/discrete-item journey, standing-policy repeated delivery or sustained habitation is claimed.

## Workshop routes in development save92 and observation26

127 distinct JavaScript checks pass:14 route mechanics,13 save validation,6 panel,3 shared-action/observation,1 native journey,21 existing industry/batching and69 existing production/storage/save/telemetry cases. All29 Python tooling tests pass.

Focused mechanics cover selected input depots/dock imports and output depots, explicit holds, actual-floor addresses, unchanged native priority/capacity, released uncollected claims and preserved carried deliveries. Strict persistence retains missing-store addresses and rejects malformed, shadowed or prematurely introduced links; a genuine schema91 fixture preserves physical continuation. Player/agent controls, typed events, detached observations and zero-tick replay/reconstruction pass. [Supply-route rules](production-links.md).

One reviewed original-stock/default-policy journey completed within its180-tick cap: paid new depot9, five mined ore physically stored63, selected-source ore carried70 and delivered76, staffed refinery batch81→92, and two alloy delivered to the selected output depot102. Alloy36→34 construction→36 production and ore5→4 reconcile exactly. Seven saved boundaries, recording on/off parity,26 complete reconstruction windows and120-action replay match. An observed uncollected output claim released at93 without moving inventory; ore already carried at70 completed delivery76 after an input hold, within its20-tick branch cap. No grants, forced positions, need resets or recovery actions were used.

Chrome verified actual map selection, keyboard editing/apply, saved selections, empty holds versus unrestricted lists, focus/drafts and desktop/narrow layouts. That browser check used zero simulation ticks; the separate native run establishes physical production. Initial fixture-priority, legacy-guard-order and disabled-hauler assumptions were corrected with affected checks only; their first failures remain preserved. No full game suite, new food/thermal/discrete-item journey, standing-policy repeat completion or sustained habitation is claimed.

## Standing supplies in development save91 and observation25

Ninety-six distinct focused JavaScript cases pass: 20 stock/service-funding, 10 policy-core, 8 save, 6 panel, 3 shared-action/observation, 2 native-boundary cases and 47 existing preflight, construction and supply compatibility cases. All 29 Python tooling tests pass. One explicit TODO retains the unmet two-completed-trip acceptance. [Standing supply rules](standing-supplies.md).

The original bounded experiment used original stocks and default policies, selected two founders and requested30 units against an18-unit hold. Its first air18 shipment loaded63, delivered181 and returned home204. A second assessment264 reserved food2/water2/components1, which loaded280, but departure remained short of breathing mix through the500-tick cap. The policy had one completed trip. Finite ownership, exported-resource reserve checks, saved continuation, recording parity and125 complete observation-reconstruction windows passed through the stop. Full replay and additional branches were not attempted after that first stop; no recovery actions, resource grants or crew substitutions were used.

Review found a real admission defect: at263 the automatic planner offered a positive manifest despite zero reachable air and an already-known service-air gap. Automatic dispatch now requires every current departure service gap to be fundable before it reserves cargo. Eight targeted regressions cover all native service resources, loaded stores, numeric tolerance and unchanged manual admission. Only the stock-preview source changed after the original native experiment.

A genuine204 boundary fixture verifies the corrected264 assessment waits with `departure_supplies`, retains one completion, creates no new reservation/run/job and schedules the next check324. Saved continuation, recording on/off parity,15 full reconstruction windows and60-action replay match. An explicit manual order still physically loads its five units by280 within a30-tick branch limit. Native preparation begins in the loaded tick; no mission departs and no later ticks run. The original full failed test and stop are preserved locally; routine tests retain a TODO instead of repeating the500-tick experiment.

The genuine schema90 fixture retains its original active trip and physical continuation without invented policies. Chrome verified keyboard configuration, a real crew-unavailable blocker, pending policy save/reload, pause/edit/remove, draft reset and desktop/narrow layout. It did not force an active trip after that blocker. Focused tests independently cover active-run preservation. Initial harness and funding-guard failures were preserved. No full game suite, two completed automatic trips, fully met target or sustained ordinary habitation is claimed.

## Supply runs in development save90 and observation24

Ninety-seven distinct JavaScript cases pass across focused gates and affected follow-ups: 9 controller, 9 save, 6 panel, 1 native journey, 3 shared-action/observation and 69 existing freight, departure, recording and trade-save compatibility cases. All 29 Python tooling tests pass. [Supply rules](supply-runs.md).

The first bounded native run used original finite stock, default policies and two explicitly selected founders. Food, breathing mix, water and components loaded at tick40, departed119, arrived141, delivered151 and returned the original living crew home174, within a240-tick limit. Actual reservation, carrying, staging and terminal work were observed. Six saved phase continuations, recorder on/off parity, complete observation reconstruction and exact action replay passed. Reused boundaries verify stopping automation leaves physical work intact and manual outbound recall physically returns while the order remains interrupted.

Strict admission rejects malformed, shadowed and prematurely introduced state, invalid identities/chronology and mismatched jobs/trips. A genuine schema89 fixture loads without invented orders and retains its original physical continuation. After final validator refinements, all eight frozen native phase/cancellation/recall saves were checked again for exact admission and next-tick continuation; the journey itself was not repeated.

Chrome verified keyboard operation, actual shared start/cancel dispatch, pending save/reload, preserved freight ownership, new-colony draft reset and desktop/narrow layouts. Review fixed hidden crew selection and keyboard focus within the freight panel. A subsequent precision-only display change has a focused small-quantity regression; the browser was not repeated for it.

Initial fixture/harness failures and a stale observation-version assertion were retained and corrected; only affected checks were repeated. No full game suite, repeated schedule, ordinary outpost habitation or automated discrete-object journey is claimed. Existing native freight coverage separately exercises a real crafted object and prepared food. The new controller uses those same inventory operations without handling their contents.

## Colony exports in development save89 and observation23

Ninety-seven distinct JavaScript cases pass across focused gates and targeted follow-ups: 13 export-core, 12 export-save, 9 panel, 5 native integration, 3 recording/history parity and 55 existing trade/history/meal compatibility cases. All 29 Python tooling tests pass. The genuine schema88 fixture retains its original visiting merchant, cargo and chronicle while matching the previous source's physical continuation. Legacy visitors acquire no retroactive alloy. [Trading rules](trade.md).

Native cases cover food reservation, carrying, delivery and exchange; ordinary spoilage and replacement through reload; cancellation; extraction and export of finite ore/ice with actual ice heat; and six mixed exchanges exhausting the merchant's alloy budget. Receipts and chronicle links survive recorded replay. These bounded scenarios pause competing production through ordinary controls. Food composition/near-expiry metadata fixtures are declared. They do not establish a complete farm/kitchen/export production chain, export-specific expiry journey or colony endurance; existing purchase expiry coverage remains separate.

Review fixed a real provenance defect: a live remainder of an exported meal could disagree with the historical receipt. The new targeted regression verifies matching portions load and contradictory metadata rejects both load and payment before mutation. Original failed evidence is preserved. Other initial fixture/assertion failures were corrected within the original bounds. Checks span reviewed source versions; only affected receipt cases were repeated after the final guard.

Exported Chrome exercised the actual export-food button, recorded player dispatch, pending payment, focus, desktop/narrow layout and pending save/reload. The browser did not simulate a completed export. Its post-success temporary-profile cleanup error was preserved and then resolved. No full game suite was run for this checkpoint.

## Persistent chronicle in development save88 and observation22

Eighty-four distinct JavaScript cases pass across focused gates and targeted follow-ups: 12 core, 6 save, 8 existing trade integration, 5 panel, 3 new recording/death cases and 50 affected compatibility cases. Core checks cover all eight typed milestone payloads, detached queries, pruning, durable facts and corruption rejection. Strict trade references match actual saved exchanges, and arrival records admit one or two passengers. A genuine schema87 colony with a prior contact migrates without inventing history and preserves the original source's 12-tick physical continuation. [Chronicle rules](world-chronicle.md).

The existing supplied purchased-freight trip verifies linked contact, exchange and arrival history through in-flight reload, paid recall and home return. Recorded player/agent and unrecorded contact commands yield identical saved state. A declared near-death fixture uses ordinary need damage and cleanup to record one recognized death, retained through reload. The compatibility gate covers existing observations, recordings, recruitment controls, outpost controls, sector travel and onward telemetry.

All 29 Python tooling tests pass. Exported Chrome exercised an actual contact, history filters and save reload, retaining the entry without view actions changing the simulation. Desktop and narrow layouts were inspected. An initial empty-filter issue was fixed; its failed evidence was retained. The browser export predates a later strengthening of registry validation; its status/UI interface is unchanged, and the final native contact/save tests cover the stricter references. Checks span reviewed source versions with affected follow-ups. No full game suite, generated civilization history or settlement-endurance claim is made.

## Direct travel in development save87 and observation21

Supplied remote-to-remote flights pass finite route/funding, physical boarding, freight and salvage custody, pending cancellation, in-flight recall, reload, first-sector kit and blocked-arrival checks. The bounded native journey reaches a second remote site, returns home and revisits retained source stock. A separate branch verifies that an unusable first landing keeps its kit and remains saveable with home recall available. The genuine schema86 fixture retains its prior physical state and matches the previous source's three-tick continuation. [Direct-travel rules](direct-travel.md).

There are 142 distinct passing JavaScript cases across the focused gates and targeted follow-ups: core12, save9, existing expedition15/preflight14, panels8, native integration5, new observations2 and affected compatibility77. The compatibility gate covers recordings, crew selection, return rosters, freight conservation/persistence and sector travel. Review corrected solar kit deployment ordering before a blocked arrival; the affected solar and first-sector cases pass. Initial test fixture failures and their corrections are retained in local evidence.

All 29 Python tooling checks passed. Chrome exercised the exported app's collapsed panel and actual prepare/resume/prepare/recall buttons, with recorded player sources and no runtime errors. That browser scenario used a declared finite outcrop fixture; it does not prove an ordinary colony journey. The native integration cases supply the separate journey evidence. The full game suite and sustained resident endurance were not rerun for this checkpoint.

## Merchant trade in development save86 and observation20

Finite Tether Exchange visits, delivered payment, partial hauling, cancellation, expiry, exhaustion of visitor stock, persistent price discounts and strict save admission have passed focused checks. The migration fixture was generated by the prior schema85 source and preserves all prior values. A purchased two-component shipment completed physical storage, loading, a supplied wreck trip, an in-flight reload, recall, exact return-fuel payment and unloading with its faction history intact. [Trading](trade.md)

The shared affected suite passed 143 cases. Its two failed hauling checks used one worker who prioritized life support before the trade shipment. The revised fixtures pause that competing input delivery through the ordinary control at setup. Both passed with the original bounds and conservation requirements. One added travel check passed, yielding 146 distinct verified affected cases on unchanged game source. All 29 Python tooling checks passed. Chrome exercised the exported game's contact, arrival and order buttons, pending payment display and panel state retention.

These are bounded feature and compatibility checks. The full game suite and sustained settlement endurance were outside this checkpoint.

## Breathing mix and suit oxygen in development save85 and observation19

Focused tests cover the heat gained and lost by a new batch in warm and cold rooms, recorded hauling through reload, tank and scrubber delivery, shared preflight supplies, and pressure-limited suit release. A genuine schema84 colony with two units of shuttle freight migrated with all prior values preserved. Each site received two zeroed counters for heat exchanged during packaging. [Gas heat](gas-heat.md#packaged-breathing-mix-and-suit-oxygen)

Chrome rendered a saved cargo stack at −20 °C and a suit at 30 °C in its collapsed Emergency oxygen panel. All 29 Python tooling tests passed. The full JavaScript run passed 2,365 cases and skipped one historical capture. One ice-to-air integration test still expected a count-only output. Its corrected assertion checked all ten units and their heat against the room ledger and passed on the same game source.

## Mined ice and paid melting — development save84 and observation18

Six inventory cases, six save cases, two extraction cases and two powered processor cases cover cold cargo, mixed water/ice shipments, interruption, migration and retained heat. A genuine schema83 save migrated with the same six mined ice and no change to its other fields. Cold input continued warming after the operator had finished all 20 work. A nearly melted batch reached the melting target first and waited for the remaining labor. Normal ticks, a power preview, pause/resume and reload verified the once-per-tick electrical limit. Existing mining, hauling, crop and dismantling tests passed.

Chrome rendered saved cold comet cargo and the processor's 160 kJ outstanding heat for two units of solid ice at 0 °C. The full JavaScript suite ran against the same source throughout: 2,348 passed, zero failed and one historical capture-only case was skipped.

## Sealed water in cargo — development save83 and observation17

Seven inventory cases cover fractional depot reservations, splitting, mixing, zero energy, numerical bounds and rollback. Device checks transfer warm and mixed-phase water across the floor and plumbing. Freight checks cover loading, cancellation, unloading, salvage and dismantling. A genuine v0.1.14 save migrated with only its schema number changed. A recorded partial haul reconstructed the heat held by the hauler and the receiving machine. Chrome displayed a saved depot's ice and liquid at 0.0 °C in the inspector.

The full Node run passed 230 of 234 test files on its first pass. Three files passed their simulation cases and required a rerun of the command-line cases with child-process output available. The fourth file passed all seven overnight recovery cases in that environment. All 29 Python export and server tests passed. A fractional reservation fix made during the full run passed all seven inventory and four freight checks afterward.

## Water pipe expansion

Five focused cases cover freezing through room contact, volume relief through pipes and risers, pump and intake limits, safe headroom, and burst persistence. In a saved colony, a player step and an agent step produced the same damage and water state. The pipe retained solid ice while liquid leaked on the correct deck. Affected plumbing, thermal, maintenance, riser and inspector checks passed across 91 cases. [Ice rules](water-phases.md) and [focused tests](../tests/ice-expansion.test.js).

## Local gas compression — schema82 / observations16

**Verified, focused scope:** 23 primitive cases and 19 integration/migration cases pass. The integrated model uses finite paid pump/vent/extractor allocations, limits useful work to 65%, retains work in receiving gas and settles the remaining motor heat at the actual drive room or space boundary. Vent pressure targets include the full paid heat allocation. Strict schema82 ledgers, authentic schema81 migration, named events and recording labels are implemented. Initial assertion-only rounding and undefined-value failures were corrected and the affected checks pass.

**Verified, focused safety:** five cases cover humid exhaust with finite latent heat, smoke-only filtering, airlock pressure gaps, oxygen bounds and temperature admission. The initial humid-case failure used a rounded literal budget; the assertion now uses the exact paid allocation times 0.65 and all subsequent heat/latent/bank checks pass. No runtime change was needed. Five strict neutral compression-projection cases and seven affected vapor-projection cases also pass.

**All 50 original compatibility failures have passing follow-up evidence.** The initial run counted 2,253 passes, 50 failures and one historical skip across 2,304 cases. Focused checks covered paid power, heat accounting, historical saves, observation versions and four local command-line tools. The exhaust target now includes the motor heat left in the source room.

Two synthetic airlock journeys exercised the final boundaries. With 0.1 units of habitat gas and its heat initially stored in a separate room, a carrier's suit refill triggered a sealed correction on tick 19. The carrier delivered the parcel on tick 24. In the original freight setup, chamber oxygen fell below the 0.16 partial-pressure floor while the carrier stood in the doorway. Allocating one point of starting suit oxygen to the chamber let the crew complete the same finite freight round trip on tick 102, including suit release, gas capture, helper delivery and action replay. The original safe stop and the successful setup describe different initial conditions. These results cover bounded trips. Ordinary colony endurance remains open. [Compression rules](gas-compression.md).

## Local water vapor — schema81 / observations15

**Verified, focused scope:** 20 phase-equilibrium/rate/capacity cases, 15 mixed-gas transfer and safety cases, and 11 independent integration/migration cases pass. These cover finite combined water/energy, vacuum exports, actual-deck condensate custody, exact reload continuation, player/agent parity, stable observation/event owners and authentic schema80 migration. Initial zero-temperature equilibrium failures and one missing-deck synthetic fixture failure were preserved and repaired; affected follow-ups pass.

**Compatibility repairs verified cumulatively:** the complete 2,255-case gate finished with 2,133 passes, 121 failures and one historical skip. Three targeted repair batches then ran 105, 49 and two selected cases, with 94, 47 and two passes respectively. Every original failure now has a passing targeted result; no new regressions remain in the selected checks. Named-case coverage was checked against each selection, and filtered skips were excluded. There was no second full-suite run.

Repairs correct synthetic three-species gas fixtures, dry upstairs cells retaining cloned pond heat, and water comparisons that omitted explicit vapor exports. Longer recordings use complete bounded windows with the original per-window limits and scenario budgets. Complete deltas are reconstructed before successful windows are reduced to a labelled event/action index; failed windows retain their raw bytes. Aggregate artifact size and recording time can increase. Existing replay, physical custody, action limits, temperature thresholds and exact continuation checks remain intact; no additional full simulation replay was added for night recovery.

Each run retained its starting inputs. The initial repairs also moved condensate diagnostics into the shared gas readout and added observational callbacks to the paid example/recovery helpers; affected checks cover those changes. The final two-case repair only changes test recording and adds a footer-count assertion. The physical model and [limits](water-vapor.md) are implemented locally. This evidence does not establish sustained ordinary habitation, browser performance or overall game completion.

## Local condensed water phases — schema80 / observations14

**Verified, bounded scope:** 10 enthalpy/equilibrium cases, 11 transfer cases, nine integration cases and three power-migration cases cover finite melting energy, immobile ice, retained capacity, mixing and transient phase events, actual-floor contacts, deterministic saves and player/agent parity. Earlier heat compatibility checks and explicitly warmed wet-fault/irrigation fixtures also pass. The full JavaScript gate completed 2,198 cases: 2,195 passed initially, two failed and one historical schema-capture case was skipped. Both failures now have passing targeted repairs, giving 2,197 unique passing cases and one skip. All 141 source files pass syntax checks.

The two failures were missing final evidence after long test recordings reached their byte limits. Mining and delayed departure now collect complete recordings at existing stage boundaries. Each window retains its original byte/record bounds; paid supplies, physical carrying and staging, tick limits and exact save/reload assertions remain intact. The delayed-departure test explicitly checks recording completeness before reading events. Runtime source stayed unchanged during these repairs. Initial failures remain preserved; there was no second full-suite run.

The model preserves stored water mass/energy through schema79 migration. It validates old wet-cable power readings before refreshing phase-aware derived readings without spending charge. Cold water can acquire a different equilibrium temperature; room/gas temperatures and physical inventories remain intact. Steam, condensation and vacuum evaporation were outside that checkpoint; see the newer vapor checkpoint above. Ice expansion and packaged phase histories were outside that checkpoint. No ordinary colony endurance claim is added.

## Local water sensible heat — schema79 / observations13

**Verified, focused scope:** 4 parcel tests, 13 transfer cases and 11 water integration cases cover finite mixing, pumps, leaks, stairs, risers, package/biology/fire boundaries, actual-floor thermal exchange, enclosed partitions, authentic schema78 migration, current-state corruption rejection, deterministic saves, inspector readings and recording/player-agent parity. Nine existing gas integration cases also pass with the expanded thermal domain. The full JavaScript gate ran 2,165 cases across 213 files: initially 2,148 passed, 16 failed and one historical case was skipped. All 16 failures have passing targeted follow-ups, yielding coverage of 2,164 passing cases and one existing skip. Twelve failures came from synthetic dry tiles missing the new heat field or the long fuel test exhausting its bounded recording window; four CLI failures were sandbox `EPERM` errors. The dry fixtures now declare zero heat, the fuel test records its asserted production window, and unchanged CLI checks pass outside the process sandbox. No simulation rule was changed to obtain those passes. All 140 source files also pass syntax checks.

These checks use bounded fixtures. At this checkpoint, freezing/thawing, steam/condensation, latent energy, compression work, packaged thermal histories and ordinary settlement endurance remained unfinished. Later checkpoint scopes appear above. First failed fixture assertions and their repairs are retained; no supply or safety requirement was relaxed.

## Local gas-carried heat — schema78 / observations12

**Verified, bounded systems scope:** 38 new focused cases cover energy/capacity calculations, actual network transfers, temperature-aware airlock forecasts, topology, migration, exact saves, inspection and player/agent parity. The selected compatibility gate ran 240 cases: 190 passed initially and 50 failed. All 50 failures are covered by passing targeted repairs. Most affected fixtures assumed fixed structural-only room heat or untracked 20°C node gas; the updated checks preserve finite supplies, conservation, costs, safety bounds and tick caps. First failures remain recorded; there was no second full compatibility run.

Independent review found that pipes embedded in internal walls were incorrectly exchanging heat with the exterior. The repair uses actual adjacent compartments and exposed sides, and a regression verifies no artificial exterior heat sink. Additional checks preserve the strict 5–35°C safe range despite machine roundoff and calculate suit-release admission from the actual resulting species values. Initial recording-fixture budget failures and a life-support status-variable failure were repaired and retained in the evidence.

Genuine schemas 77, 74 and 59 fixtures preserve physical owners, gas quantities and structural temperatures. Explicit energy baselines account for gas that old formats did not track; exact current save continuation passes. Short native tick checks and supplied synthetic airlock cycles establish these mechanics, not ordinary colony endurance. Eight browser-export checks pass. A native browser rendered the actual inspector with empty, −100°C and 100°C synthetic pipe contents: the same two gas units displayed 47.3% and 101.8% nominal pressure respectively, without observed JavaScript errors or inspection mutations.

[Gas heat rules](gas-heat.md) describe the combined ledger and explicit 20°C packaged-gas/suit boundary. At this checkpoint, compression work, species-specific capacities, water/steam phases, packaged-cargo thermal histories and sustained ordinary habitation remained pending. Later checkpoint scopes appear above.

## Local surveyed-sector travel — schema77 / observations11

**Verified, bounded travel scope:** 38 new focused checks cover canonical sector identities, detached generation, site-local animal work and observations, atlas controls, migration, rejected admissions, finite first-landing kits, saved construction and persistent revisits. The affected compatibility gate ran 438 checks: 435 passed initially and three failed. All three failures are covered by passing targeted repairs: legacy validation now preserves the earlier genetic-shadow diagnosis, a direct animal-job fixture supplies the worker’s actual position, and the capacity fixture uses valid settlement floors. The first failures remain recorded; this is not a claim of a second clean full-suite run.

One additional native first-landing scenario reached tick116 with both travelers healthy, consumed the supplied kit and deployed an empty dock. Its exact saved state also matches after replacing unnecessary scans of empty-site pastures with lazy occupied-site queries. Separate focused travel checks cover physical loading, construction, return and revisit. A native browser check selected a surveyed sector, prepared it through the real control, and reopened that paid landing with its crew and dock; no browser errors were observed. These scenarios explicitly supply the prior satellite survey flag and do not establish ordinary fresh-colony satellite acquisition or endurance.

Older region catalogs and physical maps remain unchanged. New maps are generated only when an expedition is accepted, and retain their terrain, finite resources and wildlife. Storage rejection is atomic; the capacity check includes declared upper floors. All eight Pages checks pass and the public browser export includes the three new sector modules. [Travel rules and limits](sector-travel.md) cover the landing kit, storage headroom and animal limits. Direct remote-to-remote travel, inter-settlement animal transport and sustained new-settlement habitation remain pending.

## Local durable browser saves — schema76 unchanged

**Verified, bounded storage scope:** 14 core checks cover committed reload, legacy migration, corrupt and inaccessible primary storage, malformed non-text records, ordered overlapping writes, aborted transactions, retry and protected replacement/export behavior. One actual-app-handler check covers commit-aware notices, stale completions, paused imports and lifecycle coalescing. All58 affected legacy persistence and interface checks pass; eight Pages export checks pass. The first13-case core result is retained, with a later14-case run after fixing malformed primary handling. No full simulation-suite rerun was needed for this adapter-only change.

A native browser first migrated a2,303,338-byte legacy colony exactly and retained its original copy. The previous localStorage path rejected a9,049,840-byte synthetic colony with QuotaExceededError. The game's actual Import save control committed that colony to IndexedDB; reload retained all eight home floors, tick 0 and exact serialized bytes, while legacy bytes stayed unchanged. No browser errors were recorded. The file-picker control took an unusually long time to return; that is not a save-latency measurement. The fixture adds empty declared floors solely to exercise storage size and does not establish construction or ordinary endurance.

[Storage rules](browser-storage.md) describe protection, fallback, transaction ordering and shutdown limits. Browser quotas/availability remain platform-dependent; export remains the portable backup. New-sector travel is covered above; the wider simulation gaps below remain pending.

## Local procedural maps and satellite survey — schema76

**Verified:** 52 focused checks cover deterministic larger maps, finite native ecology and pools, local temperature effects, old-save preservation, paid satellite jobs/refunds, saved continuation, shared actions/recordings and the gated atlas. New worlds use48×48 home and32×32 remote maps; older worlds retain their physical layouts. Cold recovery now stores canonical zero for exact crew/animal save continuation, and generated edible patches can begin both mature and immature.

The full compatibility run produced **1,993 passes, 51 failures and one historical skip**. All51 failures are covered by passing focused repairs: old fixed-size synthetic layouts stay explicit, population/coordinate/resource checks use the actual new maps, camera tests focus their inspected tiles, and copied upper-floor fixtures no longer duplicate natural ground ponds or metadata. Ordinary gameplay tests keep the larger maps. Original hashes, costs, route requirements, simulation tick caps and default recording limits remain unchanged; long mining recordings start at the work stage they verify. The original failures remain accounted for rather than claiming an unchanged clean full run.

The supplied launch fixture completes actual crew delivery and16 engineering work at tick45 using one explicitly synthetic recovered cell. Browser checks confirmed the complete48×48 map, locked survey before launch, imported launched-state atlas, live landing counts and selectable unvisited previews, with no console errors. Eight browser-build checks pass; the141-file export includes all four new modules. These survey checks do not establish ordinary fresh-colony cell acquisition, liquid phase changes or colony endurance. The newer travel checkpoint above covers supplied visits to additional sectors. [Rules and limits](procedural-maps.md).

## Local room temperature and pressure — schema75

**Verified:** shared temperature-adjusted pressure and oxygen partial pressure, finite inverse fill targets, room exchange, breathing, suits, gas devices, fire, reactor cooling and wet-fault heat refresh. Thirty-nine new pressure checks passed. Genuine schema74 and older fixture migrations preserve physical quantities while updating derived pressure/air readings; both existing eight-tick historical hash sequences still match after projecting only those readings to their old form.

The full compatibility run produced **1,949 passes, 36 failures and one historical skip**. All36 failures are now covered by passing targeted reruns. Repairs include automatic supply batching, shared commissioning/controller prediction, stable-temperature boundary fixtures, heat-before-fill setup and explicit cache refresh after test heat edits. The affected production/care run passed206/207; its remaining bounded-recording failure passed when capture was scoped to the actual harvest stage. No simulation tick budget, breathing threshold or default recording limit was raised. Separate industry/batching checks pass21/21, airlock/commissioning checks65/65, and clinic/food checks32/32.

A near-floor synthetic freight scenario now starts at stable8 °C with the same intended pressure and composition; its original20 °C input became unsafe after cooling and is not claimed to succeed unchanged. The adjusted scenario completes at tick 97, the rich-gas scenario at87, and two supply-tank rounds at220. All finite cargo, gas and safety assertions remain. These are mechanics checks, not ordinary colony endurance.

The137-file local browser export includes both new shared modules and has no missing imports. Source syntax, changed documentation links and publication exclusions were checked. No new browser journey was run. Gas-carried heat, pipe temperature, water heat/phase changes and ordinary long-term operation remain pending. [Rules and limits](room-pressure.md).

## Local disposable fuses — schema74

**Verified:** 32 new focused checks cover shared controls and strict state, physical replacement/refunds, separate repairs and salvage, immediate opening, mixed breaker/fuse replans, reverse battery flow, reactor fuel, wet faults, upper risers and genuine prior-schema preservation. Ninety-two affected electrical checks also pass. Full compatibility gate: **1,946 passed, zero failed, one historical skip**.

A normally paid fuse/scrubber/galley branch costs13 alloy and3 components. Browser verification closes its4kW fuse against5kW at tick19; it blows at20, a crew replacement consumes one delivered alloy and completes open at29, then an8kW cartridge carries5kW at30. No console errors. Twenty changed JavaScript files pass syntax checks; the135-file web export contains required modules and no private operator records. The first controlled-test expectation failures remain accounted for; these checks do not establish ordinary colony or outpost endurance. [Fuse rules](fuses.md).

## Local routed power and delayed overloads — schema73

**Verified, bounded scope:** 11 [routing checks](../tests/power-routing.test.js), eight [controls/panel checks](../tests/breaker-overload-controls.test.js), 11 [integration checks](../tests/breaker-overloads.test.js), and 62 existing electrical/utility cases pass. Finite generation, charging/backfeed, loop ties, simultaneous/cascaded trips, upper risers, final-only fuel/fault effects, pure previews and strict migration are covered. The native paid branch trips at 5 kW on a 4 kW setting while original life support remains powered; reload during the delay and restart after load reduction pass. Browser configuration trips at tick 22, resets and runs at 5 kW with an 8 kW rating through tick 25, with zero errors. Public export includes the routing module. Final JavaScript compatibility gate: **1,914 pass, zero failures, one historical schema36 skip**.

The initial simultaneous-trip fixture used a stale post-charge forecast and omitted charging from its attempted-flow expectation. Its normal preview refresh and expected actual flow were corrected; game source was unchanged. This does not claim colony endurance, voltage/resistance simulation, disposable fuses or automatic load shedding. [Current rules](breaker-overloads.md).

## Local recruitment — schema72

**Verified, bounded scope:** 16 [state/persistence checks](../tests/population.test.js), eight [controls/panel checks](../tests/population-controls.test.js) and two [native integration checks](../tests/population-integration.test.js) pass. The genuine schema71 save changes only version; malformed recruitment and impossible maker histories reject. Native arrival uses finite food, paid industry, bunk ownership and social bonds. A separate controlled injury receives delivered medicine in a paid cot. Browser contact/accept preserves panel focus and expansion, shows current shortages and starts the arrival countdown; no console errors. Public export includes all three new modules. The full compatibility run and one targeted repair of an obsolete seven-person catalog expectation cover all 1,884 runnable cases; one historical schema36 case remains skipped. Game code was unchanged during that expectation repair.

**Pending broader scope:** long-term population sustainability, births, aging, departures, factions and institutions. These checks do not resolve the ordinary endurance gaps below.

## Unreleased shared-system corrections — schema 47

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Spatial addressing foundation | Verified — focused compatibility and addressing | Seven [spatial cases](../tests/spatial.test.js) plus existing hex geometry, movement and integration checks pass 25/25. Coverage includes reordered/negative deck IDs, nonoverlapping lookup, six horizontal neighbors, invalid positions, site-qualified keys, legacy deck-zero lookup and rejection of premature deck metadata. An eight-tick seeded synthetic continuation is byte-identical before/after; existing hex mathematics is unchanged. Local browser export includes both new modules. This does not establish multi-deck simulation or a playable upper level. |
| Reusable waste-containment helper | Verified — seven synthetic cases | The [offline callable](../tools/contain-habitat-waste.mjs) and [focused tests](../tests/contain-habitat-waste.test.js) cover native pickup, exact quantities, partial first stops, rejected/conflicting preflight, sanitation-only injury bounds, recording ownership and identical save continuation. The helper stops at sealed carry or hold ownership with measured exposure decline; it does not complete freight or establish medical recovery. No ordinary colony was advanced by this implementation pass. |
| Ordinary cargo and waste containment | Cargo acceptance failed; finite containment verified | From the preserved tick-1620 colony, one alloy crossed outward at tick 1678, loaded into the shuttle at 1686 and unloaded at 1693. The trial stopped at 1707 during inward refill: six home crew took 0.01 injury from 3.5 units of bulk waste stored in their compartment. Exposure rose from 61.727 to 80.182 at 0.212121 per tick. All 100 actions succeeded; 924 contiguous records reconstruct exactly and independent physical accounts pass. A separately bounded continuation used a normal freight pickup to contain all 3.5 waste in a carrier at tick 1711; at tick 1712 exposed waste is zero and exposure falls by 0.2. Six crew retain 0.05 injury; the uninjured alloy carrier and waste carrier still hold their parcels. This five-tick, two-command containment has exact save/recording and physical-accounting checks. Full freight completion, medical recovery, restored controls and night operation remain pending. |
| Ordinary hauling quantity records | Verified — focused mechanics | Five [transfer cases](../tests/inventory-transfers.test.js) cover actual pickup/delivery quantities, partial machine input, sanitary output, mixed parcel setdown, item identity, failed pickup, exact save continuation, observation reconstruction and recording parity. The initial gate passed 48 existing industry/telemetry/possessions cases and two new cases; affected reruns passed the three remaining cases after correcting synthetic layout, buffer and power-state assumptions. All 53 unique cases are covered. This is synthetic mechanics evidence; no ordinary colony continuation or endurance claim. |
| Paid night and daylight recovery | Verified — six focused mechanics cases and finite ordinary continuation | The [helper](../tools/paid-night-recovery.mjs) and [focused tests](../tests/paid-night-recovery.test.js) preserve paid delivery, cold-room admission, native rest, exact resumed input, first stops and CLI exports. Ten air were delivered at tick 1442; finite night standby retained power. The original off-duty fatigue stop at tick 1565 is preserved. After the phase-aware helper correction, one exact continuation reached tick 1620 with 55 ticks/nine commands, all 64 actions successful, seven healthy/home, no jobs/carry, bank 120, habitat 8.466°C and empty chamber 5.010°C. Farm batch and reservoir are unchanged; farm/scrubber/balanced routines restored. All 612 records are contiguous with no external changes, reconstructing the final observation exactly. Independent water/fertilizer/inert/energy errors are zero; oxygen-plus-CO2 error is below 1e-12. No new air is claimed by the daytime run. Sustained overnight operation and ordinary cargo return remain pending. |
| Finite one-batch air production | Mechanics verified; actual delivery stopped at cap | The [callable/CLI](../tools/paid-air-batch.mjs) has [six focused cases](../tests/paid-air-batch.test.js). Its synthetic native delivery succeeds with an owned vacuum chamber and battery below full. The exact exhausted-order guard repair passed its two affected checks; four preceding unaffected passes were retained. One actual run advanced tick1400→1430 with30 full ticks/10 other commands, all40 actions successful. One water produced ten air; six remain carried and four in processor output, with none delivered. The baseline farm completed one additional paid batch and retains a committed water batch. All seven crew remain healthy/home, no jobs; temporary work routines remain. Bank14, closed owned idle airlock, original equipment/modes retained. The308 contiguous records contain no external changes; independent gas-family, water and energy accounting closes within1e-7, and the endpoint reloads exactly. First cap preserved; delivery, restoration and full-night operation remain pending. |
| Repeated finite supply-tank cargo | Verified — bounded synthetic full-engine scenario | The [cargo integration check](../tests/airlock-freight-integration.test.js) retains the rich fixture’s original finite resources. Four air units are carried through the airlock and loaded into the exterior tank while bound. Two subsequent load/unload/return rounds move the same singleton alloy through four actual carrying crossings at ticks 116/156/177/217. Unload completion and subsequent stock delivery are verified separately. The run ends at tick 220 after 260 actions, including 40 non-step commands and 81 gas-active ticks: seven healthy crew home, restored settings, closed intact idle assembly, no jobs and battery 119. All 2,026 records are contiguous, with no external changes; canonical saves and species/material/energy checks pass. The targeted new case passes; the preceding rich/near-threshold cases retain their passing inputs. This includes the first night tick, not a full night, sustained production/resupply or an ordinary paid retrofit. |
| Owned supply-tank replenishment | Verified — finite synthetic loading and admission | A gas supply tank may fill the named reservoir role. Shared pure quantities cap each load by finite input, tank capacity and recovery headroom after reserving chamber payload, including smoke and excluding the isolated vent. Only valid powered idle assemblies or no-party queued supply-empty pauses load; active/manual/disabled/invalid ownership remains blocked. [Core checks](../tests/airlock-core.test.js) verify native finite delivery and 20 air loaded in ten transfers of at most two units. Next-tick admission occurs at tick 58 with seven healthy crew, canonical saves, complete recording and gas-family/energy assertions. [Gas-network checks](../tests/gas-networks.test.js) retain ordinary unbound loading and reject raw orphan ownership. Fifty-six focused cases pass, using the 54 unchanged passes plus the two corrected test cases; a distinct airlock/hex/commissioning/cargo/gas-conservation gate passes 43 cases. Existing passive reservoirs remain compatible. This does not prove completed passage with the new tank, repeated supplied cycles, ordinary colony readiness or overnight endurance. |
| Release pressure drift and finite cargo mechanics | Verified — synthetic boundaries | The controller seals and re-enters the existing refill/recover phase only when the entire party is inside, both thresholds are clear and pressure mismatch is the exit blocker. Reconciliation only seals and changes phase; gas transfer waits for the normal power/gas pass. [Core checks](../tests/airlock-core.test.js) cover full-tick physiology drift, retained party/cycle/parcel and refusals for occupied, exited or split parties. A distinct core/integration/hex/commissioning gate passes 64 cases. Two [cargo scenarios](../tests/airlock-freight-integration.test.js) complete in 87 and 113 full ticks, with actual carried alloy in both directions, seven healthy crew home, restored settings, exact save roundtrips, complete recordings and conserved gas/energy. The tighter case uses one finite 20-point suit release and one native four-air delivery. Ordinary colony cargo return and sustained operation remain pending. |
| Recovered extractor gas during refill | Verified — focused mechanics and integration | The refill graph and opened physical ports now agree: recovered gas can leave the disabled extractor’s store instead of remaining stranded behind its valve. The [finite-pocket case](../tests/airlock-core.test.js) proves real extractor-origin transfers, no extraction during refill and idle/paused isolation. Existing topology and safety refusals remain. Core 27/27 and the separate integration/hex/commissioning gate 33/33 pass; the existing colony save reloads exactly without advancing. This establishes the recovery fix, while ordinary cargo return and overnight readiness remain unproved. |
| Paid airlock commissioning helper | Verified — focused mechanics and one ordinary checkpoint | The [public callable/CLI](../tools/paid-airlock-commissioning.mjs) and pure readiness status pass [ten focused synthetic checks](../tests/paid-airlock-commissioning.test.js). Root review removed an overly broad global allocator/creature-roster freeze; a real native-birth regression first reproduced that failure and then passed, while explicit unexpected-job/carry checks remain. The preserved tick-1372 colony commissioned at tick 1400 using 28 full ticks and 25 other commands, all 53 agent actions successful. It recovered finite chamber gas, bound the actual owned-node controller, and restored five Production labors, all seven balanced routines, farm and scrubber. All seven crew were healthy and home; intact doors were closed, the empty chamber was at vacuum, source habitat and predicted refill gas were safe, ten air were reachable, the original bank held exactly 120 and no jobs remained. All 430 recording entries are contiguous; typed extraction, transfer and configuration events name the physical owners. Independent inert, oxygen-plus-carbon-dioxide and per-site energy errors were zero, with no air-production or gas-loading ingress. The original input and 107 source inputs (105 browser inputs plus both Node helpers) were unchanged, and the exported save reloaded exactly. The 47-tick cap was not extended. Traveler passage, the named parcel round trip and endurance remain pending. |
| Paid air recovery helper | Verified — focused mechanics and one ordinary continuation | The [public callable/CLI](../tools/paid-air-recovery.mjs) passes [14 focused synthetic checks](../tests/paid-air-recovery.test.js), including shared-action replay, finite production/delivery, first-stop behavior, exact battery charge and living-creature boundary clearance. A separate single run from the preserved tick-1292 colony reached recovery at tick 1372: two water consumed, 20 air produced, 80 full ticks and 16 other commands, all 96 agent actions successful. All seven crew were healthy and home; source habitat/chamber air was breathable and thermally safe, the chamber/boundary doors were clear, ten air units were reachable, battery charge was exactly 120 and the processor was paused with no committed batch or operating job. Original crew routines and labors were restored. All 894 recording entries are contiguous; independent inert, oxygen-plus-carbon-dioxide, water and per-site energy errors are below 1e-8. Original input and 105 runtime inputs were unchanged; the exported endpoint reloads exactly. An independent review initially assumed pre-command action-trace ticks; source inspection confirmed post-command ticks, and the review was corrected without replaying the simulation. Commissioning, parcel passage and endurance remain pending. |
| Finite airlock refill prediction | Verified — focused mechanics and integration | A lower-edge prediction falsely rejected lean finite gas that the commanded vent could safely use. Prediction now shares the actual rounded habitat target and uses only available gas; minimum-supply/headroom and live pressure, oxygen, smoke, CO2, temperature and ownership gates remain. Synthetic finite reserves of 20 and 19.7 complete real safe inward cycles at oxygen fraction 0.161; 19.6 rejects. Status remains read-only. A new fixture-timing assertion was corrected before the final 49/49 core, integration and hex checks passed. The actual tick-1292 save reloads exactly at zero ticks; its depleted air and ordinary commissioning remain unresolved. |
| Reproducible paid construction example | Verified — one recorded run | The public Node example uses the shared dispatcher from untouched seed 74219 and reached first assembly at tick 407: 22 paid placements, 439 shared attempts/32 gameplay commands, four mines, 18 refinery batches and four component batches. All seven crew stayed health 100/injury 0; two alloy/two ore remained. One physical integration case and one CLI argument case passed 2/2. Coverage checks real reservations and delivery, typed recipes/work, prospective layout, unchanged solar arrays, canonical save import, complete recording and zero rejected/unwrapped actions. The final habitat was breathable and thermally safe; 69 night ticks had brownouts. A later identifier-only correction names the warning counter `airWarningTicks`, because the source warning also includes suit assistance; its exact diff and syntax were checked without repeating physical simulation. This proves construction, not commissioning or endurance. |
| Ordinary paid airlock construction | Verified — finite assembly | A separate fresh hex colony, seed 74219, finished mining/manufacturing at tick 322 and all 22 planned placements at tick 418. Construction cost 58 alloy and 7 components; fabricating the missing components brought gross alloy use to 70. Four ore mines, 18 refinery batches, four component batches and construction required 687 work. The two doors, chamber, controller, extractor, pump, reservoir, vent, utility floors, pipe and cables were physically paid and installed. All three starter solar arrays remained; no demolition or granted supplies. This establishes assembly, not commissioning. |
| Paid airlock commissioning attempt | Failed — bounded return stage | The same colony stopped at tick 518 after 112 successful shared actions, including 518 ordinary simulation ticks. All seven crew were health 100 with no injuries; one remained outside, habitat air was unbreathable, and packaged air was 3.816491, below the required five-unit reserve. Charging, binding, parcel travel and commissioning were not reached. The complete recording contains 2,786 contiguous records without unwrapped changes or truncation. Independent inert, oxygen-plus-CO2 and energy accounting closed within 1e-8; gas recovery/refill was not exercised. |
| Ordinary emergency oxygen release | Verified transfer; recovery failed | From that exact tick-518 state, a shared 30-point suit release moved 3 oxygen into the occupied sealed habitat, with the matching suit debit, ingress counter and typed actor/room event. The action left time, positions, jobs and cargo unchanged. Habitat air was briefly breathable; normal suit refill reclaimed 0.927357 oxygen, and compartment flow used the remaining margin. Air became unsafe again at tick 526. The continuation stopped at tick 548 after 30 ticks/31 actions: six crew inside, one on the inner door, all uninjured. Its complete 286-record trace and independent gas/energy checks passed; crew return and commissioning were unproved at that checkpoint. |
| Paid replacement air and crew return | Verified — finite recovery | The separate tick-548 colony paid for an atmosphere processor and completed its fixed sixteen-batch water-to-air order at tick 1076. All seven crew were health 100/injury 0, home in breathable, thermally safe air; the chamber was also safe, the original battery held 120, and ten packaged air units were reachable. No gas recovery, binding or commissioning had occurred. This recovery leaves the separate original tick-2167 colony unresolved. |
| Debris during the commissioning wait | Failed — physical seal damage | From the exact tick-1076 state, 124 successful one-tick commands reached tick 1200. A typed debris strike dealt 35 damage to chamber wall 11,14, reducing it to 65 and triggering the first seal failure. All seven crew stayed healthy and home; habitat air was safe but chamber air was unsafe. The bank held nine; four air units were in reachable storage and ten remained in processor output. The complete trace has 1,526 contiguous records. Independent gas-family and energy accounting closed within 1e-8; 97 runtime source files were unchanged. The raw stop is preserved, including a subsequent diagnostic-formatting error. Paid repair, commissioning and parcel travel remain unverified. |
| Paid debris repair and return attempt | Verified payment; recovery failed | From the exact tick-1200 state, one ore produced two alloy and one alloy paid for the wall 11,14 repair. Typed job completion names crew-5 at tick 1245. The 92-tick cap stopped the run at tick 1292 after 102 successful actions: seven healthy crew, six home and the engineer still in the chamber, both rooms unsafe, no packaged air, one alloy and no ore. The battery held 120; no gas recovery or binding began. All 892 records are contiguous; independent gas-family and energy totals close within 1e-8. No harness failures occurred. The repair does not establish crew return or commissioning. |
| Manual suit oxygen transfer | Verified — focused | 22 core cases pass after a meaningful missing-action failure. Coverage includes ordered atomic gates, exact prospective capacity arithmetic, reserves, local/remote room identity, unchanged jobs/cargo, species and whole-gas ownership, ingress-only bookkeeping, high-oxygen consequences, typed event reconstruction and player/agent/save/RNG parity. Seven UI cases cover the collapsed control, warnings, validated amounts and per-crew draft/details/focus state. |
| Suit-release integration | Verified — combined evidence | One full Node run checked 121 test files: 120 passed and one flora-panel test failed on an exact old selector spelling. Root removed only that unrelated implementation-text assertion; the 12 flora cases then passed with all functional cultivation checks retained. All 325 pre-gate inputs matched after the full run; the other 324 stayed unchanged through the focused test-only repair. Runtime source unchanged; no full-suite repeat or unaffected Python rerun. |
| Suit-release browser control | Verified — bounded synthetic UI | A fresh seed 74219 fixture began at 90% room pressure and tick 0. Shared player release of 3 points changed Mara's displayed suit reserve 100→97% and showed success, with the clock still paused at 0. Amount 3, open details and input focus survived refresh. Reserve-loss and oxygen-rich-air warnings were visible; console warning/error query was empty. This is a functional control check, not ordinary colony recovery. Browser recording showed 3 stopped records and export success; download capture timed out, so no captured-browser-trace claim is made. |
| Actual colony after suit-release feature | Verified — zero-step | One exact roundtrip/observation of accepted tick 2167 left save/RNG unchanged with 0 commands/steps. Five crew inside the sealed room had release status available. Their 16.34065 oxygen reserve is less than the 20.14022 room deficit. No release was performed; no recovery or endurance claim. |
| Production crew readiness | Verified — focused integration | Forty-one new checks pass, covering meaningful failure before repair, existing qualification membership, shared personal blockers and boundaries, machine/material/busy precedence, valid current-operation binding, replacements, detached observations and save/RNG/recording parity. Nine existing food-variety and15 existing telemetry cases also passed; all322 pre-check inputs were unchanged through those checks. The pure diagnostic change does not alter assignment or production. No full-suite or Python rerun. |
| Actual colony production readings | Verified — zero-step | One exact reload and observation of tick2167 found seven qualified Production crew and only crew-4 personally available. Paused workstation status kept its precedence. Readings were detached; save and RNG were unchanged, with zero actions or simulation ticks. |
| Existing recovery alternatives at2167 | Assessed — source and state | The enabled powered scrubber has no CO2 or stored-air feed; there are no alternate gas stores or rooms. Existing doors cannot restore missing oxygen. At unchanged gas, shrinking the35-cell room to at most22 cells would require13 walls,26 alloy and65 work; only6 alloy is available and the sole free operator has less than 8.511 work under the earlier optimistic bound. No paid recovery was established by these checked routes. Wider reclamation and other alternatives remain unproven; no physical trial occurred. |
| Finite local suit resupply | Verified — focused | Sixteen supply cases pass: ordinary travel and arrival, reachable safe-room priority, unreachable-room fallback, local ownership and operational-dock bounds, finite partial refills, gas conservation, paid 90% completion, resumed work, typed events and recording/save/RNG parity. Existing preflight checks passed before the ownership-only repair; boarding costs and the shared conversion were unchanged by that repair. These synthetic cases do not prove recovery of an ordinary colony. |
| Suit-resupply integration | Verified — combined evidence | One full Node run checked118 test files:117 passed and one crew fixture failed because it still allowed stored air while expecting no reachable supply. Only that fixture was corrected to explicitly remove local packaged air; all14 crew cases then passed. All321 pre-gate inputs matched before the correction, and the other320 stayed unchanged through its focused check. Runtime source was unchanged. The full suite was not repeated; unaffected Python tooling was not rerun. |
| Actual colony boundary after suit resupply | Verified — zero-step | The accepted tick-2167 colony reopened exactly three times, with no actions or simulation steps and unchanged save/RNG. It still has zero packaged air, so the new finite fallback does not by itself rescue this save. |
| Trap operation and bait ownership | Verified — focused | Six cases pass: destroyed traps neither capture nor spend; positive-health traps retain cadence; missing/insufficient bait prevents capture; multiple traps spend one quarter-food per distinct pest; shared public commands physically deliver and consume one alloy to repair a broken trap before capture resumes. Each capture reports its actual food cost with the existing pest and trap IDs. The broken-trap case failed before the correction. These fixtures do not establish ordinary colony pest removal or food supply. |
| Shared crew work readiness | Verified — focused and integration | Runtime assignment and crew `derived.work` use one pure readiness function. All thirteen existing gates, comparison boundaries and temperament-specific suit-air thresholds are preserved; simultaneous blockers have deterministic codes. Two focused test files pass, covering job assignment, detached readings, recording/reconstruction and save/RNG noninterference. Actual tick-2167 observations identify only one available worker and report the other six crew’s fatigue/recovery/air constraints. These are current personal eligibility readings; jobs still require their own labor, route and supply conditions. |
| Current local simulation gate | Verified — local | One full Node run passed all 117 test files, zero failures, in 80.407 seconds. The runner reports file totals, so no case count is inferred. All 319 captured project inputs were frozen before the run and unchanged through its end. The actual tick-2167 save reopened exactly three times with zero actions or simulation steps; derived work readings agree with assignment eligibility, remain detached, and leave save/RNG state unchanged. Unaffected Python tooling was not rerun. |
| Opened-food freshness | Verified — focused | 39 food/meal checks pass. Ordinary simulation steps reproduce and fix stale cached age destroying fresh remaining food. Regressions cover stale valid saves, air interruption into medical portions, legacy portions, actual expiry, waste and recorded meal identity. Existing whole-opened-ration expiry behavior is retained. |
| Imported production stock | Verified — focused | 18 production checks pass. A supplied outpost fixture uses actual freight unloading, then confirms delivered imports meet the stock target with no operation or new input demand; production resumes after use. Crop and prepared-recipe filters are covered. Both new regressions failed before the fix. This does not establish paid outpost construction or endurance. |
| Existing colony checkpoint | Verified — exact reload | Actual tick-951 endpoint reopens deep-exactly twice under the modified runtime, with zero simulation steps and no resource changes. |
| Paid orbital component recovery | Verified — finite material stage | One public-control run from tick 951 to 1127: 176 ticks, ten commands, four water-to-air batches, actual shuttle costs, named wreck extraction and three components delivered into surface storage. All original seven crew/five animals retained full health and no injury. Independent review checked 1,770 recording records, all 17,675 state changes, resource/gas balances and six exact reloads. Home air was unsafe at that stop; the subsequent water-chain result is below. |
| Paid ice → water → air | Production verified; full recovery failed | Actual tick-1127 continuation reached its 800-tick limit at 1927 after thirteen commands. Paid ice-processor construction, 24 ice extraction, twelve water batches and twenty air batches produced 24 water and 200 air, leaving 10.5 water. Machines are paused with empty batches. Home was breathable for 101 measured ticks, but full suits and final breathability were never achieved. Debris damaged wall 14,8 at 1200; thirteen pest-feeding events consumed all food and six clutches hatched. Independent review verified 8,927 records, 87,094 changes, six exact reloads, resource/gas balances and the original health/injury guards with no further steps. Repair, food protection and further recovery remain pending. No automatic retry. |
| Paid habitat wall repair | Verified — finite prerequisite | One public repair command restored wall 14,8 from 65% to full condition at tick 1942 after fifteen ticks and one alloy. The first completed repair was the stop; all original crew and animals stayed healthy. Independent review verified all 162 recording records and 1,439 changes, physical/gas balances, source identity, two exact save reloads and final observation reconstruction with zero extra steps. Nine alloy remains; food protection and full habitat/suit air recovery are pending. |
| Paid pest control and harvested food | Infestation cleared; food-reserve criterion failed | One public-control run from tick 1942 to 2122 reached its 180-tick ceiling after three commands. A trap consumed three alloy and completed at 1951; sunberry and fungal-cap harvests produced two food each and were physically delivered at 1983 and 2045. Eight distinct pests, including one born during the run, were captured by 2080. Captures consumed two food and pest feeding consumed two, leaving zero food: positive-food success never qualified. All seven crew and five founding livestock remained fully healthy. Independent review checked the 2,026 recording records, 183 ownership-ledger states, eight exact reloads, source identity, reconstruction and food/gas balances with zero further steps. Final home air was unsafe; suits were 30.05–43.97%. This verifies finite pest removal and its physical costs; ordinary food replenishment and full air/suit recovery remain unfinished. |
| Ordinary livestock collection and depot delivery | Verified — finite food stage | One public-control run from tick 2122 stopped at its first success at 2167: 45 ticks and two policy commands. Crew completed ten work at the existing husbandry post, spending twenty animal nutrition to produce two raw-curd portions and one quarter waste at 2147. Collection was paused again that same tick, before another simulation step. The curd moved from the ground to a real hauler at 2158 and into a depot at 2167, with none left in other owners. Independent zero-step review verified 497 continuous recording records, 47 ownership states, nutrition/grazing, food/gas balances, seven exact reloads, source identity and observation reconstruction. All seven crew and five founding livestock retained full health and no injury. Home oxygen pressure remained 10.246% of nominal, below the 16% limit; suits were 26.675–40.592%. Only one crew member was available for work, with energy 25.365%. This establishes finite collection and hauling; ongoing food supply, meal eating and full air/suit recovery remain unfinished. |
| Direct air-production feasibility at 2167 | Source-derived obstacle; no gameplay trial | The paused processor has zero remaining ordered batches, empty inputs and zero progress. A fresh batch needs one delivered water and 25 Production work, followed by physical air delivery. Only one crew member is currently eligible: energy 25.365, Production level zero and zero experience. Even a generous twelve-tick bound charging only idle energy and using maximum morale allows at most 8.511 work; this cannot reach the 20-experience promotion or complete the batch. Continuous assignment permits still less work. The only surface room is unsafe, preventing normal rest and suit refill. This bounds resuming/direct production with the current workforce; it does not prove every ordinary alternative impossible. No actions, simulation steps, forward trials or new stop conditions were used. |
| Static export and local preview boundary | Verified — focused | Eight exporter and seven local-server checks passed after neutral synthetic test filenames replaced environment-specific examples. The gas migration test file passed with fixture save bytes unchanged. One actual export contained 102 allowed files; output and prospective public content were checked against the delivery boundary. This is focused tooling validation; the full game suite was not rerun. |
| Combined local gate | Verified — historical local | One full Node run passed all **115 test files** with zero failed files in 100.563 seconds; this runner reports file totals, so an individual-case count is not inferred. **15 public Python tests passed**: eight exporter checks initially, then the seven localhost-server checks after the sandbox restriction was lifted for that retry. All 229 source/test/tool inputs stayed unchanged. The environment restriction on the first server check was preserved in the reported result. |
| Broader acceptance | Pending | Complete ordinary livestock-to-new-meal eating, renewable supply, paid airlock/parcel movement and outpost endurance remain unfinished. These fixes have not been published. |

## Latest local reserve evidence — unchanged v0.1.4 runtime

This is new local gameplay evidence using the published runtime, not a source or version change. The earlier tick-144 and tick-384 stops and tick-460 recovery remain recorded below.

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Finite indoor room/suit reserve | Verified — bounded continuation | One reviewed stage ran 460→951: **491 ticks/four public commands**. Twenty-four paid batches, including the prior committed batch, produced **240 air from 24 water**. All 491 end-of-tick checks were breathable, including both nights. |
| Final condition | Verified — measured endpoint | Pressure 100% of nominal; oxygen 63.010370/350 = 18.00296% of nominal. All seven suits 100%; all seven crew/five animals at 100 health and zero injury. |
| Conservation, persistence and review | Verified — scoped | Three exact reloads, complete 2,174-record trace, 97 source and metadata inputs unchanged. Resource error zero; maximum gas error 1.2×10⁻¹². Root review independently verified hashes, budgets, endpoint conditions and conservation. |
| Remaining physical supplies | Verified — finite | 10.5 water, 23 food, 14 alloy, no components and **zero packaged air**. Processor paused/empty. Target bristleback `grazer-0` product harvest disabled; care unchanged. The prior paid batch is included in the accounting, not an additional grant. |
| Next acceptance | Pending | Establish the next water/air supply stage from the actual tick-951 endpoint. Sustained exterior work, paid airlock commissioning/parcel travel, indefinite endurance and the complete ordinary livestock-to-meal chain remain unverified. The 24-water result applies to these measured conditions, not a universal recovery recipe. |

## v0.1.4 air diagnostics and bounded recovery — schema 46

Version 0.1.4 follows v0.1.3 without altering schema 46 or gas rules. It clarifies breathing limits and preserves the selected speed when importing saves. The bounded recovery below does not complete ordinary livestock/kitchen or exterior-work acceptance.

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Shared breathing status | Verified — focused | 25 core checks cover every first-failure reason, existing thresholds and rounding allowance, read-only purity and the actual tick-144 low-oxygen room. Seven initial panel/telemetry checks pass; corrected CO₂ guidance was checked separately. Gas quantities, thresholds, RNG and save schema are unchanged. |
| Integrated local gate | Verified | One full Node run: **1,282 passed, zero failed, one intentional historical skip**, with 242 held inputs stable. No Python/tooling change or repeat. |
| Final warning presentation | Verified — affected checks | A later presentation-only change made the breathing-limit explanation span the inspector width with left-aligned text. Seven affected panel checks passed; no full-suite repeat. |
| Paused import and browser | Verified — bounded local UI | Import restores the actual speed before opening the importer, including pause, on completion/failure/cancel. The browser imported the original tick-144 checkpoint while paused; the clock stayed 02:24. Inspector readings showed 20.7% oxygen concentration, 15.85% oxygen at current pressure and the shared low-oxygen reason. The final full-width warning and screenshot were reviewed. This is inspection of a separate browser copy, not recovery gameplay. |
| Original livestock stop | Preserved — measured limit | Tick 144 remains the original unsafe-home stop, with all crew/animals healthy and no slaughter/body/meat/new meal. Read-only diagnosis found 99.45% of room withdrawals came from venting; a powered scrubber had empty input while 24 air remained stored/carried. No gas or scheduler defect was found. Earlier evidence is retained below. |
| First separate recovery | Measured budget stop | One new recovery ran 144→384: 240 ticks/six commands. Paid processor completed at 163 (eight alloy/two components); ten air from one water/25 work completed at 184. No breathable tick. Everyone stayed at 100 health/zero injury with no unmet oxygen; four exact reloads, complete recording and valid ledgers. Endpoint oxygen 50.715774 against 56 required; no air reserve remained. |
| Reviewed recovery continuation | Verified — bounded success | One stage reused paid infrastructure from 384→460: 76 ticks/three commands. Four batches produced 40 air from four water at 399/414/433/452; home breathable 449–460. All seven crew/five animals at 100 health/zero injury, no unmet oxygen, three exact reloads, complete recording, 97 source files stable. Maximum ledger difference 2.28×10⁻¹³. The outcome and endpoint were independently reviewed. |
| Earlier tick-460 endpoint and limits | Historical — bounded recovery only | Processor paused with fifth batch's one water and 6.333818 work preserved; physical totals include 34.5 water/ten air. Sealed room oxygen exactly 56, its minimum; pressure 78.06%; suits 76.79–78.49%. This establishes bounded recovery only. Durable room/suit reserves, sustained exterior work, paid airlock commissioning/parcel roundtrip and full ordinary livestock/kitchen acceptance remain unverified. |
| Hosted release | Release record | See [v0.1.4](https://github.com/Jaredcastorena/spacefortress/releases/tag/v0.1.4) for the final source commit, required CI/Pages results and live checks recorded after verification. The local results above do not assert deployment success. Published v0.1.3 evidence below retains its own scope. |

## Published v0.1.3 — schema 46

This release includes seventeen accumulated development commits since v0.1.2 plus physical bodies, butchery and two meat meals. Local results below are accepted within their scope. Historical results later in this document retain their original bounds. Hosted commit, CI, Pages and live checks belong to the [v0.1.3 release record](https://github.com/Jaredcastorena/spacefortress/releases/tag/v0.1.3).

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Food, bodies and shared integration | Verified — focused checks | Food 8, body/domain 49, interface 9 and integration 77 distinct passing cases. Domain evidence includes the exact failed 20-work experience-boundary case after a small rounding repair; genuine below-threshold progress remains covered. Three interface label fixtures were corrected without changing their runtime. Integration's newborn reload failure was repaired by initializing its death record; the exact case passed. These are focused checks, not ordinary-play acceptance. |
| Local combined regression gate | Verified — combined evidence | **1,264 distinct passes and one intentional historical capture-only skip.** The first full run passed 1,263 and failed one stale recipe-option fixture. Its exact corrected check passed, with no full-suite repeat. Runtime/package/assets were unchanged by that fixture correction; 240 held inputs were stable during the gate. |
| Actual previous-save migration | Verified — scoped preservation | Actual schema-45 checkpoints around the inherited birth at ticks 300/301 preserve their complete prior-state projections through migration; six current checkpoints reload exactly. A separately supplied historical-death case receives no body or food. 228 dependencies stable for that proof. This does not create an ordinary dead-body gameplay trial. |
| Ordinary livestock/kitchen journey | Measured stop — complete chain pending | One attempt continued the ordinary tick-66 galley endpoint to tick 144: 78 additional ticks/three commands. Two paid posts completed at tick 85; two care deliveries raised target trust to 80. The first failure stop was unbreathable home air (pressure 76.4248). All seven crew/five animals retained 100 health and zero injury. No slaughter, body, meat or new meal occurred. Recorder complete, source stable, three exact reloads; no retry. Endpoint/accounting independently reviewed, with expected totals including 22 alloy/24 food/24 air. |
| Current player controls and local browser | Verified — bounded UI | Fresh colony Save/reopen; actual migrated schema-46 file import; ten recipe options; applying Bristlecap braise and retaining selection through Save/reopen. Imported browser copy advanced from tick 66 to 92; this is interface evidence, not trial timing. The 390×844 DOM and screenshot fit and were readable; captured warning/error queries were empty. No corpse handling/rendering or cooked-meat browser claim. |
| Save boundary | Verified — scoped migration | Explicit hex migrations 40→41→42→43→44→45→46; old deaths become exhausted legacy records without food or bodies. Current ownership rejects malformed state. Square schemas 1–39 remain incompatible, with original bytes protected for export. Earlier schema migration evidence retains its own scope. |
| Hosted release | Release record | See [v0.1.3](https://github.com/Jaredcastorena/spacefortress/releases/tag/v0.1.3) for the exact source commit, required CI/Pages results and hosted checks recorded after verification. Local evidence here does not assert those outcomes. |

Next acceptance prioritizes habitat air and exterior-work reserves, then the complete ordinary livestock/kitchen journey. Broader ecosystems, long-term balance, paid airlock commissioning, outpost endurance and connected decks remain unfinished.

## Previous inherited livestock traits — schema 45

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Trait effects and inheritance | Verified — focused checks | 49 distinct domain passes: 48 first passes and one recorder fixture repair passing its exact affected check. The test's 1 MB cap was below the actual 1,207,377-byte header; it correctly disabled recording before any tick/action. Only the test cap/assertion changed. Includes deterministic founders/allele selection without global RNG, pace/thermal tradeoffs, shared recovery tolerance, detached conception/birth copies, strict malformed state and ancestry. |
| Integration and physical preservation | Verified — focused checks | 85 distinct passes: 83 first passes and two corrected fixture expectations passing their affected checks, with no runtime repair. An actual schema-44 cultivated endpoint migrates to 45 without stepping; removing new neutral genome metadata gives the complete original physical state, with exact current reload. A separately supplied old family fixture preserves injury, offspring and carried-brood progress/supplies. Definitions, events, observations, actual delivered feed/products/XP and recording parity are covered. |
| Full Node gate | Verified | **1,210 passed, zero failed, one intentional historical capture-only skip**, 104.013 seconds. All 229 source/test/fixture/package dependencies unchanged; root's 209-JS/package lock verified before/after. First and only full run. Earlier 26 Python checks apply to unchanged tooling. |
| Trait/health panels and browser | Verified — scoped UI | 12 focused checks passed first run with no repairs; 96 inputs unchanged. Actual desktop/390-pixel browser review covers folded founder/brood/offspring traits, parental IDs, pace rates, matching health temperature limits and disabling new breeding while retaining a carried brood. Imported copies advanced before pause to ticks 154 and 305; no exact trial-timing claim. Narrow body and viewport both 390 pixels; inspector and close control fit. Preview/tab stopped and viewport reset. |
| Independent preparation and old state review | Verified — no gameplay | Root verified 311 artifact/source hashes, 209 live locked inputs, exact declared fixture changes, current reloads and actual old endpoint physical preservation. Fresh founder initialization adds only genes/version compared with the actual old schema-44 initial colony; physical state and RNG are identical. |
| Connected breeding and independent review | Verified — supplied parents/pasture | One actual attempt stopped at first healthy bristleback hatchling: 301 ticks/three shared commands. Ordered conception parent snapshots and child thermal [-1,0]/pace [-1,-1] matched the actual birth; parent production progress used their phenotype. Six checkpoints reopen byte/deep-exactly. All initial crew/animals stayed healthy across 305 recorded snapshots, physical inventory unchanged, recorder active with 1,253 records. Independent review verified 323 artifact/source hashes, 94 frozen runtime copies and 209 live locked inputs. Two reviewer-only API/count errors were preserved and corrected without any gameplay rerun or runtime changes. Adults/enclosure supplied: no ordinary construction/taming acceptance. |
| Broader fauna | Pending | Diseases, mutation, old age, wider ancestry restrictions, detailed anatomy, fibre, fuller food webs and broader biomes remain future work. |

## Recent cultivated ground beds — schema 44

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Planting, finite water and physical balances | Verified — focused checks | Domain 36/36 on the first run: matching raw propagules, biomass/moisture ledgers, species conditions, finite absorption, surplus/removal water and native ecology. Twelve panel checks pass. |
| Real jobs, generations and migration | Verified — focused checks | 113 distinct integration checks: 110 first-run passes and three corrected fixture assertions passing their affected checks. An additional strict legacy-job admission guard passes five affected checks. Production routes, carrying/staging/work, refunds, spoilage replacement, generation pins, physical observations and explicit migrations 40→41→42→43→44 are covered. |
| Regression gate | Verified — combined evidence | **1,177 distinct passes and one intentional skip.** The one full run had 1,175 passes, two stale schema-43 assertions and one intentional skip, with 228 inputs unchanged. Root reviewed the exact two expectations; only those assertions changed and both affected tests passed, with no runtime changes or full rerun. Earlier 26 Python checks apply to unchanged tooling. |
| Ordinary propagation through first harvest | Verified — one bounded fresh-colony cycle | Untouched seed 74219, no resource/state grants, six shared non-step commands and 853 ticks. A native harvest supplied the propagule; one raw fungal-cap portion and two real 0.5-water deliveries produced the first cultivated harvest of two portions. Bed biomass 20→100→20; water 40→39; original 24 rations intact, total food 24→27. All seven crew/five animals remained healthy, workers earned 42 Production experience and 24 observed checkpoints reopened byte-exactly. First qualifying harvest stopped the attempt. |
| Independent review and actual old-save migration | Verified — scoped review | Root checked 60 immutable artifact hashes, all 94 live/frozen runtime copies, current-code exact reloads of all 24 checkpoints, actual resources/raw food, health, work/XP and action/event records. An actual schema-43 veterinary save migrates to 44 without stepping or changing physical state and reloads exactly; existing injury remains injury. |
| Crop interface | Verified — separate browser copies | Actual planting/reservation/cancellation, disabled missing propagule explanation and 390-pixel layout passed. Imported growing and mature saves show moisture/growth, disabled immature gathering, real watering order/cancellation and enabled mature gathering. Browser copies advanced before pause (68 and 870); these are not exact trial endpoints. No console warnings/errors observed. Owned preview closed and viewport reset. |
| Broader farming and ecology | Pending | One fungal-cap cycle establishes starter-supply play only. Sunberry cultivation has focused coverage. Repeated seasons, finite food/water endurance and the complete ordinary livestock/cooking construction chain remain unverified. Wild-soil moisture, spreading, orchards, disease, anatomy, fibre and fuller ecosystems remain future work. |

The first trial helper failed before creating a colony, with zero ticks/actions, because it decoded metadata instead of the verified colony input. That outcome was preserved; the reviewed input-decoding repair left preparation, budgets and predicates unchanged. One actual gameplay attempt then completed. Public tests provide reproducible scoped coverage.

## Recent livestock health and veterinary care — schema 43

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Animal physiology and recovery | Verified — focused checks | 65 passes on the first run (12 new, 53 existing): fire/thermal injury, starvation as separate weakness, species tolerance, bounded treatment credit, gradual recovery, condition gates, preserved products/broods and transport. Frozen domain manifest. |
| Physical jobs and migration | Verified — focused checks | 47 distinct checks passed across two runs; the sole initial failure was a test assertion using a private action-binding field. Final affected run 13/13. Includes actual medicine delivery/work, one-worker feeding→treatment, blocked-condition XP, refunds, interrupted saves, fire-suppression coexistence and malformed state. Historical tick 3173 migrates from schema 40 to 43 without stepping and preserves physical state, seven crew and three animals; only neutral health metadata is added. |
| Full Node gate | Verified | **1,150 passed, zero failed, one intentional skip**, 93.31 seconds, 226 inputs unchanged during the run. Afterward, one display-only label map was corrected and verified in the refreshed browser; no domain code changed or broad gate was repeated. Earlier 26 Python checks apply to unchanged tooling. |
| Connected veterinary care | Verified — supplied patient/post | One attempt, 116 ticks and two commands. Declared intact post/tame adult with 90 health, 10 injury, no coverage and 75 nutrition; ordinary depot medicine. Reserved at tick 0, carried at 1, staged at 5, worked at 6, treated at 17, partly recovered at 67 and fully recovered at 116. Medicine fell from 4 to 3; ten injury healed at no more than 0.1 per tick, earning 20 Medicine experience. Original food, water, alloy and components were unchanged; all seven crew/five animals healthy. Five byte-exact reloads and 94 frozen runtime files. |
| Independent review and UI | Verified — scoped review | Root verified 28 artifact hashes, 94 frozen sources and five exact reloads with current code, the exact declared fixture changes, actual medicine/food/resource totals and 20 XP. Only current-source difference is the reviewed three-label map in crew-panels.js. Receipts and. Five focused UI checks; actual browser covers wild/eligible/covered states, Treat/cancel, pending-order save/reopen, recovery with 95.1 health/4.9 covered injury and a 390-pixel layout. No console warnings/errors observed. |
| Broader veterinary scope | Pending | Ordinary injury/rescue/taming/post construction journey, long-term livestock balance, diseases, distinct body-part wounds, surgery and meat/fibre production remain unverified or unimplemented. |

## Earlier wild flora and gathering — schema 42

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Plant simulation and grazing | Verified — focused checks | 88 passes on the first run cover deterministic patches, exact legacy lichen conversion, growth/dormancy, environmental removal, finite harvesting, cycle pins and proportional grazing. native growth remains an abstract environmental source. |
| Jobs, migration and observations | Verified — focused checks | 57 distinct checks pass across three bounded runs. Gathering uses real routes and Production work, survives interruption/reload and cannot duplicate a completed harvest. The actual historical tick-3173 save migrates without stepping: 121 lichen patches and 11,136 biomass preserved, no edible plants granted, other state unchanged. |
| Full regression gate | Verified | **1,120 passed, zero failed, one intentional skip** in 68.45 seconds. All 222 source/test inputs unchanged. The earlier 26 Python checks apply to unchanged tooling. |
| Ordinary gathering and cooking | Verified — bounded fresh-colony trial | Seed 74219, 66 ticks and five commands. Actual galley construction cost 6 alloy/1 component; two native caps became ground goods, carried goods, galley input and two quality-two fungal-stew portions using 0.5 water. Original 24 rations remain. Seven crew/five animals healthy, four exact reloads, 93 runtime inputs unchanged. Root independently verified 21 artifact hashes, runtime fingerprints and all four reloads. |
| Plant interface | Verified — scoped browser review | Seven markup checks plus actual mature/growing plant selection, Gather/cancel, disabled maturity explanation, sunberry details, 390-pixel layout and save/reopen. No browser warnings/errors observed. Original stage-scaled sprites remain in the isometric hex view. UI receipt; browser |
| Broader ecology | Pending | Wild-soil moisture, spreading, orchards, full biomes, diseases, plant genetics, meat/fibre and additional preservation remain future work. Current cultivated-bed moisture is covered above. A complete ordinary colony-built farming/livestock chain is not yet accepted. |

## Earlier food and ecology increment — schema 41

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Crops, recipe identity and finite ingredients | Verified — focused checks | Three crops and eight recipes; kind-preserving extraction, physical reservations, recipe switching, committed batches, skill gates, oldest input age and meal provenance. |
| Livestock | Verified — focused checks | Glazefoot fungal diet and eggs, bristleback curd, same-species breeding, juvenile protection, shared enclosure capacity and transport. 78 distinct checks passed. No broad population balance claim. |
| Full Node gate and repairs | Verified — combined evidence | Full run: **1,092 passed, two failed, one skipped**; 216 source/test inputs unchanged. Root reviewed both failures: paused deliveries were rejected, and a stock fixture counted generic food for a named crop. After the minimal repair and crop-aware fixture correction, all **17 affected checks passed** with unchanged fingerprints. The full suite was not repeated. Receipts and. The earlier 26 Python checks apply to unchanged tooling. |
| Save migration and observations | Verified — scoped checks | 31 distinct checks cover schema-40 hex migration, active batch defaults, action validation, ingredient claims and telemetry. The actual tick-3173 colony reloads exactly after migration, preserving seven crew, three animals, zero jobs and all physical totals; no gameplay replay. Migration |
| Food panels | Verified — scoped checks and browser | Seven panel checks pass. Actual browser checks confirm glazefoot species details, visible food kinds and freshness, crop selection retained through live refresh, committed-batch preservation and a 390-pixel-wide crop inspector. A galley was physically built by tick 81; all eight recipes, advanced skill/missing-ingredient explanations, selection save/reload and current/next requirements labels passed browser review. No browser warnings or errors were observed. A final wording-only correction passed all seven panel checks. |
| Complete supplied food chain | Verified — one supplied fixture | First success at **tick 605 / 12 shared commands**: four fungal caps → three actual care deliveries → natural readiness → two eggs → two quality-two omelet units → 0.125 eaten. One raw egg and 1.875 prepared units remain; ledgers reconcile, all seven crew healthy and ten checkpoints reload exactly. No ingredient, trust, readiness or experience grants. Buildings, wiring and finite energy/supplies were declared setup provisions. This does not prove fresh-colony construction or replay the historical tick-3173 colony. |

[Food and ecology](food-and-ecology.md) lists implemented content and future depth.

## Historical hex colony and cycling airlock baseline — schema 40

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Shared hex geometry | Verified — scoped tests | `tests/hex-geometry.test.js`: odd/even columns, six reciprocal edges, axial distance, negative coordinates, deterministic inverse and bounded tile lookup. `tests/hex-movement.test.js` checks six-sided work access and boundaries. Stable row-major tile IDs remain. |
| Finite physical systems | Verified — scoped tests | Hex physical, electrical, movement and existing domain suites cover sealed rooms, gas/water/heat exchange, six device orientations, power and livestock. Per-edge rates are retained; aggregate exchange can increase with six edges. This is not a full balance or performance study. |
| Shared breathing and reserve warnings | Verified — scoped physical and integration checks | `tests/atmosphere-reserve.test.js` and `tests/breathing-integration.test.js` cover the reproduced crew-order bug, proportional finite allocation, composition boundaries, suit depletion, actual unmet-demand injuries, exact reload, typed events and recording noninterference. Home warnings report actual dependence on suit breathing; charging, exterior work and intentional bound chambers are excluded. Existing cable-failure and restoration checks retain physical power/finite-suit assertions. No gas grants or safety-threshold changes. |
| Physical airlock cycles | Verified — synthetic boundaries | `tests/hex-airlock.test.js`, `tests/airlock-core.test.js` and integration tests cover both column parities, all orientations, four side walls per door, finite gas/smoke/energy, mode-specific routing, interruption/reload, strict shared controls, manual chamber access and retained work/parcels/meals/patients. |
| New game and saves | Verified — scoped tests | `tests/hex-integration.test.js` and persistence tests cover a sealed 35-tile starting room, reachable original shuttle anchor, schema/grid identity and exact reload. Square schemas 1–39 reject before topology recomputation; storage protects and exports original bytes. Historical compressed fixtures remain unchanged. No square-to-hex migration is provided. |
| Final regression gate | Verified | One complete Node run after the hauling precision repair: **1,057 passed, zero failed, one intentional skip** (1,058 total), 54.53 seconds. All 87 runtime files and the recorded test-tree fingerprint remained unchanged. Exact byte/value reload of the stopped tick-1852 colony passed. Root reviewed the one-line runtime change and regression proving useful cargo proceeds while real air deficits retain priority, without rounding supplies. Prior Python **26/26** remains applicable to unchanged tooling and was not rerun. Immutable |
| Real browser view and input | Verified — scoped Chrome check | Isolated local Chrome: hex ground/prisms and alien sprites; pointer hover/selection on both column parities; wall preview; imported airlock gas overlay; 390 CSS-pixel/DPR2 inspector without horizontal overflow; focused chamber input survives an 800 ms refresh. Root inspected startup and narrow screenshots. No scoped runtime errors. The fixture stayed at tick 0; no construction was submitted. |
| Ordinary airlock construction and parcel journey | Pending — first stage safety stop | One untouched seed 74219 run completed seven mines and paid fabricator/climate construction, then stopped at tick 40 / 20 non-step commands. Hauling kept the starter door open; home oxygen partial fell to 0.15997857, below 0.16. All seven founders remained healthy; 35 ore was physically split between depot, ground and carriers, with zero manufacturing batches. The exact endpoint reload and all 87 source hashes matched. The endpoint was retained for the recovery below; full airlock construction and the parcel journey remain unverified. |
| Ordinary recovery continuation | Verified — bounded recovery | From tick 40, 100 ticks / five shared commands delivered all ore and sealed the door at tick 62. Home was breathable at tick 140 but below the reserve target. After the allocation fix, six further ticks / zero commands reached the first success at **tick 146**: five consecutive safe ticks, oxygen partial 0.182388, all seven crew healthy/inside, 38 physical air remaining, three refinery and two fabricator batches completed. Exact input/endpoint reloads and fixed source hashes passed. Ledger: preserves the full ancestry. This trace predates the final warning-only edit; no complete manufacturing/enclosure/parcel journey is claimed. |
| Ordinary manufacturing and replacement air | Verified — bounded continuation | Saved tick 146 to 437: 291 ticks / 12 shared commands, zero rejects. All eight fabricated components were hauled; removing the fabricator yielded and delivered four alloy / one component. The replacement atmosphere processor cost eight alloy / two components, produced 20 air and delivered 10. Refinery reached 28 total batches. All seven founders retained full health, normal meals/rest stayed available, and the sealed home remained breathable across a finite night battery outage. Physical material and gas ledgers reconcile; exact reload and all 87 current runtime hashes passed. Enclosure, commissioning and parcel travel remain pending. |
| Ordinary exterior construction | Verified — bounded supplied trip | Saved tick 437 to 681: 244 ticks / 19 shared commands, zero rejects. One worker carried six alloy into the shuttle; a real unload created the exterior stock. Three walls each reserved and consumed two alloy from it while the home door was closed. The worker returned safely; each crossing allowed one gas-flow tick, with 12.6225 total gas vented. All seven founders remained healthy, and the home ended sealed and breathable. Inventories reconcile, no freight/drop/job residue remains, exact reload passes and 87 runtime hashes are unchanged. Remaining enclosure, commissioning and parcel travel are pending. |
| Remaining enclosure attempt | Partial progress — safety stop and runner limitation | Saved tick 681 to 1622: 941 ticks / 66 shared commands, three of eight shipments. Indoor keepsake/controller work, four additional exterior walls, four floors and a disabled vent completed; material ledgers and exact reload pass, with 87 runtime hashes unchanged. First harm was 0.01 injury to each of seven founders from unsanitary exposure; breathing remained supplied. The runner mistakenly required every crew member to meet carrier energy/hunger/suit thresholds, waiting from tick 1160 until the stop. This does not establish that the approved carrier-only policy would fail identically. A later runner correction changed only that readiness condition; its diff was reviewed, preserving all safety caps and the actual-carrier checks. No replay ran. Resume the actual endpoint for ordinary care after review; no restart or full-construction success is claimed. |
| Ordinary waste containment | Verified — bounded recovery, treatment pending | Continued the actual tick-1622 endpoint to 1649: 27 ticks / 20 shared commands, zero rejects. Only one crew member carried all 3.5 waste; physical pickup removed home exposure at 1627, cargo reached the shuttle at 1641, and the carrier returned at 1649. Every founder gained 0.05 sanitation injury before pickup and none afterward, ending at 99.94 health / 0.06 injury. All crew are inside, the door is closed, original labor/routine settings are restored and indoor waste acceptance is disabled. Two gas-flow ticks vented 12.17 gas; the home remained breathable and sealed on return. Root independently verified the immutable ledger and nine indexed artifacts, all 87 runtime hashes, exact save reload and the complete injury timeline. Medical treatment, ongoing sanitation capacity and remaining construction are unfinished. |
| Ordinary medical recovery and supply acquisition | Verified — complete bounded care and supply cycle | From accepted tick 1649 to 2652: 1,003 ticks / 279 shared commands across preserved continuations. Paid cot, temporary fabricator, sanitary unit, medlab and ice processor; five new components, twenty ore refined, six ice mined, two medicine batches and the actual empty-fabricator refund. Seven treatments consumed seven medicine and restored all founders to full health. The stop at 1852 recorded a real air-delivery conflict; a reviewed inside-hauler continuation delivered the first ore. The separate precision repair is covered above. Final stage 1872→2652 used 780 ticks / 219 commands, zero rejects, with all five remaining pickups delivered and no new harm. Final stocks: 32 alloy, 3 components, 2 water, 4 ice, 1 medicine, 24 food and 91.974135 air; sanitary waste 3.5, sealed shuttle waste 3.5, exposed waste zero. All crew are inside, the door closed, normal duties restored and no job/carry/output residue remains. Root independently verified ledger plus nine artifacts, 87 current source hashes, exact reload, 782 snapshots and endpoint, guards and finite ledgers. At the night endpoint the home was breathable and thermally safe, but the scrubber was temporarily unpowered; this does not prove indefinite endurance. Air replenishment, enclosure, commissioning and parcel acceptance remain pending. |
| Indoor air replenishment | Partial — power and time limit | Continued the preserved tick-2652 colony to 3002 within the original 350-tick limit: 10 shared commands, zero rejects. Two ice batches converted four ice into four water; one of four ordered atmosphere batches produced ten air. The other three remain ordered, with delivered ingredients and partial work preserved. Across the production interval, the machine spent 116 ticks without power and 80 paused for night. Final physical stocks include 52.314135 air, 5 water and no ice; finite air injection consumed more stored air than this interval produced. All seven crew remain healthy inside a sealed, breathable, thermally safe habitat. The runner initially stopped on normal pressure-control venting; that unsupported check was removed after review, without replay. Root verified the final ledger and nine artifacts, 87 unchanged runtime files, exact reload, all 292 continuation snapshots, action counts and finite resource accounting. This proves safe bounded progress, not completed air replenishment or sustained production. |
| Repair and completion of pending air production | Verified — bounded indoor recovery | Continued actual tick 3002 to 3101 once: 99 ticks / 6 shared commands, zero rejects. One alloy repaired the worn scrubber; temporarily pausing climate and production charged the existing battery to 101.8 before resuming the untouched order. All three remaining air batches completed and their output was hauled. Final atmosphere count 34, remaining zero, paused and empty; climate restored to 20°C, normal duties and filters unchanged, all seven healthy indoors, no jobs or carries left. Physical stocks: 31 alloy, 3 components, 2 water, 52.714135 air; 30 air produced and 29.6 injected, for a net gain of 0.4. Home oxygen partial pressure ended at 0.199691; minimum temperature was 16.5202°C, and the scrubber remained powered throughout. Root verified ledger plus ten artifacts, 87 unchanged runtime hashes, exact reload, 103 snapshots and action counts. This completes the existing order; damaged solar generation, long-term endurance and sufficient air for enclosure remain unresolved. |
| Supplied solar repairs | Verified — one exterior sortie | Continued actual tick 3101 to 3173: 72 ticks / 38 shared commands, zero rejects. One engineer carried two alloy through the shuttle, staged it outside, and repaired arrays (9,14) and (8,14) using only that staged supply. Both reached 100% condition; the 55-tick field trip used two single-tick door-flow windows. All seven returned healthy, original settings restored, with no job/carry/alloy-drop residue. Final stocks: 29 alloy, 3 components, 40.174135 air; two alloy consumed and 12.54 air injected. Daytime generation reached 10.44 kW against 5 kW demand; the existing battery was full at 120. Root verified ledger plus nine artifacts, all 87 runtime hashes, exact reload, 73 snapshots, action counts, material reservations and finite balances. The enclosure remains funded; additional air acquisition and construction remain pending. |
| Held-pointer form submission | Verified — scoped Chrome check | Existing valid fixture configuration held for 867 ms across a real refresh. Button remained connected/focused; release produced one trusted submit, exactly one accepted player `airlock.configure`, and the expected binding. One shared command, zero ticks or field edits; no runtime errors, all 87 source hashes unchanged, processes stopped. Earlier optional numeric-keyboard attempts stopped before any command; they do not establish a form-editing defect. |

The hex grid and experimental airlocks are included in v0.1.3. The independent gravity-based elements laboratory retains its square grid. The public tests provide reproducible scoped coverage.

### Preserved square airlock checkpoint — schema 39

Local commit `418d0c0` preserves the preceding square version. Its combined gate had 1,001 Node passes, one intentional skip and 26 Python passes. It did not complete ordinary paid construction or real-browser acceptance. Those historical results do not establish hex behavior.

## Historical v0.1.2 wreck settlement preview — schema 38

This is the verification snapshot from v0.1.2 preparation. Pending entries describe that time; the current release record is linked above.

Physical freight orders, local wreck construction, measured habitat readiness, residence selection, site-local crew care and established-wreck single-pilot pickup are implemented. A genuine supplied habitat and named residence have passed a bounded continuation and player check. Durable residence, delayed resupply and physical pickup from one fresh current-source journey remain **pending**. The user requested publication of this tested preview before the full ordinary journey is complete. Release/deployment receipts are tracked in [release readiness](release-readiness.md).

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Physical finite freight and ownership | Verified — scoped tests | `tests/freight-conservation.test.js`: 17 cases cover physical source/carry/staging/hold/import transfers, capacity, cancellation, death/recall, crafted-item identity and food age. No duplicated manifest owner or granted supplies. |
| Habitat checks and local care | Verified — scoped tests | `tests/outpost-readiness.test.js` and `tests/outpost-resident-care.test.js` check detached measured gas/temperature/power/routes, distinct bunks, finite provisions, local work/rest/medical/nursing/hygiene, hazards and pickup. Prepared clinic fixtures are explicitly scoped; they do not prove normal commissioning. |
| Shared actions and recording | Verified — scoped tests | `tests/outpost-actions.test.js` and updated `tests/expedition-selection-telemetry.test.js`: strict arguments, atomic rejection, detached observations, freight transitions and conditional one-pilot established-wreck policy. Fresh exploration and default selection still require two crew. |
| Save migration and physical continuation | Verified — scoped tests | `tests/freight-persistence.test.js`: 16 cases; schema 37 migrates by a version change without new goods, people or RNG changes. Malformed current freight and singleton older outbound rosters reject. Genuine preceding36 fixtures remain unchanged. |
| Integrated current source regression | Verified — before final ordinary journey test | Root executed the CI directory-discovery command `node --test tests`: **959 total, 958 passed, zero failures/cancellations, one intentional historical capture-only skip**, 64.33 seconds. Root inspected the terminal summary. Includes loading, recovery, terminal and oxygen fixes plus current UI modules. All163 JavaScript source/test files parse. Earlier Python15/15 remains valid; final ordinary journey test is still pending. |
| Finite fresh-colony bootstrap | Verified — partial ordinary journey | Shared actions from untouched seed74219 produce two supplied freight trips, real salvage, a cold/empty habitat shell and installed equipment; all seven founders return alive at tick 1787. The accepted prefix builds the surface airlock before exterior utilities and preloads sixteen air and two food before the second trip. Complete wreck commissioning remains pending. No settlement, long-term endurance or recovery claim follows from this partial result. |
| Loading and blocked-courier recovery | Verified — bounded source and genuine saved-state checks | After the two fixes, 98 focused tests pass. Paid loading targets refresh in useful batches; blocked recovery sets an actual parcel down without changing needs or inventory totals. Independent genuine tick2358 continuation sets down six air at tick 2359, another worker picks it up at 2362 and deposits it at 2364; every tick reloads exactly and gas ledger drift is at most 2.73e-12. The late depleted checkpoint preserves its parcel but lacks a capable hauler. This proves parcel liveness, not settlement endurance. |
| Physical shuttle launch boundary | Verified — focused tests and independent persistence review | `tests/expedition-terminal.test.js`: four missing/replaced-terminal request and late-boarding regressions plus a paid damaged-shuttle repair/departure/return control. Combined terminal/preflight/loading checks pass 21/21. Rejection retains loaded stores and selected people. Independent schema 37 migration, late refusal and exact reload probes pass; original fixture hashes remain unchanged. |
| Oxygen rounding boundary | Verified — focused source and actual saved-state review | `tests/atmosphere-precision.test.js` passes 5/5; combined precision/atmosphere/readiness checks pass 35/35. Only the adjacent double below the 16% oxygen floor is accepted. Two-ULP and actual breathing deficits still reject; no gas or stock is granted. Independent genuine tick3136 continuation conserves gas and reloads exactly; zero local packaged air still fails the five-unit resident reserve. |
| Named residence and finite reserve limits | Verified — bounded ordinary continuation | Real conditions permit stationing Idris Vale at tick2907; Mara Voss physically returns to the surface at2936 while Idris remains in a warm supplied wreck. Night power fails at2943 and the later pickup cannot load its ten-unit air target from exhausted surface stores. A separate real comet trip returns33ice and3fuel at2485 with all seven alive. These are measured progress and limits, not a fresh whole-journey endurance or rescue acceptance. |
| Returned comet reserves | Verified — independent ordinary continuation | From the genuine1945 checkpoint, 570 shared actions reproduce the2503 return byte for byte. Actual27ice and9fuel reach the surface;9ice remains physically on the comet. Both flight legs and reactor use paid fuel. Ice balances exactly, gas residual is at most2.51e-12, owners remain unique and every action reloads exactly. This continuation does not prove the fresh prefix or enduring residence. |
| Finite Pages candidate export | Verified — actual local build | Existing `tools/build_pages.py` exports exactly88 files/721,304 bytes, with all81 runtime modules reachable across both entry points, schema38 and no private files, symlinks or external runtime assets/network APIs. The export used base commit3506cee metadata for an uncommitted candidate; package0.1.1 is unchanged and this is not a deployment. Final release metadata requires a new export after acceptance. |
| Complete supplied habitat, residence and resupply/pickup | Pending | Requires the untouched-colony action journey to commission real conditions and reserves, station a named resident, prove offscreen local behavior and finite shortages, then resupply and physically retrieve them. |
| Player controls and default/narrow browser layouts | Verified — freight and bounded genuine residence; resupply/pickup pending | Actual player freight loading, partial unloading, cancellation and supplied local Build passed. Genuine2907 stationing, explicit return selection, resident Balanced routine, physical surface return2936 and clickable offscreen warning2943 passed. Root reviewed default/narrow resident screenshots; focus, held-click/outside-release, exact schema38 reload and lab isolation passed. Resident routine presentation and warning pointer targets were corrected. :260 finalization requests, zero application/external/required-asset errors; optional favicon404 separate. Owned browser77027/server77026 stopped and QA ports closed. Full resupplied endurance/pickup walkthrough remains pending. |
| Publication and live version | Historical release record | These schema-38 changes shipped in v0.1.2; see the [v0.1.2 release](https://github.com/Jaredcastorena/spacefortress/releases/tag/v0.1.2) for publication evidence. |

## Historical staffed orbital outpost phase one — schema 37 foundation

**The implemented schema 37 foundation passed scoped integrated verification.** The foundation is distinct from the schema 38 gameplay acceptance above; at this historical checkpoint those systems remained proposed. Test cases that directly construct state are evidence for their named invariant, not a normal-game outpost journey.

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Default/persisted owners and strict migration | Verified — scoped foundation tests | Schema 37 adds wreck-only residence, separate return roster, durable shuttle freight and imports at every actual dock. `outpost-persistence.js` initializes fresh/legacy state and validates current state without repairing missing fields. `tests/outpost-migration.test.js` and the unchanged genuine preceding36 fixtures passed retention, strict rejection and continuation checks. |
| Pure residence and physical craft status | Verified — scoped foundation tests | `src/outposts.js` reports detached residence/import data and physical shuttle location/presence without moving people or inventory. `tests/outposts.test.js` covers valid/invalid state and purity. |
| Return-roster and resident-job protection | Verified — scoped foundation tests | Separate arrival/return IDs, one or two named passengers, no voluntary empty roster, traveler-only boarding/salvage and resident work protection. `tests/outpost-return-roster.test.js` passed in the integrated suite. No shared settlement/return-selection action exists. |
| Local reservations and claims | Verified — scoped foundation tests | Same-site stock/import/drop availability, protected claims, local cancellation and metadata preservation. `tests/outpost-construction.test.js`, `tests/outpost-reservations.test.js`. Remote Build remains gated. |
| Inventory and metadata conservation | Verified — scoped foundation tests | Freight/import owner enumeration, capacity, item/meal metadata, food aging and retained spoilage waste. `tests/outpost-conservation.test.js`; explicit test transfers do not establish gameplay loading/unloading. |
| Observations, events and recording | Verified — scoped foundation tests | Derived shuttle/residence/return-roster fields plus stable inventory slots and existing recording invariants. `tests/outpost-telemetry.test.js` passed in the integrated suite. |
| Physical shuttle drawing and browser regression | Verified — scoped browser/visual check | Ordinary expedition browser journey passed with schema 37 save identity, lab isolation and zero scoped errors. Root inspected the empty surface berth and the craft at the working wreck. Renderer follows actual berth/transit status; no staffed-outpost UI or journey is claimed. |
| Complete integrated regression suite | Verified | Final rerun: **865 total, 864 passed, zero failures/cancellations, one intentional historical schema 36 capture-only skip**, 55.101677833 seconds; session 11451 exited 0. Root inspected. The repaired synthetic legacy water fixture and all other active tests pass. |
| Python server and JavaScript syntax | Verified — scoped root report | Python 7/7 and JavaScript syntax 149/149 passed. These are separate tooling checks alongside the accepted simulation run. |
| Temporary browser process cleanup | Verified | The isolated browser and preview server used for the scoped checks are stopped; no listeners remain on their test ports. |
| Staffed outpost and supplied resupply journey | Historical — not implemented at schema 37 | No settlement/freight player actions, local colony care or normal supplied settlement/resupply loop. Requires physical loading/unloading, remote building, habitat readiness, unattended needs/failure/recovery and player/agent/browser acceptance. |

### Historical audit and fixture capture

Five preceding36 normal-action outbound, remote mined/held/docked cargo and return saves are retained in `tests/fixtures/outpost-pre36-*` with provenance. Their original three capture checks passed on schema 36 before migration work; that result proves capture, not schema 37 compatibility. The September 16 source audit identified ownership, crew-care and transport blockers. Phase-one changes address the ownership/persistence portion; the [full design](staffed-orbital-outpost-design.md) retains remaining gameplay requirements.

## Historical accepted expedition selection and complete journey — schema 36 unchanged

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Explicit ordered manifest and initial gates | Verified | 9 new cases: exactly two distinct eligible IDs, caller order, no replacement, omission compatibility, no aliasing, destination/shuttle/window gates and cancel/repick ownership. `tests/expedition-selection.test.js`. |
| Late readiness and physical crew recovery | Verified | 11 cases: rest/meals, supplied medical care, thermal/health recovery, real shipment/rescue completion, paid shuttle repair, reopened routes and windows. Death never substitutes or respawns a crew member; held salvage retains a physical owner. |
| Finite supplies and cargo ownership | Verified | 7 cases: actual suit refill and gas balance, oldest food/metadata, cancellation across source/carrier/staged/aboard owners, one fuel spend per leg, hold claims/capacity and one return transfer. |
| Genuine preceding36 saves and continuation | Verified | 8 cases; four normal-API fixtures under `tests/fixtures/expedition-schema36-*`: loading/held supplies, boarding, outbound and returning. Exact old36 roundtrips, unchanged source hashes across capture and retained provenance. Explicit selected order, all phases, cancellation, invalid/dead/missing crew ownership checked. |
| Shared controls and recording | Verified | 8 new cases plus38 previous regressions: optional array schema, player/agent parity, typed candidate/readiness/selected fields, named transitions, exact reconstruction/replay and bounded recording noninterference. |
| Complete normal-colony orbital loop | Verified | `tests/orbital-colony-loop.test.js` starts untouched and uses shared actions only: crew-2/crew-4, sealed-route/paused-scrubber recovery, departure97, wreck119, skilled mining and physical cargo delivery, return169, shield fitting223. Returned components actually supply its4-component cost (starting stock3); all7 crew live; preparation/return checkpoints match. |
| Complete regression suite | Verified | **775/775 passed**, zero failures/cancellations/skips,47.20 seconds; Root inspected summary. 44 new cases: behavior9, safety11, conservation7, persistence8, instrumentation8, journey1. The later route-wording-only correction passed its focused shared-action and browser checks. |
| Browser UI and full supplied journey | Verified | : actual player selections, unavailable draft retention, navigation, held-click/outside/cancel guards, read-only fixed roster, actionable blockage, no horizontal cargo overflow and the full normal journey above. Two reloads byte-identical; explicit player launch and12 lifecycle names recorded; no scoped app errors. Root viewed map, chosen crew, blocked loading, returned cargo and installed-shield screenshots. Final wording rerun |
| Source and documentation checks | Verified | All75 source modules passed syntax; final changed preflight module rechecked afterward. Root checked633 local links across62 Markdown files after documentation edits: zero broken links. |
| Runtime cleanup | Verified | All eleven workers completed. UI-owned QA3907057/3907059 stopped; root confirmed8421/9223 closed and user preview8420 PID3703011 still serving `/` and `/elements.html` with HTTP200. |
| Full requested game | Pending | One two-person mission among fixed destinations; no staffed outpost, generated regions or connected local decks. Broader180-system conversion remains incomplete. |

## Historical electrical isolation release — schema 36

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Physical construction and controls | Verified | 8 new cases: delivered materials, open/manual defaults, placement, atomic/no-op controls, isolation, destruction, supplied repair retaining latch and safe reset conditions. |
| Terminal graph and integrated topology | Verified | 8 pure graph cases include 40 ordinary layouts matching legacy BFS/circuit IDs; 10 independent integration cases cover orientations, facing contacts, reverse supply, bypass, separate memberships, fire/damage/repair and old allocation order. `tests/power-topology.test.js`. |
| Finite power and preview purity | Verified | 11 cases: repeated read-only observations/refresh/validation, backfeed, denied faults, series/multiple trip passes, per-bank rates, all-or-nothing loads and one final reactor/fault commit. |
| Physical cascading systems | Verified | 3 cases: actual hauling into tank→intake→floor outlet→wet wire→trip while life support filters, followed by supplied refinery recovery; bypass and downstream bank hazards remain real. |
| Genuine preceding35 migration and saves | Verified | 12 cases; migration changes only version, preserving exact owned state and diagnostics. Deterministic trip/reset continuation; malformed state/jobs rejected; later construction-site pile and reservations retained. Durable fixture/provenance `tests/fixtures/breakers-schema35-owned*`. |
| Shared controls and recording | Verified | 7 new cases: player/agent parity, exact action schemas, typed state/derived conditions, transient prior/next/fault events, no-op suppression, reconstruction and bounded recording noninterference. (38 including prior instrumentation) |
| Complete regression suite | Verified | `node --test tests/*.test.js`: **731/731 passed**, zero failures/skips/cancellations, 43.35 seconds; root inspected terminal summary. 59 new cases. |
| Browser controls, artwork and saves | Verified | : actual construction designation and shared controls, manual isolation, prediction/trip/reset/retrip, tripped reconfiguration, visible bypass/backfeed advisories, held-click/outside/cancel guards, labels/events and save36 reload/navigation. Root viewed map, trip and both collapsed-advisory screenshots; no scoped application errors. |
| Source and documentation checks | Verified | All 74 source modules parsed; 554 local links across 59 Markdown files resolved after documentation edits. |
| Runtime cleanup | Verified | All eleven workers completed. UI-owned QA3870081/3870082 stopped and8421/9223 closed; user preview8420 PID3703011 retained; root rechecked both preview pages HTTP200 and closed QA ports. |
| Full requested game | Pending | Advanced electrical losses, complete local decks and generated regions, sustained staffed outposts and the broader180-system conversion remain incomplete. |

## Historical closed-plumbing release — schema 35

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Construction and device behavior | Verified | 9 cases; delivered materials, empty storage, pumps/power/valves, overlays and physical dismantling recovery. |
| Production adapters and shipment claims | Verified | 9 logistics cases plus 7 reservation-helper cases; actual hauling and tank-to-farm production still require fertilizer/operator. Source pickups and incoming shipments remain protected; (88 including existing regressions) |
| Water conservation | Verified | 10 cases: unequal fill, saturation, closed/boundary leaks, competing floor transfers, recovery cycles, explicit losses and deterministic continuation. |
| Hazards and physical maintenance | Verified | 10 new cases and 46 existing regressions; distinct overlay damage, paid repair, all cancellation phases and removal. |
| Migration and validation | Verified | 11 cases; genuine schema 34 fixture captured before source edits with unchanged hashes, exact old ownership retained, deterministic continuation and invalid controls/jobs/ledgers rejected; fixture/provenance in `tests/fixtures/plumbing-schema34-owned.*` |
| Controls and instrumentation | Verified | 9 new plus 22 existing cases: shared actions, composed observations, nonzero source/destination claims, transient owner-slot events, replay and bounded noninterference. |
| Complete regression suite | Verified | `node --test tests/*.test.js`: **672/672 passed**, zero failures/skips, 42.60 seconds; root inspected summary |
| Browser controls, art and saves | Verified | : tank-to-consumer delivery, floor intake/outlet, wet-wire fault, nonzero claim readings, actual shared controls/jobs, held-click/cancel guards, overlay exclusion and save35 reload. Root viewed default map and target-claim screenshots; no scoped application errors. |
| Source and documentation checks | Verified | 71 source modules passed syntax; 481 local links across 56 Markdown files passed after documentation edits; no broken links |
| Runtime cleanup | Verified | All eleven workers completed. Owned QA processes stopped; user preview8420 PID3703011 remains live. |
| Full requested game | Pending | Plumbing is a scoped increment. The broader 180-system conversion, generated universe, staffed outposts and real local levels remain incomplete. |

## Historical retained-exhaust release — schema 34

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Physical devices and behavior | Verified | 10 new tests: delivered construction, passive empty storage, selective powered filtering, finite capacity, proportional exhaust/target, power/valves, damage, demolition and save continuation. |
| Species and smoke conservation | Verified | 9 independent cases including smoke-only flow, full nodes, pressure bounds, contaminated supply, boundary release and a 360-step control/damage schedule. |
| Migration and validation | Verified | 8 cases including genuine prior schema 33 browser save, deterministic continuation and malformed state/overflow rejection. Durable fixture and provenance in `tests/fixtures/gas-schema33-retained.*` |
| Shared controls and recording | Verified | 7 independent cases: strict actions, player/agent parity, semantic transient transfers, detached observations, replay/reconstruction, bounded recording and save/RNG noninterference. |
| Complete regression suite | Verified | `node --test tests/*.test.js`: 607/607 passed, zero failures/skips, 39.58 seconds; root inspected terminal summary |
| Browser controls/art/save | Verified | actual mode/target/enable/valve/power controls, retained contaminants, smoke-only pump, storage blockage, labels/events and save 34 reload. Held-click, focus, outside-release/cancel safeguards passed. Root viewed default map and filter inspector screenshots. No scoped application errors. |
| Source syntax and documentation links | Verified | Root checked 68 source modules and 414 local links across 53 Markdown files after documentation edits; no syntax errors or broken links |
| Full requested game | Pending | One local floor/site, fixed destinations/crew/mission limits and wider180-system conversion gaps remain; passing607 tests is not completion of SPACEFORTRESS |

## Historical gas-distribution release — schema 33

| Check | Status | Evidence and scope |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Existing atmosphere, power, fire, liquid, reactor and telemetry regressions | Verified | 101 tests passed; terminal summary inspected by root |
| New colony create, step and save/load | Verified | Root executed a fresh schema-33 colony through three ticks and deserialized it successfully |
| Gas-specific tests | Verified | 21 passed; root reviewed cases for physical supply, conservation, failures, controls and persistence |
| Complete regression suite | Verified | `node --test tests/*.test.js`: 573 passed, zero failures/skips, 41.7 seconds; terminal summary inspected by root |
| Gas UI and browser controls | Verified | root inspected route/vent screenshots and script. Hidden drawers, shared controls, direction/target/refill/repair/removal, labels/events and schema-33 reload passed. A held-click loss was reproduced and fixed; held click across a tick, outside release and synthetic cancellation passed. |
| Source syntax and local documentation links | Verified | Root checked all 68 source modules and 252 local links across 47 Markdown files, across the documentation checked at that time |
| Full requested game | Pending | Generated universe/history, real local z-levels, wider DF conversion and many colony systems remain incomplete; see [implementation status](implementation-status.md) and [conversion inventory](conversion-inventory.md) |

## Historical water release — schema 32

| Check | Status | Evidence and limit |
| --- | --- | --- |
| Inventory position queries | Verified — accounting and affected integration | Five [position-query cases](../tests/inventory-position-queries.test.js) prove deck-separated stock/slots, incoming claims, retained-material capacity, galley food selection and strict/foreign reference handling without mutation.94 existing affected cases pass; the new five pass after repairing one fixture syntax error, with only that file rerun. Stored shipment references and physical multi-deck hauling remain pending; no actual colony run. |
| Crew/airlock position plans | Verified — planning and affected movement | Six [position-plan cases](../tests/crew-route-positions.test.js) cover automatic direction/cost, partial chamber starts, manual access, separation from other decks, detached reads and canonical saved claims. Eight affected files pass96 cases once, including cargo crossings, care and hauling. Five pre-change plans have identical paths/costs. Controller configuration, saved destination pairs and inventory callers remain ground-only; no extra decks or actual player-colony run. |
| Horizontal position routing | Verified — affected routing/movement integration | Six [deck-routing checks](../tests/navigation-decks.test.js) cover same-level hex edges, independent obstacles, strict locations, legacy boundaries, species barriers and refusal of unsupported physical movement. The eleven-file affected gate passes163 cases once, including airlocks, care, hauling, pastures and animal transport. An eight-tick synthetic fresh-colony comparison is byte-identical before/after. No vertical edges, extra playable decks or ordinary player-colony advancement. |
| Primary deck-zero migration | Verified — migration and affected integration | 123 test files passed the initial suite; the eight affected files pass 67 cases after fixture repairs and local subprocess-permission retry. [Migration checks](../tests/deck-migration.test.js) use a synthetic schema 46 save captured at source31a3a27. They check complete state preservation after removing only new deck fields, exact reload, deterministic continuation and rejection of missing/unsupported primary coordinates and legacy shadow fields. Existing migration fixtures deliberately remove the new fields. Shared action/observation locations and nested ownership references remain unchanged; this is not connected-deck gameplay. |
| Full simulation suite | Verified | 552 tests passed; 523 colony and 29 isolated lab cases |
| Water increment | Verified | 16 focused tests, plus Firefox player controls, artwork, events and wet save/reload. |
| Reactor increment | Verified | 17 colony tests plus earlier Firefox controls and save/reload; current constants shared with the lab |
| Source syntax and local links | Verified | Root checked 66 source modules and 180 local links after the water release |
| Performance and every historical UI interaction | Pending | These checks were scoped; they do not establish sustained performance or complete end-to-end coverage of every older feature |

Detailed mechanics and case coverage live in [gas distribution](gas-networks.md), [floor water](floor-water.md), [reactors](reactors.md), [elements lab](elements-lab.md), and each topic linked from [implementation status](implementation-status.md).

## How to update this index

1. State the exact feature/scope and check performed, then its result. Include reproducible commands or committed fixtures when available.
2. Preserve relevant limitations and unresolved failures. Never turn “planned” into “verified” through compression.
3. When implementation changes, mark affected prior evidence historical or pending until a proportional check covers the change.
4. Keep detailed local logs and browser profiles outside the repository. Record reproducible commands and the relevant result here.
