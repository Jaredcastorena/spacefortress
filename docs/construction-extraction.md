# Construction-driven ore extraction

Local checkpoint131 adds **For construction** to selected extraction orders. A finite ore source supplies the existing alloy/component construction chain when pending plans lack ore, then waits when physical stock or committed work covers the demand.

## Select sources and processors

Use the tile inspector's existing **Repeat extraction** section or the folded **Area extraction** controls. Construction mode accepts ore deposits, ore terrain and rock terrain. Area selection skips other source types and still applies the chosen resource filter. Existing selected orders retain their own settings.

Enable a refinery and choose its **Construction** production mode. Fabricators in that mode already add the alloy needed for missing components. Pending construction plans supply the target; this does not create processors or choose mining locations for you.

Construction mode snapshots the current source's finite workload, just like Exhaust. It does not extend that limit when a later impact replaces the source. Only completed native mining changes its counters. A whole final batch can leave useful surplus.

## Account for the whole chain

The budget reuses construction production demand, including available alloy/components, incoming cargo, factory output and committed production. It then calculates the additional ore needed by opted-in refineries.

Refinery input remains owned by its machine. Whole ready batches count first, followed by the cheapest fractional top-ups. Two separate refineries holding 0.5 ore each still need another 0.5 ore to complete one 1-ore batch; their buffers cannot be combined remotely. Ore backing a queued alloy batch is counted once. Paid batch ore is already represented by its promised alloy output.

Public depot/import stock, loose piles, machine output, usable deliveries, inbound ore and valid mining jobs cover the remaining requirement. Existing holds, depot reserves and other consumers' claims stay in force. Carried cargo replaces its former pickup intent; duplicate claims cannot invent ore. Deliveries must refill a destination's held minimum before their surplus counts as public stock.

Each new mining job becomes a finite promise before the scheduler considers another source. Selected sources therefore share one construction demand rather than each mining the full requirement. The budget is site-wide: it does not guarantee a route, an operator, compatible production links or immediate arrival.

## Waiting and active work

Orders wait while demand is covered or no enabled refinery uses construction mode. They retain their remaining count and can resume when demand changes. Once a mining job is admitted, changing or removing the plan does not erase that work. Existing pause, removal, manual cancellation, source-change and priority rules continue to apply.

The inspector shows required, available and missing ore. Player and agent commands share `extraction.configure` and `extraction.area` with `mode: "construction"` and no `count` argument. Save127 permits the new mode without adding fields or changing existing orders. Original older saves reject injected construction modes before migration.

Observation64 exposes one detached `site.derived.constructionExtraction` budget and a compact `extraction_order.derived.constructionDemand` summary. The `construction_extraction` and existing `extraction_orders` labels identify those changes. Scheduled construction-mode mining records the demand summary used at admission; ordinary job/completion events identify physical work.

## Verification boundary

The original checkpoint131 gate has 190 distinct focused and affected passes, including genuine schema126 continuation. Its prepared six-ore source and protected starter alloy initially reached mining at tick 15, refining at 63, floor payment at 75, pickup at 79 and first delivery at the fixed 80-tick cap. The floor was unfinished; that stop and its diagnostic repetition remain part of the recorded history.

Checkpoint133 adds [direct producer-output supplies](construction-output.md). With the same case setup, endpoint assertions and 80-tick cap, the builder can reserve finished refinery output directly. The floor now completes at tick 73. Three ore remain unmined, one refinery batch completes, starter alloy remains protected, and final conservation, saved continuation and action replay all pass. That specific floor endpoint is now complete. This is a bounded supplied chain, not fresh planetary acquisition or sustained settlement.

[Production orders](production-orders.md) · [Construction plans](construction-plans.md) · [Verification status](verification-status.md)
