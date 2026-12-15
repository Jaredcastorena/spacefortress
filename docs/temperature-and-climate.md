# Temperature and climate control

Implemented locally, September 16, 2026. This is a game-scale habitat model; the constants are provisional balancing values.

Earlier extension: [colony reactors and exterior radiators](reactors.md) add fueled generation, core-to-room heat and manual overheat recovery in schema 31. Historical evidence below describes the earlier foundational release.

## Stored heat and room changes

A room stores heat in both its structure and its gas. Each floor cell contributes 20 units of heat capacity. Each dry gas unit adds 0.2, and each unit of water vapor adds 1. The simulation subtracts the vapor’s latent heat from the stored energy, divides by the combined capacity, then subtracts 273.15 to get °C. A room can still be cold when it has enough oxygen.

Splitting a room assigns each retained floor cell its previous share of heat. Merging rooms mixes those shares. New room cells enter at their local exterior temperature; cells removed from room volumes remove their share. The site ledger records this added/removed thermal mass. Room edits do not silently reset existing cells to a comfortable temperature.

The thermal ledger also records heat entering/leaving through boundaries, powered equipment heat, heating and cooling. Validation compares those flows with actual stored heat. Thermal and electrical ledgers describe different stages of the same system; do not add their totals together as if they were separate supplies.

## Heat sources and exchange

Intact bulkheads conduct slowly. Damaged hulls conduct faster, and open/broken doors exchange heat quickly. Open room edges exchange directly with the exterior. Internal exchanges subtract from one room and add to another. Transfer amounts are bounded to avoid overdrawing a room's heat.

Surface exterior temperature is 8 °C during daylight and −35 °C at night. The authored orbital sites have fixed thermal reference temperatures: wreck −60, comet −100 and solar region 90 °C. New procedural tiles add a bounded biome and latitude offset to that reference. Exterior crew and plants use the local reading, and exterior room boundaries use neighboring tile conditions. Existing maps without an offset retain their reference temperature. These are environmental gameplay values, not realistic vacuum air temperatures or an orbital physics model. See [procedural maps](procedural-maps.md).

Powered equipment other than climate units adds 0.35 thermal units per rated kW each tick to its compartment. Enabled idle machines retain their existing rated power demand and therefore still emit this heat. Unpowered or paused machinery does not. There is no free heat from disconnected equipment.

## Climate units

A climate unit costs **6 alloy and 1 component**, takes 10 construction work, and requires wired power. Its base load is **2 kW** while enabled, including at its target. It heats or cools its own compartment toward an integer target from −20 to 35 °C, at up to 12 thermal units per tick scaled by condition. The unit models heat transfer using game-scale coefficients.

The hidden inspector exposes the target, pause/resume, equipment status, temperature, exterior temperature, electrical priorities and existing maintenance controls. Pausing releases power demand immediately. Damage reduces output; loss of power stops control while room heat continues to exchange. Construction and repairs use the existing physically delivered supplies. New colonies do not receive a free climate unit.

## Heat boost

Select a climate unit and expand **Heat boost**. Choose **Use spare power for heating** to enable it for that unit. It starts off. The switch stays set if you pause climate control or lose power. The temperature target still controls when heating stops.

- **Heat needed for 5 °C** measures the current shortfall at the room’s present gas level. The number changes when the room loses heat or gains air. It disappears once the room reaches 5 °C.
- **Extra power preview** shows the allocation if the grid ran now and the maximum allowed by the unit’s condition. An intact unit can use up to 5 kW extra. Each kJ provides six game heat units, the same rate as normal heating. A full boost adds up to 30 heat units per tick on top of the usual 12.
- A boost requires a sealed compartment, a powered base unit and a target above the current temperature. Fire, damage, open hulls and competing loads can reduce or prevent it. Cooling always uses the ordinary rate.

The grid [allocates spare generation](power-networks.md#heating-a-compartment) only after other demands. For example, if three solar arrays produce 12 kW and the cabin draws 7 kW, the banks can charge at 5 kW. Once they fill, a cold cabin can use those 5 kW for extra heat. Different climate units in the same room share the remaining heating requirement, including units on separate circuits.

Check air and temperature separately. A warm room still needs breathable air, reliable night power and provisions for residents.

## Crew and production consequences

Crew accumulate signed thermal strain in breathable rooms outside 5–35 °C. The rate is 0.012 times degrees outside that range per tick; strain recovers by 0.8 per tick within range. Pressure suits use a wider −120 to 100 °C range when the atmosphere is unbreathable. Suit thermal regulation is currently abstract and does not consume a separate battery.

Strain reduces work rate. At magnitude 45, crew interrupt work and seek reachable breathable, temperate shelter; held cargo stays with them. Recovery finishes at magnitude 10 or less. A paid meal is finished before a temperature interruption so its portions are not discarded. Suit-air emergencies retain precedence. If no safe compartment is reachable, crew report that obstruction. Incapacitated patients still require rescue.

Above magnitude 70, exposure causes persistent heat/cold injuries through the existing medicine system. Ordinary health recovery cannot erase those injuries. Safe bunks, floor rest, medical cots, surface rescue destinations and downtime locations require suitable temperature. Strongly affected crew cannot launch an expedition or take a rescue assignment.

Hydroponics requires **10–35 °C** and medical synthesizers require **5–40 °C**. Out-of-range machines retain batch ingredients and progress and release their operator; work resumes when conditions recover. Other current recipes have no temperature gate. Habitat warnings report unsafe temperatures around bunks, farms or cots.

## Foundational save and verification history

Schema **16** migrates versions 1–15. Version-14 saves receive rooms at 20 °C, zero crew thermal strain and a matching initial heat ledger. Inventories, injuries, jobs, machinery progress and electrical charge are preserved. Current saves retain room heat, ledgers, climate settings, strain and temperature recovery intentions. Corrupt heat totals, controls and strain are rejected.

**252 tests pass**, including 17 thermal cases covering initialization, room splits/merges/removal, internal exchange, doors, hull damage, equipment heat, climate targets/pause, damaged/disconnected units, actual construction/demolition, crop interruption/recovery, cargo-preserving shelter movement, paid meals, persistent injuries, suit protection, unsafe cots, deterministic continuation, migration and malformed saves.

Isolated headless Firefox checked temperature readings, climate target edits surviving periodic refresh, pause/resume and power demand, saved settings, crew thermal strain and the construction option. Screenshots were inspected. This exposed inherited inspector scrolling when switching from machinery to a crew member; selection changes now reset the drawer to its heading. The scoped application log reported no runtime errors. No packages or game network calls were added.

## Scope at the original release

Medicine spoilage, item thermal inertia, insulation upgrades, thermal pipes, external radiators, fires, anatomy-specific thermoregulation, suit thermal batteries and generated climates remain unfinished. Food age and temperature-dependent preservation/spoilage are now implemented; see [food preservation](food-preservation.md). Room heat now changes total and oxygen pressure through the [shared room law](room-pressure.md). Heat changes refresh atmosphere readings before later consumers. [Gas-carried heat](gas-heat.md) now travels through rooms, pipes and tanks; local [water heat](water-heat.md) extends finite energy custody to floor water, pipes and reservoirs. Transit temperature remains abstract. The full conversion inventory remains active.
