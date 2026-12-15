# Reclaim one exact tool

The workshop can select a particular tool of any supported material for one reclamation batch. In its existing inspector, open **Reclaim one exact tool**, choose the physical item and use **Reclaim this tool**. The list shows its identity, kind, material, quality, condition and location. Reclamation permanently consumes the chosen tool for the [existing fixed material return](tool-reclamation.md).

This replaces the workshop's future recipe and quantity with the matching reclamation recipe and one batch. A running batch must finish before a new exact selection can be installed. Other waiting inputs become physical loose items at the workshop; the selected input stays if it is already there. Workstation priority is preserved.

The pending selection restricts demand to that identity. It does not reserve public stock or create another inventory owner. Another native consumer can take the tool before pickup; the workshop then waits without substituting a different tool. Depot stock and dock imports use normal workshop hauling. Loose items and workshop output first need ordinary delivery to a depot. Supply routes, pickup holds, start conditions, power, capacity, operator skill, crew areas and normal access rules still apply.

Public held or already claimed tools cannot be newly selected. The target workshop's own waiting input can be selected even if it has a pickup hold: delivered input is already owned, and that hold governs future public pickups. Other machines' inputs, equipped tools, private cargo, job supplies and committed batches are not selectable.

**Cancel selected reclamation** stops the pending order and future batches. It preserves actual goods: a carrier can finish its already owned delivery or follow normal rerouting, and delivered input remains physical. Changing the future recipe or quantity also replaces the pending exact selection. Pausing the workstation retains it.

At commitment, the pending selection disappears and the ordinary production batch owns the exact tool. Its identity and recipe remain fixed through later future-order changes. Cancellation and pickup holds cannot undo that committed work. Completion uses the existing recipe's work, skill and yield, consumes the same item once and allocates no replacement identity.

Players and local agents use `item.reclaim {item,site,x,y,z?}` and `production.reclaim_cancel {site,x,y,z?}`; omitted `z` means floor zero. Save schema 102 adds optional `machine.reclaimItem` for pending demand. Older saves cannot introduce the field. Strict validation checks its owner, recipe, one-batch configuration and target identity while allowing a selected tool to become unavailable.

Observation schema 36 exposes detached tile `derived.itemReclamation`: requested or committed item, recipe, pending flag, actual stage, owner, carrier and blocked reason. `item_reclamation` labels changes. `production.reclamation.selected`, `cancelled` and `committed` preserve semantic transitions; `tool.reclaimed` records the actual consumed metadata and yield at completion. These records describe state and events, not training rewards.

Included in v0.1.15. [Verification scopes](verification-status.md) separate synthetic checks, paused browser actions and the paid ordinary colony lifecycle. Bulk resource dumping, broader recycling and sustained settlement operation remain open.
