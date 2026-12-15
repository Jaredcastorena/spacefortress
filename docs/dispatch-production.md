# Supply flights

A home workshop can prepare [water](workshop-supplies.md#supply-workshops-and-flights), breathing mix, food or fuel for [standing supply orders](standing-supplies.md). A flight that lacks departure air can now trigger its own replenishment. Crew still need to deliver ingredients and work a powered machine.

To include local scrubber refills as well as flight air, choose [Supply life support](workshop-supplies.md) on the atmosphere processor. **Supply flights** covers departure, freight and applicable home reserves. It leaves local scrubber refills out of its forecast.

## Set up a workshop

1. Choose a home atmosphere processor, hydroponics farm or fuel synthesizer.
2. Choose **Supply flights** in its production order and apply. Leave the workshop enabled.
3. Configure the destination, crew and targets under **Standing supply orders** in the freight inspector. Either order can be set up first.
4. Expand **Supply flights** on the workshop to see the product needed for departure, cargo, protected home quantities and expected deliveries.

New workshops still start on **Continuous**. Switching orders keeps committed ingredients and progress. Pausing a standing order removes its future demand. A batch already started can finish. Pause the machine to stop its current work.

## How much to make

Production looks ahead while the shuttle is free, including between dispatch checks. Each enabled pending order must have a usable destination and room for a load. It must have potential outward cargo or actual collectible return freight. The forecast uses normal hold priority, destination stock, committed freight and optional construction demand. Only products covered by participating workshops can fill a missing portion of the projected outward load.

For each product, the workshop plans for the highest single requirement across those orders. Two routes that each lack ten units of departure air call for ten units in total until one dispatches. Different products can have different leading orders.

| Part of the requirement | Quantity |
| --- | --- |
| Departure | Current service target for the selected crew and route, less supplies already aboard |
| Cargo | Amount of this product in one projected outward load |
| Home reserve | The larger of the shared replenishment target and the route minimum for exported cargo or a [protected flight cost](standing-supplies.md#protect-home-reserves-from-flight-costs) |

Subtract reachable home supplies, usable deliveries into storage and the output of active or queued batches. Pickup claims are capped by their physical source, and arrivals refill depot minima first. An operation excludes its own unstarted promise when deciding whether to continue. A committed batch replaces that promise. Whole batches can leave a small surplus.

For example, if the shuttle needs 10 air and will carry 7 air to a base while retaining 30 at home, the production target is 47. With 39 reachable and no pending supply, the processor needs one ten-unit batch. With home replenishment off, a flight carrying only alloy needs its ten departure air, regardless of an air export reserve. Separate [depot minima](depot-reserves.md) still protect actual stores.

With **Protect home reserves from flight costs** enabled, a route that carries only alloy can still ask a processor to supply ten air for the flight above a home minimum of 155. If 160 air are reachable, the forecast calls for five more. Once the trip is booked the flight check has finished. To keep replacing local consumption during loading, use **Replenish home reserves**.

The budget makes no inventory changes. A held output, interrupted route or stalled operation can delay the trip. Another consumer can take unreserved supplies. The shuttle uses only real reachable goods when checking, packing and reserving a trip. It can leave with a partial load. An occupied shuttle suspends new flight demand unless the current order requests advance preparation.

## Keeping home stock available

Turn on [Replenish home reserves](standing-supplies.md#replenish-home-reserves) to keep a workshop running when home stock falls short between trips. Each product has its own target. If one enabled order asks to maintain 30 air and another asks for 50, the same 50 units cover both. Pausing the larger order lowers the target to 30. A batch that already has its ingredients can finish after the standing order is paused.

For a shipment, use the larger of this shared target and the route minimum for the product being exported or protected for departure. Add the requested cargo and any outstanding departure supplies. With a shared target of 50, a shipment of seven air and ten needed for departure, the workshop aims for 67. When the crew set the seven aside for loading, the remaining target is 60. The loader now owns those seven units.

Producers count reachable stock, usable deliveries to storage, returning freight and promised batches. A return load appears once even when **Prepare next shipment while away** is also on. Supply life support adds local scrubber requests and the processor’s own extra target. Set that extra target to zero if the shared reserve already covers your buffer.

The option changes production demand only. A flight still uses its own export limits. It can draw the colony below another route’s requested production target. A worker can take stock before the next batch finishes.

## Prepare the next shipment while away

An enabled standing order can ask participating workshops to plan one more outbound delivery. Turn on **Prepare next shipment while away** in the [standing order](standing-supplies.md#prepare-next-shipment). The workshop displays **Next trip** while the current flight travels, unloads or returns. Other destinations wait for the shuttle to become free.

The estimate follows the current destination stock and the actual parcels headed there. Moving a parcel from the hold to a worker and then onto the dock counts it once. The next load assumes an empty hold after unloading and uses the usual resource order. If the destination needs no further delivery, advance production stops.

Workshops plan for the passengers and targets selected for the next trip. The current trip keeps its original crew and manifest. Fuel held for the return leg cannot cover the next launch. Paid inbound freight headed home counts once in the workshop’s transit figure. The estimate makes no reservation. Normal power, staffing, recipe and material requirements still apply.

Pausing the standing order stops new requests. A paid batch can finish normally. In a [focused workshop check](verification-status.md#two-automatic-round-trips), the home processor completed ten breathing mix from one water after the order was paused.

## While a trip is loading

Once an enabled standing order books the shuttle, the local build follows that trip alone until departure. Cargo has its own freight job. For that flight, workshops cover only the passengers’ departure supplies. Any shared home target stays active. An edited order keeps the booked crew and destination for this trip. Pausing or removing the policy stops its production request while the trip can continue.

Expand **Supply flights** or **Supply life support** on the workshop. The active flight shows its destination and phase.

| Reading | What it counts |
| --- | --- |
| Departure supplies | Current requirement for the booked crew. Their suit levels matter while cargo loads. Once preparation begins, the actual loading target applies, including any later increases. |
| Aboard | Service stores on the shuttle. Freight stays separate. |
| Set aside for loading | Supplies reserved at their source, carried to the shuttle or staged at the berth for this service job. Each parcel counts once. |
| Still to source | Departure supplies less what is aboard and set aside, down to zero. |
| Extra to make for flight | What still needs production after reachable supplies, incoming stock and planned batches. |

For example, a flight needs 11 air. Four units are set aside and a processor is making ten. The shuttle still needs seven, but the processor has enough planned output. If another job claims some of that output after delivery, the shortage can reopen. **Supply life support** also budgets for local scrubber refills.

Manual travel, unrelated shuttle work and the outbound and return legs leave other orders waiting. An active forecast grants no extra stock, power or loading priority. See the [paid launch trial](verification-status.md#active-flight-supplies--local-checkpoint-148).

## Shared controls and saves

The shared action is `production.order` with the installed home tile, `mode: "dispatch"` and `limit: 0`. Save 131 accepts this mode only on the three supported surface buildings. Older saves retain existing production settings and reject a forged flight order. Observation 68 exposes the detached budget at `derived.production.dispatchDemand`. Its `policyId` identifies the leading request. A null ID means no current request. Check `busy` for a shared shuttle in use. In observation 78, `activeService` identifies a booked trip with service demand even while busy. See the [simulation interface](simulation-interface.md). The existing order and batch events mark configuration, start and completion.

## Verified boundary

In a fresh seed 74219 region 2 colony, a depot minimum of 155 at (8, 10) left five of the starting 160 air available against a ten-unit departure need. A crew built an atmosphere processor on the wired floor at (8, 8). A standing wreck order requested one alloy with crew 2 and 4 every five ticks. The processor switched to **Supply flights** on installation at tick 15. It completed ten-unit batches at ticks 37 and 61. Crew availability delayed dispatch at tick 66. At tick 71 the shuttle reserved one alloy with 14.94 air reachable and all seven founders alive. The test stopped at reservation. Repeated deliveries, full target satisfaction and sustained habitation remain open.

See [verification status](verification-status.md) for the separate prepared air shortage, save and recording checks.
