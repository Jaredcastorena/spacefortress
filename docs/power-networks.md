# Electrical networks and stored energy

Foundational model recorded September 16, 2026. This is an initial electrical model, not a complete utility simulation.

Implemented extensions include [wet-cable faults](floor-water.md), which consume actual power and damage exposed wiring, and powered [water plumbing](plumbing.md). The verified schema-36 [electrical isolation](electrical-isolation.md) increment adds physical two-terminal manual breakers and supplied-wet-fault protection. Its 731-test full-suite and browser acceptance are indexed in [verification status](verification-status.md).

Current local extension after v0.1.12: [routed power and delayed breaker overloads](breaker-overloads.md), schema73. Finite accepted transfers include charging/backfeed, stable graph routes and condition-adjusted contact ratings. The original energy allocation and conservation rules remain in force.

Previous extension: [colony reactors and exterior radiators](reactors.md) add fueled generation, core-to-room heat and manual overheat recovery in schema 31. Historical evidence below describes the earlier foundational release.

## Player behavior

- Adjacent ordinary equipment terminals and cables form a circuit across shared hex edges. Breakers have two opposite terminals and a switchable internal contact. The [isolation guide](electrical-isolation.md) explains bypasses and battery backfeed.
- Build **Power cable** across intervening tiles. Cables cost one alloy, use the usual crew supply trips, and can run beneath structures and walls. They cannot occupy open space or unmined rock.
- The **Power** map toggle shows wiring; cable placement also reveals it. Circuit colors distinguish connected groups; red cable markers indicate damage or a switched-off segment. Inspect a tile for delivered power, reserves and machine status.
- Cable switches disconnect their tile from neighboring conductors immediately. Repair and dismantling are crew jobs, separate from structure work. Removing a structure leaves its cable behind.
- Each machine has Low, Normal or Critical power priority in the inspector. Life support starts Critical; other loads start Normal. Life support wins an equal-priority tie, then map position breaks ties. Loads receive their entire rated demand or stay off. A lower-priority load may use power too small for a higher-priority load.
- Paused machines release their demand. By default, enabled workshops still draw rated power when idle.

## Destination power

Open **Freight & local supplies** at the home shuttle. Expand **Supply run** for the latest trip or **Standing supply orders** for a specific destination. Once a circuit exists there, **Destination power** shows its current readings, even after the crew come home. The crew count includes living visitors and residents physically present. The daylight clock belongs to the destination.

Read each circuit separately. A full battery across a broken connection cannot run the equipment on this side. **Supplied / demand** shows how much of the requested load the circuit can serve. **Stored / capacity** includes charge in damaged banks. The night estimate counts only usable charge and respects each bank’s discharge rate.

During daylight, **Night coverage** estimates how many ticks of the coming night the batteries could supply with the charge available now. At night it covers the ticks left after the current tick. It assumes the same demand, ignores future generation and excludes optional heaters that only use surplus power. For example, a 3 kW load needs 240 kJ across 80 dark ticks. A full 120 kJ bank can cover at most 40 of them.

The charge and discharge previews show the current allocation. A machine completed this tick can already appear in the preview before it draws any energy. The [recording interface](simulation-interface.md) identifies each actual battery transfer. A powered scrubber still needs a sealed room and suitable air to support a crew.

## Plan for a full night

Open **Destination power → Plan for a full night** on a loaded remote circuit. The planner answers two questions.

- **Storage gap** measures how much more energy the banks must hold to supply one entire night at the current load. Each new bank holds 120 kJ. Slow or damaged banks count only what they can accept in a day and release in a night.
- **Solar energy gap** measures how much energy the exposed arrays lack for both daytime use and a full night of storage. Each intact array adds 4 kW during local daylight. The estimate accounts for damage and overhead shade. It ignores generators that use fuel.

For example, a steady 3 kW load on a 300-tick cycle requires 900 kJ. With 220 daylight ticks, one array produces 880 kJ. That leaves a 20 kJ generation gap. An 80-tick night also requires 240 kJ in storage. A single 120 kJ bank leaves a separate 120 kJ storage gap. A second array and a second bank close both gaps on paper.

**Add build plans** queues up to one of each needed device, including an alloy floor when required. Check the hexes and cost first. The planner looks for open adjacent cells that connect directly to the selected circuit, skips covered solar locations and avoids bridging isolated circuits. Existing floors take priority for banks. If a nearby power project is already planned or underway, finish or remove it before making another proposal. You can also [place the structures yourself](construction-plans.md).

**Full-cycle extension** offers the entire shortfall in one group when a layout fits. Expand **Build sites** to see each array, bank, floor and cable. If the cabin is boxed in, the planner can run a cable under an intact wall or door and connect equipment outside. It checks that a builder can reach a neighboring hex from the dock and avoids connecting separate circuits. It may miss a route or cost more than a hand-built design.

