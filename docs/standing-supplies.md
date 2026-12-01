# Standing supply orders

Set a target stock for an existing remote destination and the colony can arrange repeated [supply runs](supply-runs.md). Each trip still needs physical cargo, selected crew, route fuel, boarding, unloading and a return home. Orders share the single shuttle.

## Configure an order

Expand **Standing supply orders** in the freight inspector. Choose a destination and explicit crew, then enter resource targets, home reserves and a check interval. There can be one standing order per destination. Editing an order changes future trips; its current trip keeps the original passengers and manifest.

Targets count uncommitted supplies in destination depots, dock imports and loose piles, plus physical deliveries already committed to that destination. Ordinary parcels heading into local storage count once. Supplies reserved for construction or production, personal food, service stores, unmined deposits and unfinished production do not count toward the target. These are site-wide quantities; local workers still need usable paths to collect them.

Before dispatch, the order checks reachable home supplies, subtracts your home reserves and the shuttle's normal departure needs, then packs the remaining target deficit into the available hold. Automatic dispatch also waits until all currently missing departure service supplies are reachable, even when those resources are absent from the delivery manifest. Larger targets can require several shipments. Packing prioritizes air, food, water and medicine, followed by fuel, components, alloy, ice, ore, cells, tools, keepsakes, waste and fertilizer. Tools and keepsakes travel as whole objects.

Home reserves protect quantities at dispatch. Later meals, production, spoilage and changing suit needs continue normally. A displayed quantity does not promise that food will remain fresh for the whole journey.

## Waiting and taking control

An occupied shuttle leaves other orders pending. Due orders are considered by their next check time and then their creation ID. An unsuccessful assessment waits for its configured interval before trying again. A completed trip also waits that interval before its next assessment. Unavailable crew, a closed route, insufficient exportable stock or a damaged terminal remain visible blockers.

Pausing an order prevents future dispatches while its current trip continues. Removing an order also lets the current trip finish through its ordinary controls. To stop that trip's automation, use **Stop automation** on the supply run; its physical work and travel remain available for manual recovery.

If an owned trip is interrupted or cancelled, the standing order disables itself. Re-enable it explicitly after addressing the cause. Completion counts advance only when the actual supply run confirms delivery and the selected living crew return home.

## Persistence and agent controls

Development save91 adds an optional `supplyPolicies` registry. Existing saves gain no invented schedules. Observation25 exposes detached stock previews, blockers and order outcomes. Shared actions are `supply.policy.configure`, `supply.policy.enable` and `supply.policy.remove`; the agent definitions expose the same resource packing order used by the simulation.

Typed records distinguish configuration, assessments and actual trip outcomes. Historical save validation checks identity, chronology and ownership consistency. It is not an authenticated external event log.

Standing orders do not establish self-sufficient settlements or add more ships. See [verification status](verification-status.md) for the measured scope.
