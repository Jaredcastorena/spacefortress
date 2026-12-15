# Supply runs

The development build adds a supply order that loads a manifest at home, delivers it to an existing remote dock and brings the selected crew home. It uses the same freight jobs, departure supplies, walking, travel and return rules as manual expeditions.

## Giving an order

Open the freight inspector and expand **Supply run**. Choose a destination, explicit crew and positive resource quantities. The shuttle must be idle at home, the destination must already have a usable dock, and the manifest must fit the available hold. The normal expedition crew rules still apply.

Workers reserve and carry the requested cargo into the hold. Departure separately loads finite service fuel, food and breathing mix. Freight is not a substitute for those service stores. The crew physically board, travel, unload the requested cargo and board again for the return journey. The order reports its current stage and any blocker.

Delivery is confirmed by completion of that order's unloading job. Cargo disappearing from the hold does not prove delivery: it may be reserved, carried or spoiled. Likewise, an absent mission does not prove a successful return. Completion requires the original selected crew to return home alive after confirmed delivery.

## Construction stops

Set **Construction stop (ticks)** to a whole number from 1 to 240 to give a crew time to build after handling freight. Leave it at **0** for the usual immediate return. The clock starts when unloading finishes, or after loading the return cargo on a pickup or two-way trip. The crew skip the stop unless there is a ready plan, a paid build job or a [priority air delivery](gas-networks.md#priority-delivery) they can make.

During the stop, open **Supply run** to see the time left, recall tick, ready plans and active build jobs. The usual work rules decide who can build. The crew can work on any eligible local build. They still have to carry the materials, and other duties can take priority. No work or supplies are reserved by the timer.

A priority delivery can use the stop on its own. The report names the crew member, tank, amount remaining and whether the worker is ready, collecting mix or delivering it. Only an eligible pickup or an active shipment by the visiting crew counts. For example, if a 12-unit shipment finishes and the dock has no more air, a larger request stays on the tank for later. It cannot keep the crew there waiting for more stock.

The crew start heading home as soon as the work clears or the timer runs out. Boarding and travel take additional time. Safety and manual recalls still apply. If recall leaves the site without workers, unfinished jobs can be cancelled. Normal refund and carried-material rules apply. A plan consumed by a paid job must be placed again if the job is cancelled.

For a [standing order](standing-supplies.md#building-during-a-visit), configure material delivery and time to build separately. A completed supply run confirms the shipment and return. Check the finished structure or the job completion event to confirm the build.

After the crew leave, open [Destination power](power-networks.md#destination-power) in the latest trip or its standing order. The readings follow the current equipment, including later outages and repairs.

## Optional return cargo

Checkpoint116 adds a collapsed **Return cargo · optional** editor. Specify goods to collect at the destination after the outward delivery. Leaving this manifest empty keeps the original delivery-only trip.

The crew unload the outward shipment, reserve and physically load the requested local goods, board for home, then unload the return shipment through a new home freight job. The order completes only after that final unloading. The panel distinguishes delivery at the destination, return loading, crew arrival and delivery at home.

Each manifest must fit its own leg of the trip; their combined quantity need not fit at once. The return request does not reserve remote supplies in advance. It can use reachable local depots, dock imports and loose piles under the normal holds and hauling claims. Missing stock, access or hold space appears as a blocker. The order does not create resources or commission production. A safety recall can interrupt collection to bring the crew home.

This connects remote gathering and production to home logistics using the existing freight system. [Standing supply orders](standing-supplies.md#collect-surplus-for-home) can also select return goods from actual surplus above a protected remote minimum.

## Pickup-only trips

Checkpoint117 lets a crew collect remote goods without sending an outward shipment. Leave the delivery manifest empty, add the goods to **Return cargo**, select the destination and crew, then choose **Start pickup trip**. At least one positive return quantity is required.

The trip begins with ordinary paid departure preparation. Fuel, food, breathing supplies, boarding and travel retain their existing rules. On arrival, crew reserve and load the requested local goods, then return and physically unload at home. Goods must actually exist and remain usable at the destination. The trip can wait for missing stock, but the normal survival recall can interrupt it; it does not commission production or guarantee an indefinite stay.

Pickup arrival has its own confirmation. The trip never records an outward cargo loading or delivery that did not happen. Its final completion still requires the selected crew home alive and the requested return cargo unloaded there.

Automatic salvage collection and an explicit freight manifest are separate orders sharing the same hold. Use the existing cargo acceptance controls to leave a resource for explicit freight collection if needed. Carried shipments and reservations retain their current owners.

An optional `returnReserve` can protect remote quantities before return loading starts. Standing surplus orders attach this frozen minimum automatically. The controller checks it against current reachable stock immediately before native reservation. Existing reserved jobs keep their cargo; later consumption may still change the remaining local stock.

## Interruption and manual control

**Stop automation** leaves existing jobs, cargo and travel in their current physical state. Use the ordinary freight and expedition controls to finish, cancel or recover them. Successful manual travel or freight commands release the order's control of the trip. Rejected manual commands do not cancel it.

Missing crew, cancelled freight, spoiled cargo, unexpected travel and a safety recall can interrupt the order. A completed delivery remains recorded even if the return later fails. The controller neither replaces passengers nor grants supplies, repairs, healing or movement.

## Saves and agent actions

Save90 adds an optional `supplyRun` record. Older colonies acquire no invented orders or delivery history. It records the latest order and its timestamps; starting another order replaces that record. It is not an inventory and cannot create or reserve goods by itself.

Player and local agents share `supply.start({site, crewIds, items, returnItems?, returnReserve?, buildWait?})` and `supply.cancel({})`. Observation24 introduced the record and detached `colony.derived.supplyRun` diagnostics. Observation49 adds the optional return manifest, its proofs and the named `supply.return_loaded` event. Observation51 includes the optional frozen return reserve. Typed supply transitions identify the order, destination and crew independently of optional training recording.

Save114 admits `returnFreight: {items, loadedAt, deliveredAt}` and the `loading_return` and `unloading_home` phases. Older saves keep their existing orders without invented return intent. Return cargo is still owned by the native inventories, hauling jobs and crew; the order stores only the request and completion proofs. Original schemas through113 reject these newer fields before migration.

Save115 adds `pickupTrip: {arrivedAt}` only when `items` is empty and a positive `returnItems` manifest is supplied. Its outward `loadedAt` and `deliveredAt` remain null. Original schemas through114 reject pickup metadata before migration. Observation50 exposes the detached pickup proof and named `supply.pickup_arrived` event. Existing delivery-only and two-way orders retain their previous shape.

This is one delivery and return per run. [Standing supply orders](standing-supplies.md) now coordinate repeated trips toward stock targets. Fleets, extra terminals and sustained outpost habitation remain future work. See [verification status](verification-status.md) for the tested scope.
