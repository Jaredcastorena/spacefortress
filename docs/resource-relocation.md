# Move and hold bulk resources

The local development checkpoint extends deliberate placement to ordinary resources. At a depot, ground pile, dock import or completed producer output, open **Move and hold**, choose a resource and quantity, then select a destination on the same site. Installed floors are supported. Tools and keepsakes retain their existing [exact-item moves](item-relocation.md).

An order reserves real available stock. Native crew hauling carries it to the selected cell, using multiple trips when needed. Work areas, labor, crew needs, travel and route availability still apply. A blocked destination waits with the supplies held by their actual source reservation, carrier or job. Existing job priority and cancellation controls apply.

Arrival places the surviving supplies in the destination's ground pile and enables a pickup hold for that resource. The hold covers existing and future loose stock there and persists when the pile is empty. Release it to permit future crew pickups. Ground-pile holds also support tools and keepsakes; these resource-wide policies remain separate from individual item holds and depot withdrawal holds. They preserve incoming deliveries, already committed cargo, decay and wildlife feeding.

Food keeps its actual lots, recipe and freshness. Spoilage reduces what arrives; the order reports requested, delivered and lost quantities without replacing spoiled portions from unrelated stock. An order whose food is wholly lost cancels instead of reporting an empty delivery as success. Water, ice and packaged air retain their finite thermal metadata through each transfer.

Cancellation does not enable a destination hold. Compatible source inventories receive uncollected refunds where possible. A missing or incompatible source leaves the parcel physically at its source location; staged stock uses the normal cancellation spill rules. Carried stock stays with its carrier. Output refunds require an intact supported producer and remaining buffer capacity, including sanitation output.

The controls stay in the tile inspector. Escape or Cancel exits destination selection; changing sites clears it. Invalid destinations leave the selection available for correction. Changing the source state invalidates stale quantity choices. The job inspector exposes reserved, carried, staged and lost quantities.

## Shared actions and saves

Players and local agents use `resource.relocate {site,source,resource,amount,x,y,z?}`, where `source` contains `x`, `y`, optional `z`, and `kind` (`stock`, `drop`, `imports` or `output`). `pile.hold {site,x,y,z?,resource,enabled}` controls the ground-pile policy. Omitted floors mean zero. Internal production inputs, paid batches, carriers and other jobs are not public sources.

Colony schema103 adds `relocateResource` jobs and optional tile `pileHolds`; prior schemas cannot introduce either feature. Validation preserves actual parcel ownership, installed coordinates, counts and food losses. Region3 and the elements laboratory's schema3 are unchanged. Observation37 exposes job `derived.resourceRelocation`, tile source availability and pile policies. Typed `resource_relocation` and `pile_withdrawal_holds` changes accompany named order, pickup, staging, spoilage, completion, cancellation and policy events.

Focused checks, bounded native delivery/cancellation and the reconciled 3,046-pass regression gate are complete. This checkpoint has not been included in a new published release. The broader [external-planet base-building loop](../ROADMAP.md#external-planet-development-and-base-building), recycling and sustained settlement habitation remain separate unfinished milestones.
