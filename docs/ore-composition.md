# Ore composition and refining

Inspect loose ore, a depot or a refinery. The folded ore readout gives the amount of each mineral, average hardness and work needed to process one unit. A refinery shows its committed batch separately from its waiting blend.

**Try it.** Pause a refinery and mine Miststone and Emberite into one depot. Set a one-batch order and resume. A depot with five of each supplies half a unit of each to the batch. Crew do 21 units of production work and make two alloy. A later shipment can change the next batch.

## Keep seams separate

To keep a chosen mineral supplied, set a [pure mineral extraction target](extraction-stock.md#keep-a-pure-mineral-in-stock). Open **Ore deliveries** on a depot. Set one depot to **Miststone** and another to **Emberite** before the first loads arrive. Leave **Ore** enabled under **Accepted resources**. Pause a refinery while the crews fill the stores. To refine one grade, select only its depot in the refinery’s input links, then resume production. An unrestricted depot can still attract loads, so check priorities if workers go elsewhere.

| Incoming rule | Loads admitted |
| --- | --- |
| Any | All ores, including blends |
| A named mineral | Only that mineral, with no other component |
| Pooled | Only ore with no known mineral |
| Mixed | At least two components. Unassayed ore counts as one component. |

A depot that holds the wrong grade waits for the old stock to leave before admitting fresh ore. Workers can take that stock to an accepting depot even at equal or lower priority. Holds and minimum reserves still protect it. Changing the rule leaves existing goods available for work. Other resources follow their own rules.

If you change a rule before pickup, the crew releases an incompatible claim. If ore is already moving, the crew keeps it and checks for another reachable depot at delivery. Without one, they set the cargo down. A small delivery from a blended pile still contains the same proportions. Filters cannot recover pure minerals from it.

In the [two-depot trial](verification-status.md), five units of each mineral arrived separately. A linked refinery took one Miststone for **20 work**. In the earlier one-depot trial, the same quantity of a half-and-half blend required **21 work**. Both batches returned two alloy. The two trials had different construction and walking demands, so their total times do not measure the processing difference.

## The mixing rule

Newly mined parcels retain their [mineral identity](mineral-laws.md). Each physical inventory mixes ore by quantity. A withdrawal of x ore from a stock of M takes x / M of each mineral. Leaving a fraction behind preserves the same blend. Moving ore through a hauler, dock, cargo hold, order reservation or cancellation follows the same rule. A loading request cannot choose just the valuable fraction.

A mineral's hardness comes from the periods of its spine and anchor elements. For a blend, take the mass-weighted mean H. Refining one ore into two alloy costs 20 + 2 × (H − 1) work.

| Feed | Hardness | Operator work | Normalized progress per unit of labor |
| --- | ---: | ---: | ---: |
| Miststone or old ungraded stock | 1 | 20 | 100% |
| Half Miststone, half Emberite | 1.5 | 21 | 95.24% |
| Emberite | 2 | 22 | 90.91% |
| Duskshale | 3 | 24 | 83.33% |
| Starfall | 4 | 26 | 76.92% |

A job keeps its existing 20-point progress scale. Each unit of labor earns 20 / work progress and the operator receives experience for labor performed. Normal power, staffing, input and output limits still apply. A hard batch can occupy a powered machine for more ticks. No extra electrical surcharge or output bonus is applied. If power fails, the deposited material and the work already done stay in the batch.

The stock count owns the material. Its composition describes that count and takes no extra capacity. Ore without a recorded mineral is pooled and keeps the original processing rate. Refining ends this tracking. Alloy is standardized. There is no separation process for a mixed parcel, per-mine serial number, or per-grade alloy inventory.

## Controls and observations

- Save 135 adds optional `storage.oreFilter`. Set `depot.ore_filter` with `site`, `x`, `y`, optional `z` and `filter`. Use a mineral ID, `pooled`, `mixed` or `null` to clear. Older saves start unrestricted. Observation 72 shows `derived.depotOreFilter` when configured, with the rule, grade and quantities matching or rejected. Events include `depot.ore_filter.changed` and `depot.ore_filter.pickup_cancelled`. Changes use `depot_ore_filter`.
- Use the usual mining, production, delivery, freight and trade commands. Requests specify quantities. An assay supplied in an action is invalid. A [trade receipt](trade.md) retains the mineral quantities delivered for a graded sale. The exchange price is unchanged.
- In save 134, a physical inventory may carry `_ore`. Its strictly positive amounts follow mineral registry order with any `pooled` contribution last. They must sum to `ore` within floating-point tolerance. A fully pooled stock omits the field. Old saves cannot claim an assay. Colony totals, planned claims and other nonowners cannot hold it.
- Observation 71 adds `oreProfiles[slot]` on physical owners, `derived.production.oreProfile` on refineries, and `definitions().minerals.refining`. The refinery profile identifies committed feed, expected work and remaining labor. The profile on an input buffer describes its current proportions before further deliveries.
- `inventory.transferred` carries `oreComposition` when ore moves. `production.batch.started` records the actual packet. `production.minerals.converted` records the completed feed profile and mineral-cell balance. Ore composition changes use the `ore_composition` label.

See [scoped verification](verification-status.md), the [inventory rules](../src/ore-lots.js) [routing tests](../tests/depot-ore-routing.test.js) and [refinery tests](../tests/ore-refinery.test.js).
