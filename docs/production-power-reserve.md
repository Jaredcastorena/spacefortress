# Workshop battery reserves

Local checkpoint126 adds an optional battery reserve to powered, staffed workshops. Open a workshop’s inspector and expand **Battery reserve**. Set the percentage at which work should pause and a higher percentage at which it should resume. The suggested thresholds are 20% and 60%; configuration is opt-in.

Only usable battery banks connected to that workshop count. Cables, breakers, fuses and power risers determine the actual circuit. Disconnected banks, destroyed banks, batteries at another site, stored power cells and potential solar generation do not contribute. Capacity is 120 per usable bank. The panel shows actual charge, capacity and the current holding state.

At or below the pause threshold, the workshop stops drawing operating power and stops work. At or above the resume threshold, the reserve allows work again. Between thresholds it retains the previous decision. A configured workshop with no connected usable battery holds. A new configuration in the middle band starts running; editing an existing configuration in that band retains its decision.

The reserve preserves the manual production switch, recipe, order, delivered inputs and any ingredients already committed to a batch. Paid work resumes from its existing progress. Input deliveries may continue while work is held. Removing the reserve does not change the manual switch or return ingredients. Ordinary material, staffing, atmosphere and temperature requirements still apply when the reserve permits work. Existing material start conditions remain separate.

Decisions use stored charge once at the start of each native tick, just before electrical allocation. Charging or discharge during that tick affects the following decision. The displayed charge can therefore have crossed a threshold while the saved decision still reflects the start of the tick. Applying thresholds assesses the current charge immediately without transferring energy. Opening the inspector or saving/loading does not reassess the decision.

Life support, pumps, climate equipment and other utility controls are excluded. This feature does not guarantee emergency power: all existing generation, allocation, faults and other consumers continue through the same electrical simulation. Colonies without a configured reserve keep their previous behavior.

## Shared controls and persistence

- `production.power_reserve {site,x,y,z?,pauseAt,resumeAt}` configures integer thresholds with `0 <= pauseAt < resumeAt <= 100`.
- `production.power_reserve.clear {site,x,y,z?}` removes the policy. Omitted `z` means the landing deck.
- Save122 retains the optional machine record `{schema:1,pauseAt,resumeAt,holding}`. Earlier saves receive no default policy and reject future reserve fields before migration. The saved latch is retained exactly.
- Observation59 exposes detached `derived.productionPowerReserve` on configured machines and labels policy/assessment changes `production_power_reserve`. Shared definitions expose the thresholds and defaults.
- `production.power_reserve.configured`, `.removed` and `.changed` carry the actual circuit measurement and before/after policy. Autonomous decisions run inside the native tick; recordings do not create an additional replayable player action for them.

## Verification scope

All **143 distinct cases pass: 40 new and 103 affected**, across fifteen files. Coverage includes actual topology and isolation, upper-floor power risers, inclusive thresholds and hysteresis, strict ownership and genuine schema121 continuation, folded controls, shared actions, semantic records and replay.

The native supplied-input scenario completed one refinery batch at tick45, within its fixed120tick cap. Four low-charge holds preserved paid work, physical resource accounting and exact save continuation. A separate two-tick recording check, after seven native charging ticks, verifies pre-transfer decisions and a saved latch whose displayed charge has already crossed its resume threshold.

Initial test failures concerned synthetic charge that did not balance its energy ledger and two negative inputs rejected by earlier machine or thermal ownership checks. The tests now use actual native charging and those exact earlier errors while retaining direct reserve-validator rejection. Runtime and admission rules were unchanged. The successful45tick journey was not repeated.

This scope does not establish fresh resource acquisition, sustained settlement or general programmable automation. [Verification status](verification-status.md) tracks those boundaries.
