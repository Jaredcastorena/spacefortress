# Depot supply holds

Local development save98 and observation32 add optional resource holds to cargo depots. Open **Supply holds** in the existing depot inspector, select a resource and apply or release its hold. A hold stops future colony withdrawals of that resource from that depot. It does not remove stock, reduce storage capacity use, or prevent deliveries and refunds.

## Physical ownership

Holds apply to material still in the depot. A job pays when its materials are extracted into its source parcels; those parcels already belong to the job even if a worker has not fetched them yet. Later holds do not revoke that payment. Carried cargo, delivered machine inputs, committed batches, opened meals, equipped tools and personal keepsakes also retain their existing ownership and use.

An uncollected haul, tool request or keepsake target is a promise against depot stock. Applying a matching hold releases that promise. A mixed haul is released as a whole; new offers may select its unheld resources. Pickup independently rechecks the current hold, including saved claims. Active airlock or rescue service retains its custody until the usual boundary permits rechecking. A source hold applied after pickup does not stop the owned cargo's delivery.

Holds are colony policy, not sealed storage. Food still ages, wildlife can still steal it, and deliberate dismantling moves supplies through the normal spill behavior. The hold belongs to the depot and does not travel with those supplies.

## Shared consumers

The source rule applies to new construction and care payments, freight loading and expedition preparation, workshop input hauling, depot transfers, personal meals, suit refills, equipment collection, trap bait and direct anomaly expenses. Water already in tanks or pipes, air in a room or suit, and material already delivered to a machine remain separate owners.

Availability queries and production-start conditions exclude held source material. Conservation totals, depot capacity and physical make-to-stock counts retain it. This prevents a hold from creating an artificial shortage in the physical ledger or causing extra manufacturing solely because existing products are held. Standing-supply exportability uses the same reservation queries.

[Item sorting](depot-item-filters.md) and [food sorting](depot-food-filters.md) govern incoming deliveries. Holds independently govern future outgoing use. Holding tools does not block a matching manufactured tool from being delivered to that depot.

## Controls and saves

Players and local agents share `depot.hold`:

```json
{"site":"surface","x":8,"y":10,"z":0,"resource":"food","enabled":true}
```

Set `enabled` to false to release the resource. Optional `storage.withdrawalHolds` records distinct resource IDs; releasing the final hold removes the field. Save validation checks the original physical depot owner and rejects wrong-owner, old-schema, aliased, shadow or malformed fields before migration. Genuine schema97 food and item rules continue through migration unchanged apart from the version.

The detached `tile.derived.depotHolds` observation reports held resource IDs and their actual stored quantities, excluding incoming goods and already extracted reservations. Changes use `depot_withdrawal_holds`. Named events `depot.hold.changed` and `depot.hold.pickup_cancelled` expose configuration and promise release even within a single tick. See [verification status](verification-status.md) for evidence and limits.

This checkpoint provides resource holds per depot. Individual item forbidding, designated dumping and broader reclamation remain separate work.
