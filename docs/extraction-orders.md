# Repeat extraction orders

The local development build adds persistent mining orders at one cell. Open the tile inspector's **Repeat extraction** section and choose a number of remaining batches or **Exhaust current source**. Local checkpoint131 also adds [**For construction**](construction-extraction.md) for selected ore sources, waiting when pending building demand is already covered. Local checkpoint132 adds [**Usable stock target**](extraction-stock.md) for selected ore/ice sources above held and reserved quantities. The ordinary single Dig command still works.

Crew perform each batch through the existing mining jobs, routes, needs and work rules. Extracted materials become real ground piles for hauling. An order does not reserve output, grant resources or skip travel. The same system applies to installed home and remote sites and floors; local work must still be allowed at that destination.

## Counts and stopping

A batch is one completed extraction, rather than one resource unit. A normal ice batch yields up to six ice; an impact-ore batch yields up to three ore. Terrain and salvage use their existing yields. Only successful extraction changes the order's completed count.

Count includes a batch already associated with the order. Reconfiguring replaces the remaining request while retaining the lifetime completed count. Exhaust snapshots the current source's finite batch limit; later impacts do not extend that request indefinitely.

The order remembers the selected source and resource kind. It stops when that source runs out or changes. Depleting an ore deposit never silently switches the order to digging the rock beneath it. Reconfigure explicitly to select a replacement source. Existing unrelated manual mining jobs are not adopted or counted.

## Pause, priority and cancellation

- Pausing stops future scheduling. An active batch continues.
- Removing the repeat order leaves any active ordinary mining job intact.
- Cancelling its associated mining job manually pauses repeat scheduling without consuming a batch.
- Automatic invalidation consumes no count. It may retry only while the original source still matches.
- Low, Normal and High priority apply to future jobs. [Matching stock targets](extraction-stock.md#prioritize-one-seam) also use priority to choose which source gets the next job. Editing an order preserves the priority and progress of work already underway.

Orders wait when work cannot be admitted. They do not require depot space merely to produce a loose pile. Scheduling rotates orders, gives matching stock sources their priority within that rotation, attempts at most four orders per tick, and respects the existing 2,000-job ceiling. A colony can retain up to 256 target orders.

## Select an area

In Extract mode, open the collapsed **Area extraction** controls. Choose a resource filter, count or exhaust mode, and future-job priority. Hold Shift while dragging with the primary pointer, or enable area selection for mouse and touch use. The preview follows actual hex cells on the selected floor. Ordinary dragging still pans when area selection is off; right and middle dragging pan as well.

A rectangle is a snapshot of its current matching sources. Count applies to each new target. Existing target orders are kept exactly as they are, including their pause state, progress and priority; edit those through the tile inspector. The preview distinguishes new and kept targets. Release to apply once, or press Escape to cancel. Changing the site, floor, mode or loaded colony cancels an unfinished selection.

The entire request is checked before any order is created. Invalid bounds, an empty match, more than 4,096 selected cells or insufficient room in the 256-order registry reject the whole request. Orders are created in row/column order, independent of drag direction. The command creates ordinary per-target orders; there is no additional persistent area owner.

## Shared controls and continuity

`extraction.configure` accepts `site`, `x`, `y`, `mode`, optional `count`, optional `priority` and optional `z`. Count mode requires 1–1,000 batches; exhaust mode omits count. Native priority values are 1, 3 and 5. `extraction.enable` accepts an order ID and boolean `enabled`; `extraction.remove` accepts an order ID. The inspector and agent controls use these same actions.

Save106 stores an optional registry of exact order records and one-way references to ordinary mine jobs. Saves through105 reject this newer state before migration; migration leaves an absent registry absent. Existing job cargo and physical inventories remain their authoritative owners.

Observation40 introduced detached `extraction_order` entities, a colony ID index and links from their target tiles and active jobs. Typed `extraction_orders` changes and configured, enabled, removed, scheduled, completed, cancelled and stopped events mark transitions. These are observations, not training rewards or proven causal explanations.

The shared `extraction.area` action accepts `site`, exact `{x,y}` corners `from` and `to`, and optional `mode`, `count`, `priority`, `z` and `kind`. Defaults are exhaust, normal priority, floor zero and all sources. Filters are all, ice, ore, rock, salvage and volatile. It returns created and kept order IDs, ignored-cell count and new requested batch count. Observation41 identifies this action and its `extraction.area.configured` summary event; ordinary per-order events remain. Area designation retains the save106 format.

## Scope

Rectangular designation uses the per-cell system. Freehand brush designation remains planned. It supports the [external-planet base-building loop](../ROADMAP.md#external-planet-development-and-base-building); the complete ordinary survey, gather, process, build, export and sustained-habitation journey remains open. See [verification status](verification-status.md) for completed checks and limitations.
