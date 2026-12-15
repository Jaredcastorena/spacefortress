# Water and breathing mix on demand

Demand-based production orders let a colony respond to shortages without running every processor continuously. Choose an order in the workshop inspector. Set the extra amount to zero to follow current requests, or choose a whole number up to 1,000 to build a buffer. The combined flight order is available at home. Local workshop and life-support orders also work at remote bases. Existing production settings stay in place until changed.

| Order | Where to use it | What starts a batch |
| --- | --- | --- |
| **Supply workshops** | Ice processor or water reclaimer | Staffed workshops need more water for their next recipes, or the extra water target is short. |
| **Supply workshops and flights** | Home ice processor or water reclaimer | Workshop inputs, standing water shipments or home water targets need more production. |
| **Supply life support** | Atmosphere processor | Local scrubbers need breathing mix, an enabled home supply flight needs air, or the extra air target is short. |

## Connect the chain

1. Choose a finite ice seam. A [usable stock target](extraction-stock.md) can keep mined ice available while the seam lasts. A [water reclaimer](water-recovery.md) can use delivered waste instead.
2. Set **Supply workshops** on the water producer. Haulers or [plumbing](plumbing.md) must still move the finished water.
3. Set **Supply life support** on an atmosphere processor. It turns one delivered water into ten breathing mix. Scrubbers still need actual deliveries. At home, the order also looks ahead to [standing supply flights](standing-supplies.md).
4. Expand the selected order to inspect its requests and available supply. If a shipment waits despite enough local stock, compare the dock shortage and [workshop routes](production-links.md).

**Example.** With an empty scrubber and ten air needed for departure, the processor plans for twenty air. That takes two water. A single [ice processing](water-supply.md) batch can supply both. If a ten-air batch is already queued, only ten more air are missing. No gas enters a room or the shuttle until real materials move.

## Supply workshops and flights

Select a home ice processor or water reclaimer, choose **Supply workshops and flights**, set **Extra water to keep** and apply the order. Expand the supply details to see what the crew need to make. The ordinary **Supply workshops** setting keeps its local behavior.

