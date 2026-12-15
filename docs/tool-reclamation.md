# Tool reclamation

The workshop can reclaim a physical tool into raw materials. Select a reclamation recipe in the existing workshop inspector, then choose a fixed number of batches or continuous production. Included in v0.1.15.

| Recipe | Supplied input | Recovered output | Work | Minimum production skill |
| --- | --- | --- | --- | --- |
| Reclaim an alloy tool | One alloy mining or engineering tool | One alloy | 16 | 0 |
| Reclaim a composite tool | One composite mining or engineering tool | One alloy and one component | 24 | 3 |
| Reclaim a Sunwire tool (local) | One Sunwire mining or engineering tool | One alloy and two components | 32 | 4 |
| Reclaim a Frostglass tool (local) | One Frostglass mining or engineering tool | One alloy and two components | 28 | 4 |

The two local recipes follow the [periodic chart](mineral-laws.md). Reclamation uses the standard 5–40 °C workshop range. The narrower curing windows apply to manufacture.

Reclamation permanently removes the supplied tool. Any valid quality or condition qualifies, including an intact tool. Continuous orders consume every matching tool that can be supplied. Use a limited batch order, workshop supply routes and depot withdrawal holds to control that supply. The later [exact-tool selection](item-reclamation.md) restricts one batch to a chosen identity. Stock-target orders are rejected.

Haulers select the actual matching material and identity from physical stores. A mismatched tool does not satisfy demand or become a substitute input. Depot holds, supply routes, crew access, capacity and ordinary production requirements still apply. Equipped tools and personal possessions are not pulled from their owners. Uncollected promises are distinct from carried goods and committed inputs.

Once a batch commits, its item and recipe remain owned by that batch. Selecting a different future recipe does not convert or discard it. Waiting inputs that no longer fit are retained or spilled through the existing physical rules; carried inputs use native rerouting. Dismantling returns the actual contents through existing storage spill behavior. Save/load retains these boundaries. Finished tools and recovered raw materials can share a retained workshop output buffer across recipe changes.

At completion the tool disappears from its physical owner and the declared raw output appears once. Reclamation allocates no replacement item ID, and quality or wear cannot increase its yield. Manufacture costs more material than reclamation returns; unrecovered material is not returned. This is a bounded recipe system, not a chemical or universal mass-recycling model.

The shared player/agent `production.recipe` action includes both recipes. `tool.reclaimed` records the consumed entity ID, operator, recipe, full original item metadata and recovered resources; the ordinary `production.batch.completed` event also fires. Existing observations and deltas expose the item removal and raw output. Recording remains optional and does not change simulation results.

Save99/observation33 introduce these recipes. Original saves older than99 reject the new recipe references and raw toolbench output before migration; a genuine schema98 endpoint continues with the same state apart from its version. Current saves validate exact committed item metadata, material and quantities. [Verification scopes](verification-status.md) distinguish focused synthetic boundaries from the paid colony lifecycle.

Individual [pickup holds](item-holds.md), [Move and hold](item-relocation.md) placement and [exact-tool reclamation](item-reclamation.md) now extend these controls. Bulk resource dumping, additional building salvage and other recycling chains remain future work. Reclamation alone does not establish sustained colony or outpost operation.
