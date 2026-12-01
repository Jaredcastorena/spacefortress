# Supply runs

The development build adds a supply order that loads a manifest at home, delivers it to an existing remote dock and brings the selected crew home. It uses the same freight jobs, departure supplies, walking, travel and return rules as manual expeditions.

## Giving an order

Open the freight inspector and expand **Supply run**. Choose a destination, explicit crew and positive resource quantities. The shuttle must be idle at home, the destination must already have a usable dock, and the manifest must fit the available hold. The normal expedition crew rules still apply.

Workers reserve and carry the requested cargo into the hold. Departure separately loads finite service fuel, food and breathing mix. Freight is not a substitute for those service stores. The crew physically board, travel, unload the requested cargo and board again for the return journey. The order reports its current stage and any blocker.

Delivery is confirmed by completion of that order's unloading job. Cargo disappearing from the hold does not prove delivery: it may be reserved, carried or spoiled. Likewise, an absent mission does not prove a successful return. Completion requires the original selected crew to return home alive after confirmed delivery.

## Interruption and manual control

**Stop automation** leaves existing jobs, cargo and travel in their current physical state. Use the ordinary freight and expedition controls to finish, cancel or recover them. Successful manual travel or freight commands release the order's control of the trip. Rejected manual commands do not cancel it.

Missing crew, cancelled freight, spoiled cargo, unexpected travel and a safety recall can interrupt the order. A completed delivery remains recorded even if the return later fails. The controller neither replaces passengers nor grants supplies, repairs, healing or movement.

## Saves and agent actions

Save90 adds an optional `supplyRun` record. Older colonies acquire no invented orders or delivery history. It records the latest order and its timestamps; starting another order replaces that record. It is not an inventory and cannot create or reserve goods by itself.

Player and local agents share `supply.start({site, crewIds, items})` and `supply.cancel({})`. Observation24 exposes the record and detached `colony.derived.supplyRun` diagnostics. Typed supply transitions identify the order, destination and crew independently of optional training recording.

This is one delivery and return per run. [Standing supply orders](standing-supplies.md) now coordinate repeated trips toward stock targets. Fleets, extra terminals and sustained outpost habitation remain future work. See [verification status](verification-status.md) for the tested scope.
