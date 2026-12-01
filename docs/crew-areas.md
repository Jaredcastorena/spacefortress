# Work areas and shelter orders

Local development save94 and observation/recording28 add named crew areas. Open **Areas** in the Crew drawer, create an area at the current site, and add or erase hex cells. You can include the selected compartment or designate cells on several installed floors. The overlay shows the selected area's cells on the displayed floor. Painting designates locations; it does not construct or seal them. Room additions capture the compartment's present cells rather than following later wall changes automatically.

In a crew member's **Work & shelter** panel, choose a work area, a shelter area, or leave either unassigned. These assignments have different purposes.

## Work destinations

A work area limits the destinations of routine jobs and new hauling pickups. A miner's work target must belong to the area; a hauler's delivery destination must belong to it. Expedition salvage uses its actual dock destination. Workers may collect supplies and walk outside the designated cells, so a workshop area can draw materials from a depot elsewhere. Existing routes, doors and airlocks keep their normal rules.

Treatment, bedside feeding, hygiene and fire-suppression jobs bypass this work restriction. Personal recovery, rescue, travel and access to supplies also retain their existing behavior. An assigned work area at another site excludes routine work until the assignment changes. An empty work area admits no routine destinations.

Changing an area releases affected uncollected pickups and safely releases workers from disallowed jobs. The jobs, reserved materials and partly worked production batches remain. Cargo already being carried keeps its original delivery and recovery rules.

## Traffic preferences

Development save95 adds **Traffic preference** to the same area editor. **Preferred** encourages crew to use the designated cells; **Avoid** encourages a detour. **Normal** removes that area's influence. These preferences affect crew-directed routes at the area's site, including handlers escorting livestock, independently of work and shelter assignments. Animals wandering on their own keep their existing routing.

Route selection counts entry into a normal cell as 1, a preferred cell as 0.5, and an avoided cell as 4. Overlapping Avoid areas take precedence over Preferred areas; Normal areas add no preference. The planner chooses the lowest total score, so an avoided cell can still be used when it is the only route or the best available choice. An empty traffic area has no effect. Painting, clearing or removing an area affects subsequent route planning.

Preferences do not change walking speed, oxygen use or physical cargo ownership. Walls, fire, closed doors and missing stair links still prevent access. Airlock requests, chamber boundaries and door permits remain authoritative during a crossing. Crew still walk each actual step, and return-flight estimates count the chosen route's physical length rather than treating a preferred detour as faster travel. A marked route is not a guarantee of safety or enough supplies to traverse it.

## Emergency shelter

Call individual crew or an area's assigned crew to shelter. The call is a persistent order: crew must physically walk to a designated cell that is currently passable, not burning, breathable and thermally safe. A missing safe cell or blocked route remains visible as a pending problem. Arrival describes current conditions, not how long the shelter will remain habitable.

An emergency call stops new work assignments. Already-assigned treatment, feeding, hygiene and fire-suppression jobs can finish. Active airlock crossings, rescue, patient care, personal survival needs and native boarding retain priority. Calls for people at another site or in transit are deferred; they do not create a flight or move a body between sites.

Ordinary cargo is physically set down before shelter movement. A job parcel remains reserved to that job at the carrier's actual cell; other cargo becomes a real local pile. Food ages, item identities and packaged heat remain with the goods. This allows sheltering even when the original delivery route is blocked. Cancelling the call restores ordinary work admission under the crew's work-area assignment.

Holding crew continue to breathe and consume their normal finite supplies. They may leave for necessary recovery or care and return when able. If designated cells become unsafe, the order remains active and its diagnostics report the problem. Removing an area explicitly clears its assignments and corresponding shelter calls while preserving physical work and cargo.

## Shared controls and persistence

Actions are `area.create`, `area.rename`, `area.paint`, `area.room`, `area.remove`, `crew.areas` and `crew.shelter`. Save95 adds `area.traffic` with `{area,traffic}`, where traffic is `normal`, `prefer` or `avoid`. Painting accepts up to 128 explicit `{x,y,z}` cells per action. A site-bound area has a stable `area-N` ID and at most 4096 cells; the colony supports 32 areas. Names contain 1–40 characters. Shelter calls accept up to 64 distinct living crew, and every selected crew member must have a shelter assignment before a group call succeeds.

Optional root `crewAreas` stores the registry; optional crew `areaPolicy` stores work/shelter references, the outstanding call and its last handled phase/reason. Older saves acquire neither invented areas nor assignments. Observations expose each area once as a `crew_area` entity, with an ID index on the colony and detached crew assignment/shelter diagnostics. The `crew_areas` system label and named configuration, released-work, set-down and shelter-transition events support recording and reconstruction.

Save95 allows an optional `traffic` field on each area; older absent fields stay absent. Observation29 exposes affected tiles' detached `derived.crewTraffic` as `{policy,cost,areaIds}`, including all contributing non-normal areas in registry order. Tile changes use the `crew_traffic` system label; `crew.area.traffic_changed` records actual configuration changes. A route plan's `cost` retains its physical walking/crossing allowance; `trafficCost` is the separate preference score when traffic is configured. [Verification scope](verification-status.md).
