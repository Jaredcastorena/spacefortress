# Planetary daylight

New frontier planets have their own deterministic day/night schedules. Solar arrays and light-dependent surface plants follow the destination's local daylight. All sites and surveyed sectors belonging to one planet share its schedule, so changing the view or travelling cannot reset the clock.

The home planet keeps its original **300-tick cycle**, with **220 daylight ticks** and **80 night ticks**. Existing saved colonies retain that same shared timing at every destination. Loading an older colony does not shift its power cycle or its plants' growing hours.

## Generation and growth

A new frontier planet's full cycle lasts **240, 360, 480 or 600 ticks**. Daylight occupies **50%, 60% or 75%** of the cycle. Its phase offset is determined by the world seed and planet identity. These values remain stable through saving, loading and returning to the planet, without using colony randomness.

Solar generation still requires an intact panel and a clear overhead path. Cables, circuit allocation, batteries and power priorities retain their ordinary rules. A bright planet can generate power while another planet is dark. Night does not grant stored energy or bypass a depleted bank.

Sunberries on natural planetary surfaces use the same local daylight. Temperature, shade, maturity and finite cultivated-bed moisture still control growth. Fungal caps and lichen retain their existing light-independent rules. An orbital wreck does not become a suitable sunberry habitat merely because its solar arrays receive light.

This is a shared planetary lighting schedule. Orbital sites use their parent planet's schedule; individual orbital eclipses and seasonal day-length variation remain outside this lighting system. [Seasonal temperatures](planet-seasons.md) use the same local rotation boundaries without changing daylight. Local checkpoint125 adds [surface temperatures](planet-climate.md) driven by this cycle for new colonies. Earlier saves retain their original environmental temperature rules.

## Inspecting the cycle

The map's environment strip shows the selected site's daylight and ticks until sunrise or sunset. Expand **Planet daylight cycle** in the existing site or planet details to see the full period and daylight/night durations. Natural planetary maps receive their night shading from the same status. Orbital map appearance remains unchanged.

## Saves and agent observations

Save schema **120** introduced calendar schema1 and its mode. Schema121 also admits calendar schema2, which adds local surface temperatures without changing the lighting profiles. New region3 colonies use planetary timing; older saved colonies and older region generations retain legacy timing. The versioned profile algorithm is deterministic. Migration changes the calendar metadata without granting resources, changing physical inventories or advancing the random sequence.

Observation/recording **57** exposes each site's local phase, daylight, next transition and remaining ticks. The shared definitions describe the cycle policy. Named `environment.daylight.changed` events identify each loaded site's actual transition and parent planet. Queries emit no events and change no simulation state; recorded and unrecorded play use the same rules.

## Verification scope

Checkpoint124 passes **96 distinct focused and affected cases: 35 new and 61 existing**. Four fixture/oracle corrections and one projection guard check required no runtime changes during verification.

Focused checks cover deterministic profiles, exact dawn/dusk boundaries, shared sector timing, solar allocation and finite battery charging, overhead shade, finite cultivated water, current saves and genuine schema119 continuation. An unmodified seed13 colony reaches a frontier sunset at tick1; a two-tick native check verifies transition events, saved continuation and shared-action replay without changing clocks, supplies or map contents.

These checks establish the daylight system's interactions. They do not establish sustained settlement or a complete orbital climate model. See [verification status](verification-status.md) for the recorded test scope.
