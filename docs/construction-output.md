# Direct producer-output supplies

Local checkpoint133 lets ordinary paid work reserve finished producer output and collect it directly. Builders, repairers, freight loaders and other existing material-paying jobs use the same physical source parcels, crew pickup, carrying and staging rules as depot supplies. No extra hauling order or permanent menu is required.

## Supply rules

Depots remain preferred, followed by dock imports and loose piles; eligible producer output comes last. Reservation must cover the complete cost atomically. Existing pickup claims, item holds, depot minimums, food selection, site authority and actual-floor routes still apply. Reserved goods leave public output and become owned job parcels; they are never counted in both places.

Only unrestricted output can fund a new direct reservation. **Chosen stores** and **Hold** output routes keep their goods on the configured hauling path. Changing routes later does not revoke goods already reserved or carried. A budget's projected output quantity still does not guarantee an accessible route or immediate job admission.

The source extension applies to construction, repair and other callers of the existing payment system, including freight loading and replacement for spoiled job food. Personal meals, direct machine inputs and bedside hydration keep their existing adapters; this change does not make every consumer draw directly from every machine.

## Cancellation and changed producers

A paid source parcel survives removal or replacement of its producer. Workers retain its location and owned contents. On cancellation, an uncollected parcel can return to a healthy compatible producer only when the complete parcel fits its current output capacity. New production may have filled that space in the meantime.

If the owner is gone, incompatible or full, the whole parcel becomes a ground pile through the existing floor-aware fallback. Food lots and age, packaged fluid heat and item identities remain with the goods. Cargo already being carried retains ordinary hauling recovery; cancellation does not teleport it back to a machine.

## Shared observations and saves

Existing `job.order`, freight and cancellation controls retain their arguments. Save129 admits ordinary paid `sources[].kind: "output"`; original older saves reject that new general use before migration while retaining their previously supported relocation sources. Paid parcels do not require the original producer to survive loading.

Observation66 and `definitions().constructionOutputs` describe the shared source rules. `construction.output.reserved` and `construction.output.released` identify output custody changes; existing `inventory.transferred` and `item.moved` records carry actual owner paths, amounts, heat and item identities. Replacement food records only newly appended source parcels.

## Verification boundary

All **429 distinct focused and affected cases pass**: 45 new cases and 384 affected cases across 43 files. Coverage includes source priority, routes and holds, atomic payment, mixed-cargo refunds, strict old/current saves, genuine schema128 continuation, freight and named ownership events. Retained unaffected results and nine corrected cases are reconciled without counting filtered tests as passes.

The original prepared ore-to-floor case now completes at tick 73 within its unchanged 80-tick cap. It mines and refines finite ore, reserves finished alloy directly, and physically builds the floor while protecting starter alloy. Conservation, saved continuation and full action replay pass. The original unfinished stop is retained. This verifies that bounded supplied chain; fresh planetary acquisition, sustained settlement and the separate two-trip supply milestone remain open.

[Construction plans](construction-plans.md) · [Production routes](production-links.md) · [Verification status](verification-status.md)
