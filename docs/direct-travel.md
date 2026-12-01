# Direct travel between remote sites

Development save87 adds supplied flights from one known remote dock to another. The collapsed **Direct travel** panel uses the selected return passengers. It previews fuel, food, suit air, the retained home-return reserve and any first-landing kit. The same command is available to local agents as `expedition.onward({site})`.

Crew walk to the source dock before departure. Readiness is checked again when everyone boards. Service stores pay first; physically loaded freight covers shortages. Departure consumes one food per passenger, finite route fuel and the breathing mix needed to refill their suits. Oxygen retains the supplied gas temperature. The target's home-return fuel and any landing kit stay aboard. Nearby stock must be loaded through ordinary freight jobs before it can fund a flight.

The route uses the two destinations' canonical home legs. On the same planet, base travel time is the rounded-up average and fuel is one quarter of the sum. Across planets, travel time is the sum and fuel is half the sum. The installed fit modifies travel time and half its fuel adjustment applies to the single leg; fuel costs at least one unit. These are game balance rules, not orbital mechanics.

Existing destination crew limits, solar unlock and comet windows apply. Visitors left at the source need an existing residence assignment. Site maps, resident work, cargo and unloaded stock persist. First visits to prepared sectors consume the existing six-alloy/two-component landing kit. Direct travel does not discover or generate additional destinations.

**Resume field work** cancels a pending plan without spending its travel supplies. **Recall** switches a pending plan to home boarding, or spends the reserved home fuel to turn a flight home. A destination dock that becomes unusable in flight holds arrival at one remaining tick; recall remains available. Arrival does not place crew on a destroyed, blocked or burning dock.

The optional `mission.onward = {from, to}` exists only while boarding or outbound. Boarding retains the source in `mission.site`; outbound names the target. Arrival and home recall remove the plan. Older valid saves keep their existing missions and inventories. Observation21 exposes destination readiness and active route metadata; named planned, departed, arrived and cancelled events identify the route. Departure records include consumed resources, freight moved to service stores, suit refill heat and the retained reserve.

This checkpoint covers bounded travel and persistence. Sustained settlement endurance, broader discovery/history and detailed propulsion remain separate work. See [verification status](verification-status.md) for the tested scope.
