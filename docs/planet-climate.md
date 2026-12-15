# Planetary surface temperatures

In new colonies, natural frontier landings and surveyed surface sectors use their planet's local daylight to set the outside temperature baseline: **8 °C by day** and **−35 °C at night**. Each tile's existing biome temperature offset still applies separately.

This connects surface conditions to [planetary daylight](planetary-daylight.md). A natural outcrop no longer inherits the constant −60 °C baseline of its orbital expedition classification. Solar power, surface growing hours and outside temperatures now agree about when that planet is experiencing night.

## Heat remains physical

The outside baseline is an external condition. A sunset does **not** reset room temperature or replace stored heat. Rooms exchange finite heat through their existing hull, doors, floors and other thermal connections. Powered climate equipment retains its normal demand, target, throughput and condition rules.

Water and ice, gas, crew exposure, flora and food preservation continue to use the existing thermal state. Changing daylight supplies no gas, water, fuel or battery charge. In particular, a warm day does not commission a habitat or make a cold compartment immediately safe.

Home keeps its original day/night timing. [Seasonal temperatures](planet-seasons.md) add a daily offset in new region3 worlds; worlds without that optional calendar retain the original baselines. Orbital wrecks and derelicts retain **−60 °C**, comet sites **−100 °C**, and the solar site **90 °C**. These are the game's existing environmental baselines; individual orbital eclipses, seasonal day-length variation, weather and a complete radiative climate model remain future work.

## New landings and existing colonies

A newly generated sector starts with the correct parent-planet climate at the current tick. Its initial heat and water state are accounted in its own fresh ledgers. It still contains no free habitat, installed power, gas reserve or delivered colony stock, and preparing it does not change the existing colony.

Existing saved colonies retain their original temperature behavior. This includes saves from the previous planetary-daylight build: their lighting may be local while their temperatures still use the older rules. Loading them neither changes their ambient reading nor recalculates their stored heat.

The existing folded **Planet daylight cycle** details explain the selected site's current baseline, whether it uses local or retained temperature rules, and the separate biome offsets. Orbital environments remain identified as fixed baselines.

## Saves and agent observations

Save schema **121** admits calendar schema **2** for new region3 colonies. Calendar schema **1** remains valid with its original temperature semantics. A schema120 save must still contain calendar schema1; earlier saves retain their existing migration to schema1 with legacy timing. The lighting profile algorithm itself is unchanged.

Observation/recording **58** exposes each site's climate model, baseline and day/night values alongside its actual thermal state. Named `environment.temperature.changed` events record actual ambient transitions. Read-only queries and validation emit no transitions and change no heat, supplies or RNG. Players and agents continue to use the same existing controls.

## Verification scope

Checkpoint125 passes **92 distinct focused and affected cases: 25 new and 67 existing**. One test correction for absent optional temperature offsets required no runtime change.

Focused checks cover local and legacy baselines, biome offsets, finite room heat exchange, thermal accounting, actual generated sunberries, detached sector initialization, current saves and genuine schema120 continuation. A new unmodified seed13 colony reaches a frontier sunset at tick1; two native ticks verify transition events, saved continuation and recorded/unrecorded action replay.

A prepared thermal fixture relocates a copy of the starting compartment to a canonical frontier identity to isolate heat exchange. It verifies that stored energy follows the ledger and room temperature changes gradually; it does not establish paid remote construction or sustained habitation. See [verification status](verification-status.md) for the completed scope.
