# Seasonal planetary temperatures

Local checkpoint129 adds annual temperature cycles to new region 3 worlds. Each planet has a deterministic year made of local day/night rotations. Natural landing sites and surveyed surface sectors use that planet's seasonal temperature offset; orbital environments retain their fixed temperatures.

## The planetary year

The four quarters are **Warming**, **Warm**, **Cooling** and **Cold**. Frontier years last 8, 12, or 16 local rotations and have temperature amplitudes of 8, 12, 16, or 20 °C. Seeded profiles choose the year length, amplitude and starting rotation without consuming colony RNG. Home has a 16-rotation year, an 8 °C amplitude and starts at zero seasonal offset.

The offset follows a triangular annual curve and changes once per local rotation. It begins at zero, rises to the positive amplitude at the Warm quarter, falls through zero at Cooling, reaches the negative amplitude at Cold and returns toward zero. Values are rounded to 0.001 °C. Daily steps avoid continuous tiny temperature-change events while making the coming seasons predictable.

Existing daylight periods, daylight duration, solar output timing and crew work shifts are unchanged. The next season and the next daily temperature step have separate countdowns in the existing folded **Planet daylight cycle** panel. Planet seasons are shown as reference information in orbit; they do not replace an orbital site's fixed temperature.

## Physical consequences

On natural surfaces, the offset is added to the existing 8 °C daytime and −35 °C nighttime baseline. A tile's biome offset applies separately. For example, Home's warmest season has a 16 °C daytime baseline, while its coldest has a 0 °C daytime baseline before biome effects.

Rooms, gas pipes, liquid water and ice retain their actual stored energy. Existing heat exchange responds to the new exterior reservoir; a season boundary never sets an interior room directly to the exterior temperature. Freezing still removes sensible and latent heat gradually, and no weather water or resource refill is created.

Plants use their existing temperature, daylight, shade and moisture rules. Crew exposure and workstation temperature limits use the same measured environment. A warm season does not bypass a sealed room's heating needs, an unwatered bed or a stopped production chain.

## Saves and structured observations

Save 125 stores optional root `seasonCalendar: {schema:1,mode:'planetary'}` only for newly created region 3 worlds with planetary daylight schema 2. Older saves and new region 1/2 worlds retain their prior climates without acquiring the field. The loader rejects this new field in older schemas and validates its canonical owner and prerequisites before interpreting its climate.

Observation 62 adds site `derived.season`, `definitions.seasons` and the `planetary_seasons` change label. `environment.season.changed` records each actual quarter transition once per planet with stable planet identity and previous/next season IDs. Existing temperature events record actual exterior changes. Queries and loading emit no events or random draws; shared tick commands retain deterministic replay.

## Verification and limits

All 128 focused and affected cases pass, including 32 new seasonal cases. Calendar tests cover all four corners, seeded profiles, large ticks, daily cadence, planet/sector sharing and fixed orbital temperatures. Prepared physical fixtures isolate finite water freezing and native plant growth. A fresh generated seed 543 crosses a frontier quarter on its first ordinary tick; the bounded test reaches tick 2 within its 3-tick cap with exact save continuation and action replay.

Rain, storms, seasonal day-length variation, orbital eclipses and a radiative climate model remain future work. The short boundary test does not establish sustained settlement or annual colony endurance. [Verification status](verification-status.md) records the completed scope.
