# Export supplies from a remote base

The local development build can load a chosen freight manifest at a remote dock. This connects local resource gathering and production to the existing shuttle transport system. A base can send selected supplies home or onward to another known dock.

While the shuttle is docked and the expedition is doing field work, open **Freight & local supplies → Prepare a freight manifest** in that site's inspector. Choose resources and amounts, then **Load manifest aboard**. The menus remain collapsed until opened. Editing a draft does not reserve or move anything.

The order reserves available local supplies, including goods delivered into that dock's imports. Crew must collect them, carry them to the actual dock and finish loading before they become onboard freight. Ground-pile, depot and individual-item pickup holds still apply to new withdrawals. Existing reservations and carried supplies retain their owners. Loading needs local workers and an available terminal; it cannot operate at another site's dock or while the ship is leaving.

Freight shares the existing finite hold with salvage and incoming cargo claims. Ordering, collection and completion retain the existing capacity checks. Food portions keep their identity and age; tools and keepsakes retain their physical identities; packaged water, ice and air retain their thermal contents. Cancelled work uses the existing refund, carried-cargo and physical spill rules.

Loaded freight stays aboard through travel. Unload it at the destination before its local builders or machines can use it. Flight fuel and breathing stores remain separate; loading a freight manifest does not bypass departure readiness. Direct onward travel waits for outstanding freight work. Recall uses the existing cancellation rules for unfinished terminal jobs. See [expedition logistics](expedition-logistics.md) and [direct travel](direct-travel.md).

An optional [return manifest on a supply run](supply-runs.md#optional-return-cargo) can coordinate this loading after an outward delivery, then bring the crew and selected cargo home for physical unloading. A [pickup-only trip](supply-runs.md#pickup-only-trips) can collect goods without sending an outward manifest.

## Shared controls and compatibility

Players and local agents use `freight.load {items, site?}`. The optional site identifies the current berth; omitting it preserves the previous home-loading command. The callable form is `loadFreight(state, items, site = 'surface')`. Invalid or stale requests reject without reserving supplies. The inspector passes its selected site explicitly.

Save104 permits remote `loadCargo` jobs. Earlier schemas reject that new meaning before migration; valid older shipments continue without replacement cargo or changed ownership. Observation38 retains the shared freight events, with source locations identifying the actual installed floor. Terminals remain on the ground floor.

This is an unreleased systems increment toward [external-planet development](../ROADMAP.md#external-planet-development-and-base-building). [Verification status](verification-status.md) distinguishes focused ownership checks and a bounded supplied loading run from the still-open fresh-colony base-building and sustained-habitation milestones.
