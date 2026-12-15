# Usable-stock extraction targets

Local checkpoint132 adds **Usable stock target** to selected ore and ice extraction orders. A target asks for usable raw stock above depot minimums and pickup holds. Finite native mining supplies a shortfall; when stock or committed deliveries cover it, new batches wait. The ordinary mining, hauling and needs rules still apply.

## Configure a source or area

In the collapsed **Repeat extraction** inspector, choose **Usable stock target**, the source's ore or ice resource, and a whole target from 1 to 1000. The area editor accepts the same policy and ignores sources that do not yield the chosen resource. Its existing source filter still applies, and existing orders are kept unchanged.

Eligible sources are finite ore deposits, ore/rock terrain and finite ice deposits. Salvage and volatile structures can have several products and are not selectable for this policy. Their independently ordered native mining can still promise real ore or ice to the shared supply budget.

The shared `extraction.configure` and `extraction.area` actions accept `mode: "stock"` and `stock: { resource: "ore" | "ice", target: 1..1000 }`, with `count` omitted. In local save 136 the policy can include an optional `mineral` field on ore. Supply one of `miststone`, `emberite`, `duskshale` or `starfall`, or omit the field to count all ore. The registry is available in `definitions().extractionStock.minerals`. Other modes reject the stock policy. Players and local agents use these same actions.

## Keep a pure mineral in stock

In **Repeat extraction** choose **Usable stock target** and **Ore**. Under **Ore to count**, leave **All ore** selected for the original behavior or select the pure mineral in this seam. An area order offers all four minerals and skips nonmatching sources. Existing orders in the selected area keep their settings.

For example, set a target of five pure Miststone across two nearby Miststone seams. Five Emberite do nothing for this target. Neither does a parcel containing four Miststone mixed with a single Emberite. The first five-unit Miststone mining job covers the demand while it is underway, so the second seam waits. After delivery, reserving one unit leaves four usable. One more five-unit batch brings the forecast to nine. Native batches are indivisible.

Use [depot ore rules](ore-composition.md#keep-seams-separate) to keep the mineral pure. A quantity request cannot pull a pure share out of a mixed depot. When two accepted deliveries of different grades are headed to the same store, the forecast treats their destination as a blend. Carried ore that needs a new destination receives no delivery credit there. Loading jobs and cargo use the actual parcels committed to the shipment. The stock forecast cannot guarantee a path, a free worker, or that future shipments will stay pure after unloading.

## Prioritize one seam

To work a nearby seam first and keep a second one in reserve, give both the same **Usable stock target**. You can select both with **Area extraction**, then inspect the preferred tile, open **Repeat extraction**, set **Future batch priority** to **High** and apply. Leave the other seam on **Normal**.

The scheduler compares idle sources with the same site, resource, mineral choice and numeric target. Sources on different floors of the same site can share that target. High gets the first opportunity to fill a shortage, followed by Normal and Low. Equal priorities keep their rotating order. Existing saves use their current priorities as soon as the next job is considered.

- If one new job covers the shortage, the others wait. When the preferred seam runs dry, its last pile still counts while usable. Another seam starts when demand returns.
- A larger shortage can admit several sources in one tick. A paused order or a blocked cell cannot take the preferred slot. An existing mining job keeps its priority and counts toward supply even if future work is paused.
- Different targets keep their turns. Their stock calculations can still count the same physically available resources. Choosing different numbers or a pure mineral on only one seam does not establish a preference between them.

The **Saved target** report counts selected sources, active jobs, ready sources and depleted sources. Selected includes paused and stopped orders. A ready source has room for a new order before accounting for demand and the per-tick limit. **Highest ready** and the count above this source’s priority help explain who gets first pick. A preview of unsaved changes leaves the report on the current order. Check worker access separately.

In a [new colony](verification-status.md#when-the-first-ice-seam-runs-dry), the second seam stayed untouched until the first ran dry and an ice delivery to the processor opened a shortage.

## What covers the target

The pure budget counts usable depot and dock-import quantities, loose piles, public machine output, physically supported deliveries to storage, actual inbound cargo and unique valid mining promises. Held stock, depot minimums, outgoing commitments, machine inputs and paid batches are not public raw supply. Input-bound cargo does not count as a stock arrival. Delivery claims replace their source availability, preserving quantity ownership.

The controller reassesses after each new mine job, so selected cells share the same projected supply. It may exceed the target by the normal batch remainder; it never invents fractional mining jobs or harvests more than the selected source permits. Quantity coverage does not guarantee route access, staffing or arrival.

## Work and persistence

A stock order snapshots its finite remaining batches like an exhaust order. Later impacts do not enlarge the request. Source replacement or depletion retains the existing stop rules. Once covered, an enabled order enters `waiting_stock` without losing its remaining count; consumption, commitments or a changed reserve can create a new shortfall.

Changing the target, covering demand, pausing or removing a policy does not discard work already in progress. Explicit cancellation retains the existing pause behavior. Reconfiguring to another mode removes its stock settings while preserving lifetime completion counts.

Save128 adds the optional stock policy only to stock-mode records; older orders receive no defaults. Original older saves reject injected stock policies before migration. Observation65 exposes a detached `stockDemand` summary on extraction orders; `extraction_orders` and named scheduling/completion events preserve machine-readable interactions.

Save 136 checks the selected mineral against the original source and location even after depletion. Saves through 135 cannot inject this field. Observation 73 includes the selected mineral on the order and its derived demand. Existing `extraction_orders` changes and scheduling events carry it through recordings.

## Verification boundary

[Checkpoint 178](verification-status.md#when-the-first-ice-seam-runs-dry) demonstrated automatic replacement of mined ice after the preferred seam ran dry. A crew delivered the next batch above the depot minimum. Processing remained unfinished at the time limit.

[Checkpoint 141](verification-status.md) demonstrated native extraction, hauling and waiting at the first target. The separate [controlled reserve test](../tests/extraction-mineral-stock.test.js) verifies the next job admission. The ordinary colony stopped before its reserve action.

### Earlier total-stock trial

189 distinct focused and affected cases pass, including genuine schema127 continuation. The native check mines one batch from a prepared twelve-ore seam and physically delivers its three ore to a depot. Setting a depot minimum of three protects that stock, so extraction supplies a second batch and waits. The cycle finishes at tick43 under its fixed64tick cap, with six ore extracted and six retained in the source. Saved waiting-state continuation and full action replay match exactly.

The check grants no inventory, worker, skill, clock or needs. It proves extraction and usable-stock accounting in response to a physical depot reserve, not production consumption, the separate unfinished floor-construction endpoint or sustained settlement.

[Repeat extraction](extraction-orders.md) · [Construction extraction](construction-extraction.md) · [Depot reserves](depot-reserves.md) · [Verification status](verification-status.md)