If both choices appear, compare their separate prices and choose one. **Plan full extension** includes the entire group. **Add build plans** lets you expand in smaller steps. Both buttons queue ordinary unpaid plans. If the offer changes or the group no longer fits, no part of that request is queued. A [standing order](standing-supplies.md#building-during-a-visit) with construction costs enabled can dispatch supplies for those plans. A construction stop gives a visiting crew time to install the equipment.

**Charge from empty** estimates how many daylight ticks it takes to store the energy required for one night. For a 7 kW cabin, three exposed arrays supply 12 kW. The 5 kW left over charges 560 kJ in 112 ticks. Filling all five 120 kJ banks takes another eight ticks. In [the cabin trial](verification-status.md#powering-the-cabin-through-the-night), construction finished after sunset. The empty banks began charging at sunrise.

The budget assumes a full day to charge from empty, constant demand, current wiring and unchanged equipment condition. It excludes optional surplus heaters. New banks start empty. Check **Night coverage** to see how long the present charge will actually last. Variable loads, faults and discharge limits can still interrupt service.

## Heating a compartment

[Heat boost](temperature-and-climate.md#heat-boost) is the last use of spare power on each circuit. Regular loads, battery charging, direct ice heating and ice heat storage all take priority. Extra climate heating uses the remaining generation in equipment priority order. It draws no stored charge and adds nothing to the battery-only night forecast.

The extra current follows normal wiring. Fuses and breakers see the combined load. If protection disconnects a unit, the discarded power allocation contributes no heat. **Supplied / demand** includes the extra current when offered. Check the individual unit to see its share.

## Ice processor heat storage

Open **Heat storage** on an ice processor. Enable it before a hauler brings the first ice. The processor stores heat while waiting, including on [automatic standby](#automatic-workshop-standby). The inspector shows the stored quantity and the next estimated charge or transfer.

- Generation serves regular loads, charges batteries and feeds [direct ice heaters](#surplus-ice-heating) first. Each store can then take up to 3 kW, in workshop priority order. This draw passes through normal circuit protection. Neither optional heater drains batteries.
- Each 1 kJ delivered stores 0.65 kJ and sheds the rest to the room or space. At 160 kJ the store is full. It holds enough heat for two standard units of ice. The last charge uses only the power needed to fill it.
- With cold ice loaded, the store stops charging. After direct heating, up to 8 kJ per tick flows into the batch, even on a disconnected circuit. Transfer stops at the melting point. Ice on an input shelf stays cold. A worker must load the batch and complete the [powered recipe](water-supply.md).
- Switching storage off holds the heat. A manual production pause, battery reserve hold, fire, failed machine or service reservation also suspends transfer. Dismantling releases the remainder into the room or space.

For example, 20 ticks at 3 kW store 39 kJ. A sufficiently cold batch can take that heat over five ticks. Once the store empties, ordinary heating can continue when power and an operator are available.

## Surplus ice heating

Select an installed ice processor and open **Surplus heating**. This option starts off. Once an operator loads a batch, the processor can use up to 3 kW of generation left after other loads and battery charging. The extra heater draws nothing from batteries. The circuit panel excludes this optional draw from its night estimate.

The inspector shows the next estimate or the reason for waiting. Breakers and fuses still protect the route. Each kJ delivered adds 0.65 kJ to the ice and releases the balance to the room or to space. The final request shrinks to fit the remaining melt energy. A manual pause or battery reserve hold stops the heater.

An operator can leave during heating. The [water recipe](water-supply.md) still requires all 20 work units and the normal powered operation to finish.

The separate [Automatic heating](water-supply.md#automatic-heating) switch lets a prepared ice batch keep using its ordinary circuit allocation while the operator is away. It can use batteries. The processor can finish melting from any combination of the three heat sources. The water stays inside until an operator unloads it.

## Daylight only work

Select a powered, staffed workshop and open **Auto standby**. Turn on **Daylight only** to stop operating at local sunset. The panel shows the next transition on that planet. The setting starts off and works independently of the standby switch. A workshop in a remote colony can be asleep while the home colony is in daylight.

- At sunset the workshop releases its electrical demand. Work pauses even with a full battery or a running reactor. Ice processors also suspend direct ice heating, heat storage and the release of stored heat.
- Paid ingredients and progress stay at the machine. Haulers can still collect output and deliver materials. A free operator can take another job.
- At sunrise a workshop may draw power again. A manual pause, low battery reserve, damage, material shortage or lack of operators can still delay work. A solar array needs a clear path to the sky. The schedule uses the local clock regardless of which generator powers the workshop.

Life support and other automatic utilities keep their own power rules. A 3 kW scrubber needs 240 kJ for an 80-tick night. That uses all the energy in two full, healthy 120 kJ banks. [A home colony](verification-status.md#an-entire-night-on-batteries) met that budget exactly. Extra loads, faults or an incomplete charge can cut coverage short. The schedule cannot provide breathing mix or protect supplies against competing pickups.

## Automatic workshop standby

Inspect a staffed workshop and open **Auto standby**. Choose **Enable standby** to release its electrical demand when it runs out of ingredients, fills its output buffer, meets its order, needs service or lacks suitable working conditions. The panel explains the current wait. Haulers can keep delivering supplies. Automatic equipment such as the scrubber has its own operating rules.

The workshop requests power again as soon as those checks pass. It can request power while waiting for an operator. If a delivery arrives after the circuit has already paid for the tick, the machine must wait for an actual allocation before working. A queued job alone cannot spend electricity.

Standby preserves the production switch, selected recipe, inventory and progress. A manual pause or a [battery reserve hold](production-power-reserve.md) still takes precedence. Disable standby to restore the normal idle draw. Earlier colonies open with standby off.

## Night coverage

Expand **Electrical circuit** on a connected machine, cable or bank. The estimate shows how many complete ticks every current load could run on the usable batteries alone. During daylight it looks at the next full night. After sunset it counts only upcoming dark ticks before the local sunrise.

For example, a new home circuit has 100 kJ available and requests 8 kW. That covers 12 full ticks of an 80-tick night. Enabling standby on the empty refinery cuts demand to 5 kW, covering 20 ticks. Supplying all 80 ticks at that load would require 400 kJ.

The estimate uses the real discharge order and each bank’s condition. A damaged bank can reach its rate limit with charge still in storage. In that case the panel flags delivery rate. When energy runs out first, it shows the extra kJ needed. Other circuits, carried cells and destroyed banks cannot contribute.

This is a snapshot. It assumes unchanged wiring and demand, with no future charging or generation. A newly delivered ingredient can wake a workshop and shorten coverage. If power is scarce, priority rules can keep individual devices running after the circuit can no longer supply every load.

## Batteries and conservation

Every battery bank owns its charge. Capacity is 120 kJ; new banks start empty. Charging and discharge are limited to 20 kW per bank, scaled by its condition. Solar generation is also scaled by condition and stops at night; fueled reactors follow their separate fuel, heat and throttle rules. Each tick is one second.

Generation serves enabled loads before charging connected banks. A deficit draws only from banks on that circuit. Optional direct heaters and heat stores can use generation left over after charging. The grid curtails the remainder. Splitting or joining circuits never redistributes existing charge. Broken banks retain stored energy but cannot supply it; repairs restore access. Demolition records remaining charge as discarded energy.

Portable power cells provide 100 kJ. Haulers carry one locally stored cell to one eligible battery with that much free capacity, including a bank on an upper floor. Local checkpoint105 also permits [installation at remote bases](remote-base-essentials.md) through the same physical rules. The charge is injected only when the installation finishes. A removed bank, or one that no longer has room, returns the cell. Electrical connection is unnecessary. Cancelling the job also returns the cell. The order never divides one cell across several banks.

`src/power.js` owns allocation, charge transfers and validation; the breaker increment separates terminal connectivity into its graph helper. `site.power` and `site.circuits` are derived diagnostics. Never write their aggregate battery value to alter reserves. Physical battery tiles own `charge`. The cumulative energy ledger records initial, generated, consumed, curtailed, discarded and injected energy. Stored plus consumed, curtailed and discarded energy equals initial plus generated and injected energy.

`refreshPower` recalculates diagnostics and next-tick allocation without transferring energy. `updatePower` transfers one tick of energy. The breaker extension previews supplied faults and settles all due contact trips before committing that one energy transfer. Inspection and refresh must not trip contacts or consume tentative fault power. The simulation refreshes after crew work, so equipment status reflects newly completed or dismantled structures immediately.

## Saves and commissioning

Schema 6 introduced physical bank storage; the historical foundational checkpoint described below used schema16. Initial colonies receive a connected starter network and 100 kJ in their original bank. Version-5 saves receive routes between existing equipment and distribute their former pool equally among existing banks, capped by physical capacity. Excess charge, or charge without any bank, is recorded as discarded. That migration grants no additional energy and does not run again after saving schema 6 or newer. This is historical migration context, not the current save-version number; see [verification status](verification-status.md).

New construction is never automatically wired across gaps. Validation checks cable condition and terrain, priorities, per-bank charge, derived circuit membership/allocation, and energy accounting. The browser storage key and failed-load preservation remain unchanged.

## Evidence and remaining work

The foundational checkpoint passed **252 tests**, including 14 electrical tests: initial commissioning, gaps and diagonals, switches, split/join conservation, bank damage, charge/discharge limits, priorities and pauses, cable work beneath walls, empty construction, demolition losses, reachable cell loading, deterministic interrupted repairs, legacy migration and malformed state rejection. Atmosphere and production tests covered outages, suit use, stopped crops and recovery. This historical count does not verify later breaker changes; current results are in verification status.

Source syntax passed at that foundational checkpoint, which did not include browser checks of its electrical controls/overlay. Later utility increments have scoped browser evidence in verification status. Breaker browser interaction and art passed in schema36; current scoped evidence is indexed there.

Electrical equipment has operating wear and engineer service jobs; surface debris can damage cables and structures. See [maintenance and hazards](maintenance-and-hazards.md). [Fire and smoke](fire-and-smoke.md), room thermal systems, reactor heat and wet-cable heating are implemented as separate interacting systems. Physical branch breakers with wet-fault sensing are the active extension. Cable capacity, resistive losses, routed overload ratings, disposable fuses and automatic load controls remain unimplemented. Ordinary cables conduct at any positive condition. Wiring is confined to each local map; orbital construction and inter-site transmission remain outside this increment.
