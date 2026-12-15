# Minimum depot reserves

## Locked minimums

Local checkpoint127 adds an optional minimum quantity for each resource in a cargo depot. Open the depot inspector and expand **Minimum reserves**, choose a resource and apply its minimum. Setting zero removes that resource’s minimum. Existing absolute supply holds remain separate and take precedence.

A depot with five ore and a minimum of four can supply one ore. After that ore physically leaves the depot, later requests must wait for new stock or a lower minimum. Multiple pickups and mixed ingredient requests share the same surplus; each cannot count it independently. When depots offer overlapping ingredients, a shared allocation preserves a feasible recipe across them. Hauling fills the next incomplete batch after counting delivered and incoming ingredients, while retaining finite partial deliveries.

Minimums apply to all routine withdrawals, including construction payments, freight preparation, workshop hauling, personal meals, water, suit air, tools and keepsakes. For supplies the crew can still use, leave enough above the minimum and set a [crew supply buffer](#crew-supply-buffer). Neither setting orders a refill.

The policy retains quantities, without choosing particular food portions or item identities. Existing food selections, freshness, item holds, tool identity and claims still apply. The inspector’s surplus reading is before pickup claims and selection filters; a particular request can have less available than that headline quantity.

Paid job materials, collected cargo, delivered machine inputs, committed batches and opened meals already have their own owners. Changing the depot minimum does not take those supplies back. Uncollected promises are reassessed, and final pickups recheck the whole request. Existing airlock and rescue custody boundaries remain intact.

Deliveries, refunds and physical inventory accounting continue normally. Predicted incoming stock fills the destination’s minimum once before contributing additional available surplus. Minimums do not prevent spoilage, pest feeding, fire or dismantling losses, and saved stock may legitimately be below its configured minimum.

## Shared controls and state

Players and local agents use `depot.reserve {site,x,y,z?,resource,minimum}`. Omitted `z` targets the landing deck. Minimums range from zero to the depot capacity of 320; tools and keepsakes require whole units. Invalid requests are atomic.

Save123 stores an optional `storage.withdrawalReserves` map on its actual depot. Earlier saves receive no policy or extra goods. Current validation checks exact resource keys, numeric quantities and unique physical ownership. Original older saves reject injected future reserve fields before migration.

Observation60 adds detached `derived.depotReserves` and the `depot_withdrawal_reserves` change label. `depot.reserve.changed` records the resource, previous/new minimum and actual stored/withdrawable quantities. `depot.reserve.pickup_cancelled` identifies released pickup promises. Inspection, availability queries and loading a save do not consume supplies or create configuration events.

## Verification boundary

All **317 distinct cases pass: 74 new and243 affected**. Tests cover full-request accounting, typed food and exact items, direct recovery, ownership and loss boundaries, strict saves, source/destination claims, controls and recordings. A genuine schema122 colony continues through two native ticks without receiving a policy or supplies.

The native acceptance used original colony stocks and one five-ore seam. A minimum of four admitted one refinery batch and held the next; lowering it to three admitted a second batch, completed at tick110 within the fixed160tick cap. Resource accounting and continuation from the saved held boundary matched exactly.

Independent review exposed a feasible multi-source ingredient request that greedy allocation rejected. Added regressions reproduced that failure before the source repair; shared residual allocation now covers readiness, atomic payments and actual pickup choices. An unrelated exact-item status check retained its original message precedence. Only dependent checks were repeated. Sustained settlement remains a separate open milestone. [Verification status](verification-status.md) records the scopes and preserved failures.

## Crew supply buffer

Use **Crew supply buffer** on a cargo depot or landing dock when a machine or a higher-priority depot keeps taking the last supplies. It starts off. Enter **1–64** people and choose **Set buffer**. Use **Clear buffer** to restore ordinary hauling. You can prepare an empty landing dock before a visit.

| People at this source | Food | Water | Packaged air |
| ---: | ---: | ---: | ---: |
| 1 | 2 | 1 | 5 |
| 2 | 4 | 2 | 10 |

Each source has its own target. Setting two people on two depots protects four people's worth of stock in total. The setting stays fixed when someone arrives or leaves.

* **Target** is the quantity haulers should leave for crew. Automatic storage transfers and machine deliveries, including priority air deliveries to tanks, can collect the surplus. A buffer on depot stock leaves a loose pile on the same tile alone.
* **Available** is public stock after holds, locked minimums and pickup claims. Residents and visitors can still open meals, drink and refill suits. A held resource stays unavailable.
* **Haulable** is the amount above the target. A depot with 16 air, a locked minimum of 3 and a buffer for two people has 13 air available and 3 haulable before claims. Ingredient types, route access, destination rules and carrying capacity can reduce a particular pickup.

Raising the buffer releases outstanding automatic pickups that would cross the limit. The hauler rechecks before collecting, since someone may have drunk the water in the meantime. Carried goods and paid jobs stay with their owners. Taking the depot apart clears the setting.

To replace what people drink or use for their suits, set a water or atmosphere producer to [Refill a depot](workshop-supplies.md#refill-a-depot) with this depot as its only output. One shared crew buffer can guide both producers. This order does not produce food.

The crew can use supplies faster than you replace them. Freight, direct orders, medical care, spoilage and pests can still draw down these stocks. The buffer neither buys supplies nor checks if water is drinkable, food portions are whole, or a resident can walk to the store. Check the [habitat](verification-status.md#crew-supplies-at-the-wreck) before stationing anyone.
