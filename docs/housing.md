# Personal bunks and housing

Checkpoint119 extends personal housing to remote bases and upper floors. All 126 focused and affected checks pass. Housing connects physical sleep, room conditions, travel and personal memories.

## Assignment and use

Select a bunk at any base or floor, then open **Change assignment** in the hidden inspector. Choose a living crew member or **Communal**. Each person can own one bunk across all sites; each bunk has one owner at most. Assigning a new bunk releases the person's previous one. New colonies begin with communal bunks. Existing saved assignments are preserved.

Assignment does not move a body, change residence or flight membership, construct furniture, or supply food, water, air or warmth. The player and agent share `housing.assign {site, x, y, z?, crew}`; `crew: null` makes the bunk communal. An unsafe or damaged bunk may be assigned, but it cannot provide sleep until its ordinary conditions permit it.

Personal bunks stay reserved while owners work, receive medical care or travel. Other crew use communal bunks. Ownership and the temporary sleep claim are shown separately. Reassignment releases incompatible sleep claims without moving crew or changing carried supplies. Inspectors display the actual site and floor. Compartment counts distinguish present occupants from assigned bunk owners, including owners currently elsewhere; these counts do not assign settlement residence.

When exhausted, crew prefer their own safe, reachable local bunk, then communal bunks in ready quarters, then other communal bunks. A bunk at another site remains reserved; crew do not travel to it automatically. An unavailable local home does not prevent recovery: crew use another communal bunk or safe floor rest. Floor rest continues to 50 energy and bunk rest to 85. Breathing, temperature, hunger, hydration and medical emergencies retain their existing priorities.

A bunk with zero condition, unsafe air or temperature, an unreachable route, or a waste-storage designation cannot be used. Damage and temporary unsafe conditions retain ownership. Removing the bunk or the owner's death releases it. Splitting or merging rooms preserves the tile assignment and derives comfort from its current compartment.

Habitat readiness uses this same ownership rule when matching a distinct safe bunk to each proposed resident. It reports safe installed bunks separately from those the selected crew may use. Assignment itself remains separate from [settlement](staffed-orbital-outpost-design.md#readiness-measures-the-current-habitat).

## Personal consequences

Assignment alone grants no positive memory. Actually sleeping in one's own bunk produces a +4 memory, or +8 in ready living quarters. Quarters retain their existing faster rest. Losing a bunk produces −6; explicit reassignment or communal release produces −5; trying to rest with an obstructed local home produces −6. Existing memory cooldowns and expiry apply. Crew sleeping in a communal fallback finish that rest before reconsidering a repaired home.

## Saves and observations

Colony schema117 retains `crew.housing.bunk` as `{x,y,z}` or `null`. An optional `crew.housing.bunkSite` identifies an existing remote site; its absence means the surface. The field is omitted for communal or surface assignments. Migration preserves earlier surface assignments, current needs, inventories, job ownership and random state. Original schemas through116 reject injected remote-site fields before migration. Historical square-grid schemas1–39 remain unsupported by the hex colony.

Validation requires an actual bunk, a valid site and floor, a living owner, exclusive ownership and compatible sleep claims. Broken or temporarily unsafe bunks remain valid homes. Same coordinates at different sites or floors identify different bunks.

Observation52 includes the qualified assigned bunk, its current obstruction and comfort at its physical site. `housing.assignment.changed` records the crew, previous and next locations, and `assigned`, `reassigned`, `communal`, `removed` or `death` reason. These events describe ownership changes; they do not award training rewards. Recording is optional and does not change simulation results.

## Verification and remaining scope

Focused checks cover remote sleep, site/floor identity, reservation while away, replacement/removal, exact saves, genuine schema116 continuation, controls, recording and hidden-panel behavior. See [verification status](verification-status.md) for completed evidence and limitations.

Entire-room ownership, family bedrooms, ownership of other furniture and automatic allocation remain future work. Prepared safe-habitat checks do not establish ordinary paid base startup or sustained habitation. [Room comfort](room-comfort.md), [room purposes](room-designations.md), [possessions](possessions.md) and [crew behavior](crew-simulation.md) describe the connected systems.
