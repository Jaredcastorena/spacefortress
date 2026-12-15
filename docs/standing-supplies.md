# Standing supply orders

Set a target stock for an existing remote destination and the colony can arrange repeated [supply runs](supply-runs.md). Each trip still needs physical cargo, selected crew, route fuel, boarding, unloading and a return home. Orders share the single shuttle.

Try the [Relay K-07 challenge](relay-supply.md) for a standing order that needs two flights. The opening save includes the route and a battery construction job.

Home workshops can [prepare air, food and fuel](dispatch-production.md) for pending flights. Forecasts do not reserve cargo or start trips.

In the local build, workshops can keep [replenishing the current flight](dispatch-production.md#while-a-trip-is-loading) while it loads. Pausing or removing its standing order stops the workshop forecast. The crew keep working on the booked trip.

If habitat refills compete with flight air, use [Supply life support](workshop-supplies.md) to plan for both on a home atmosphere processor.

## Breathing mix

While an enabled standing order is loading at home or preparing to leave, open the shuttle’s **Freight & local supplies → Supply run → Breathing mix**.

- **Flight needs** includes the passengers’ suit refills. The target can grow before launch.
- **Aboard** and **Set aside for loading** count the ship’s service stores and the paid loading parcels. Freight has its own hold.
- **In reach now** counts supplies the terminal can draw after depot minimums, holds and claims. The crew still have to collect them.
- **Short now** is the amount the crew still need after counting those three sources.
- **Life support** separates air claimed or carried for home scrubbers from refills they still want. A refill warning estimates the shortage if those machines draw from the same reachable stock first. This estimate creates no claim.

In the [night launch](verification-status.md#launch-during-a-blackout), a hauler had already claimed six air for the scrubber. The display showed 14 still in reach and 11 needed for departure. The six had already been deducted.

## Protect home reserves from flight costs

By default **Keep at home** limits what goes into the cargo hold. The shuttle can still use those supplies for the flight itself. To make a route wait until it can pay for the flight and leave your minimum at home, open **Standing supply orders**, edit the destination and check **Protect home reserves from flight costs**. Apply your resource amounts and save the order.

For example, an alloy shipment needs ten air for the trip. If you want 155 air to stay home, the crew need 165 reachable air before booking. With 160 available, open **Current stock & next load** to see the five-unit shortage. An atmosphere processor on [Supply flights](dispatch-production.md) can produce the missing mix. In a [home colony check](verification-status.md#holding-air-back-for-home), the shuttle departed with 160 air still in the depot.

The check applies to outstanding flight costs on deliveries, pickups and two-way trips. It credits service supplies already aboard. It ignores reserves for resources the shuttle will leave untouched. Cargo still comes from the surplus after subtracting the reserve and flight needs.

This option only changes automatic booking. An existing trip continues when you edit the order. Other consumers can use stock later and suit refill needs can grow before launch. To replenish home supplies between trips, enable the separate setting below. To restrict withdrawals at a particular store, set a [depot minimum](depot-reserves.md).

## Replenish home reserves

In **Freight & local supplies → Standing supply orders**, edit a destination. Set **Keep at home** for water, breathing mix, food or fuel, apply each quantity, check **Replenish home reserves** and save the order. At home, set a farm, fuel synthesizer or atmosphere processor to **Supply flights**. For water, set an ice processor or reclaimer to [Supply workshops and flights](workshop-supplies.md#supply-workshops-and-flights). For a processor that also covers local scrubbers, choose **Supply life support**.

Open the workshop’s supply details to see **Home reserve target**. Even when the destination is full or the shuttle is away, participating workshops try to replace stock consumed at home. A producer still needs ingredients, power and a worker. Pausing the order removes its contribution. See [how workshops combine requests](dispatch-production.md#keeping-home-stock-available).

The option starts off. A minimum for exporting on this route and a production target both allow the colony to use supplies. To restrict withdrawals, set a [depot minimum](depot-reserves.md).

## Prepare next shipment

Open **Freight & local supplies → Standing supply orders**, select the destination and check **Prepare next shipment while away**. Save the order. Set a home workshop to **Supply flights**, or choose **Supply life support** on an atmosphere processor. The [workshop estimate](dispatch-production.md#prepare-the-next-shipment-while-away) updates during travel. The setting starts off.

A standing order for 25 breathing mix, two food, two water and one component needs more than one 18-unit hold. When the first flight carries 18 breathing mix, the next estimate covers the outstanding seven plus the other supplies. The [two-trip trial](verification-status.md#two-automatic-round-trips) shows how the crew delivered that balance.

The check interval still starts when the previous run finishes. Advance preparation grants no right to the next shuttle slot. A home reserve limits what the order can export at booking. The colony can use those supplies later.

## Configure an order

Expand **Standing supply orders** in the freight inspector. Choose a destination and explicit crew, then enter resource targets, home reserves and a check interval. There can be one standing order per destination. Editing an order changes future trips; its current trip keeps the original passengers and manifest.

Targets count uncommitted supplies in destination depots, dock imports, loose piles and [unrestricted finished output](construction-output.md), plus physical deliveries already committed to that destination. Ordinary parcels heading into local storage count once. Supplies reserved for construction or production, personal food, service stores, unmined deposits and unfinished production do not count toward the target. These are site-wide quantities; local workers still need usable paths to collect them.

Before dispatch, the order checks reachable home supplies, subtracts your home reserves and the shuttle's normal departure needs, then packs the remaining target deficit into the available hold. Automatic dispatch also waits until all currently missing departure service supplies are reachable, even when those resources are absent from the delivery manifest. Larger targets can require several shipments. Packing prioritizes air, food, water and medicine, followed by fuel, components, alloy, ice, ore, cells, tools, keepsakes, waste and fertilizer. Tools and keepsakes travel as whole objects.

Home reserves limit cargo at dispatch and can also cover flight costs when you enable [flight cost protection](#protect-home-reserves-from-flight-costs). Later meals, production, spoilage and changing suit needs continue normally. A displayed quantity does not promise that food will remain fresh for the whole journey.

## Building during a visit

**Include planned construction** adds pending material costs to the delivery target. **Construction stop (ticks)** gives the visiting crew time to use available supplies after freight work. You can use either setting alone. A stop cannot dispatch an empty shuttle just to send builders.

For example, add a floor plan after the first delivery, include construction costs and set a 36-tick stop. If the next trip carries the missing alloy, the crew can [build before returning](supply-runs.md#construction-stops). The clock belongs to the booked trip. Editing, pausing or removing the standing order leaves that trip’s duration unchanged. The next check interval still starts when the crew return.

A [priority tank delivery](gas-networks.md#priority-delivery) can also use the booked time, even without a pending build. Choose a positive air target for the destination if the shipment needs to bring breathing mix. Tank priority alone never dispatches a flight.

## Collect surplus for home

Checkpoint118 adds an optional collapsed return section to the same order. Set **Home stock targets** and quantities to **Keep at destination**. The scheduler can deliver, collect, or do both on one trip. Leave outward targets empty for automatic pickups; a positive home target still supplies the order's purpose.

Return estimates use actual stock reachable from the remote dock, respecting pickup holds and existing claims. Incoming goods, unmined deposits and promised production cannot fund a return load. At home, reachable uncommitted stock, physical deliveries into storage and actual inbound return cargo cover the home target without counting the same parcel twice. A planned, unreserved pickup is not inbound stock.

The protected remote minimum is the greater of your return reserve and the destination's normal target, including pending construction demand when enabled. These are overlapping minima: a reserve of 10 and a destination target of 8 protects 10; adding 5 of planned construction to that target protects 13. Each leg fits independently in the available hold; cargo already aboard still occupies space.

The selected quantities and protected minimum are frozen into the active trip. Before reserving return cargo, the controller checks current reachable supplies again. If local consumption has reduced the surplus, the trip waits with a visible reserve blocker. It does not silently reduce the manifest. A native survival recall can still interrupt it, and you can stop automation for manual control. Once cargo is reserved, its existing job keeps ownership; the reserve check does not subtract the shipment again.

This protects the withdrawal at admission. Later consumption and newly added construction plans remain independent. Editing the standing order changes future trips, including its return targets and reserve; it does not rewrite the active shipment.

## Wait for haulers

On a standing order, set **Wait for haulers (ticks)** to a whole number smaller than **Check every (ticks)**. Zero keeps the regular schedule. Use this option when a selected passenger is often in the middle of a delivery at check time.

If the selected passengers are ready apart from carrying cargo, the order can retry once. The first check must already have found a usable manifest and enough accessible departure supplies. The order reserves nothing. The crew can finish hauling and other orders can use the shuttle.

For example, with a 220-tick interval and a 12-tick wait, a blocked check at tick 221 gives the crew through tick 233. If the last passenger puts the cargo away at tick 224 and the shuttle is free, the order checks again immediately. It uses the original crew selection and recomputes the entire trip, including readiness, route, capacity, physical stock and reserves. If that retry fails or the window expires, the next regular check stays at tick 441.

A busy shuttle can delay the retry until the deadline. Pausing, editing or removing the order clears any pending retry. Existing bookings keep their passengers and cargo. See the [measured night shipment](verification-status.md#waiting-for-a-passenger-to-finish-hauling).

## Waiting and taking control

An occupied shuttle leaves other orders pending. Due orders are considered by their next check time and then their creation ID. By default, an unsuccessful assessment waits for its configured interval before trying again. A completed trip also waits that interval before its next assessment. Unavailable crew, a closed route, insufficient exportable stock or a damaged terminal remain visible blockers.

Pausing an order prevents future dispatches while its current trip continues. Removing an order also lets the current trip finish through its ordinary controls. To stop that trip's automation, use **Stop automation** on the supply run; its physical work and travel remain available for manual recovery.

If an owned trip is interrupted or cancelled, the standing order disables itself. Re-enable it explicitly after addressing the cause. Completion counts advance only when the actual supply run confirms its requested cargo transfers and the selected living crew are home. For pickup or two-way trips, crew arrival alone is insufficient: return cargo must be physically unloaded at home.

## Persistence and agent controls

Development save91 adds an optional `supplyPolicies` registry. Existing saves gain no invented schedules. Observation25 exposes detached stock previews, blockers and order outcomes. Shared actions are `supply.policy.configure`, `supply.policy.enable` and `supply.policy.remove`; the agent definitions expose the same resource packing order used by the simulation.

Save116 admits optional `returnPlan: {targets, reserve}` on a standing order, frozen `returnReserve` on its active run and `returnOutcome` on completed or interrupted trip history. Original schemas through 115 reject these fields before migration; old policies gain none of them. Observation51 exposes the return estimate, frozen reserve and distinct pickup, loading, crew-return and home-delivery proofs. `supply.policy.configure` accepts optional `returnPlan`; `supply.start` also accepts an optional `returnReserve` with its return manifest.

Typed records distinguish configuration, assessments and actual trip outcomes. Historical save validation checks identity, chronology and ownership consistency. It is not an authenticated external event log.

Standing orders do not establish self-sufficient settlements or add more ships. See [verification status](verification-status.md) for the measured scope.