Water travels as cargo. A request for two water and a home reserve of 16 calls for 18 accessible at the shuttle. An extra workshop target of six and two unfilled recipe inputs bring the site target to 26. Once the freight job takes the cargo, it no longer appears in the forecast. Enable [Replenish home reserves](standing-supplies.md#replenish-home-reserves) to keep replacing water after delivery. [Advance preparation](standing-supplies.md#prepare-next-shipment) also works for water.

### Supplying a dedicated depot

1. In **Supply routes**, give the water producer a single output depot.
2. Give the air processor or another consumer that same depot as its only input store.
3. Open the water producer’s order. **Linked inputs** shows what those consumers still need. **Linked route** shows any extra production needed for that depot.

A colony can have 27 water available in other stores while a linked workshop needs one. The producer can now start a batch for that one unit. It counts deliveries, finished output and promised batches on the same dedicated route. Several consumers can share a single depot. An empty depot must regain its withdrawal minimum before it can supply those inputs. The planner caps extra demand at available receiving space and reports holds, missing depots, refused water and full storage.

The largest of the site, dock and dedicated route shortages determines production. The same request never adds three times. With unrestricted or multiple store choices, the ordinary site estimate still applies. Haulers choose actual paths and other jobs can claim stock. See the [water shipment trial](verification-status.md#water-supply-across-two-trips).

## A dedicated air depot

Use a dedicated depot when one habitat needs a local supply of breathing mix. This works at home and at remote bases.

1. Build an atmosphere processor and a cargo depot. Make sure workers have water, power and a walkable path.
2. Open **Supply routes** on the processor and select only that depot for output. Give each scrubber serving the habitat that same depot as its only input.
3. Choose **Supply life support** on the processor. Leave the extra target at zero to meet current requests. Open the order to compare **Linked refills**, **Air for pickup** and **Site coverage**.

For example, a colony might have 160 units in another store while the dedicated depot and its scrubber are both empty. The processor requests one water to make ten air. [In one new colony](verification-status.md#breathing-mix-through-a-dedicated-depot), workers brought six to the scrubber and left four in the depot. A scrubber takes deliveries when it is at least five units short of ten. A smaller pickup from a finite source is allowed.

**Linked route** shows a missing depot, a withdrawal hold, a filter that refuses air or a full store. Check the depot's withdrawal minimum and crew buffer as well. Haulers must leave those quantities behind. Incoming air, unclaimed output and scheduled batches can already cover some or all of the shortage. The calculation limits extra requests to available space. A processor makes whole batches, so some output may have to wait.

The processor uses the largest shortage across its linked route, site and any home flight. A blocked route cannot add extra demand. Independent site or flight demand can still start work. When a producer has several destinations or a scrubber has several sources, haulers choose among them and the forecast uses the site totals for that connection. Links do not reserve the stock or guarantee access through closed doors.

## Refill a depot

Choose this order to keep water or breathing mix at one cargo depot. It works at home and at remote bases. It can call for another batch after a drink or a suit refill even if no workshop is currently asking for supplies.

1. On the depot, set a [crew supply buffer](depot-reserves.md#crew-supply-buffer) for the number of people you want to supply. Each person adds one water and five air to the respective targets. A locked withdrawal minimum sits below the crew buffer and is unavailable even to thirsty crew.
2. Select an ice processor or water reclaimer for water, or an atmosphere processor for air. Open **Supply routes** and choose exactly one output depot. If the machine has no destination or several, the order waits.
3. Choose **Refill a depot**, enter **Extra to keep at depot** and apply. Zero still covers the minimum, crew buffer and linked requests. A machine can use the same depot for its input and output.
4. Give any linked consumer that depot as its only input store. For example, an atmosphere processor can draw water from the depot and send its breathing mix back there. A scrubber can take the air above the crew buffer.

The target adds the locked minimum, crew buffer, extra stock and unmet linked inputs. For example, a one-person buffer, two extra water and a linked air processor asking for two water give a target of **five water**. An unrestricted farm can use the extra stock. It adds no linked request. The [ice and crops check](verification-status.md#sharing-meltwater) shows the full chain.

The report deducts outgoing claims from stored stock. It counts inbound parcels, finished output waiting for collection and planned batches from machines sending only to this depot. The same delivery counts once. A withdrawal hold, rejected product, missing store or lack of space can stop new work. An already started batch keeps its ingredients and can finish. The workshop makes whole batches, so surplus may wait at the machine.

This order follows the selected depot alone. Other depots and pending flights do not contribute to its target. A standing flight can still consume stock and cause another refill. A buffer protects against automatic hauling. It cannot guarantee drinking temperature, delivery paths, labor, power or ingredients. Docks accept imports and cannot be selected as workshop output depots.

## Accounting

Each consumer uses its selected recipe and current input window of at most two batches. The calculation respects pauses, damage that disables a machine, finite orders and start conditions. It subtracts delivered inputs and incoming parcels for that specific consumer. A started recipe has already paid for its ingredients. The scrubber uses the normal hauling rule and requests a refill only when at least five air are missing from its ten-unit buffer.

The producer adds the remaining requests and its own extra target. At home, life support also includes one projected [flight requirement](dispatch-production.md), including its export reserve when applicable. The goal must cover the larger of the site-wide shortage and the dock's own shortfall. While a standing order loads at home, the flight portion covers only [outstanding departure supplies](dispatch-production.md#while-a-trip-is-loading). Supplies on the shuttle and parcels allocated to its service job already cover part of that need. Other trips wait until the shuttle is free. If an enabled order asks to [replenish home reserves](dispatch-production.md#keeping-home-stock-available), that target stays active between trips. Remote bases never add home demand.

The site budget counts usable depots and dock imports, loose goods, stock deliveries above protected depot minima, finished output, incoming freight and queued or active batches. Goods committed to other jobs cannot cover these requests. A hauler's load replaces its pickup claim. An active batch replaces its queued promise. Parallel producers see one another's work. They each compare against their own extra target, so matching targets do not add together.

Only packaged supplies and committed deliveries or yields count. Unmined ice, water in tanks and pipes, room gases and suit reserves stay separate. A route restriction can delay use of local output. A planned batch can stall for ingredients, staffing, power or heat. The extra target is available to other jobs. Use a [depot minimum](depot-reserves.md) for a protected quantity.

## Controls and observations

Save 147 adds `waterDispatch` on home water producers. Observation 85 adds [flight and route details](simulation-interface.md) to `workshopWater`. The shared `production.order` action also accepts `mode: "water"` or `mode: "air"` on the corresponding producer, with `limit` as the extra target. Save 132 validates the building and limit. Observation 69 exposes `derived.production.workshopWater` or `derived.production.lifeSupportSupply` on the tile. Consumer records include stable tile IDs, recipe quantities, delivered supplies, incoming claims and remaining demand. Existing configuration and batch events record the actual transitions. Queries do not modify a save.

See [verification status](verification-status.md) for the bounded colony trials and their limits.
