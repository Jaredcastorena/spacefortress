# Shared paid-job supply assistance

Available haulers can collect supplies already reserved by a paid job and carry them to its work site. One assigned worker still performs the actual construction, maintenance, care or loading work.

## Player control

Open **Colony → Logistics** and enable **Let available haulers deliver paid job supplies**. The policy applies to all sites and starts off in both new and older colonies. Turning it off prevents new helper pickups; goods already being carried retain their normal delivery or recovery path.

Helpers must be available for work, have Hauling enabled, and satisfy their current shift, personal recovery, shelter, work-area and boarding requirements. They need real routes to both the paid source and the destination, including connected floors. A helper carries at most the existing six-unit capacity.

## Shuttle loading teams

In the local build, choose **Shuttle supplies and freight** under **Jobs to help**, then click **Apply supply assistance**. This limits helper pickups to departure supplies and freight loading or unloading at any site. **All paid jobs** restores the broader policy. Changing the scope leaves current deliveries intact.

Open the shuttle’s **Freight & local supplies** panel and expand the active job. **Reserved** goods are still at their sources. **Carried** shows what the named carriers have picked up. **Staged at terminal** shows what they have delivered. The assigned worker must finish the job before supplies go aboard. During unloading, the goods have already left the hold.

Each tick, a shuttle helper checks how many six-unit loads remain at a source. If two helpers are already walking toward twelve units of alloy, another helper can look elsewhere. Walking creates no claim on the goods, and the count resets next tick.

A ready assigned loader already standing at the source gets the last load if their turn is still ahead this tick. This lets them carry a single parcel directly to the berth and do the work there. Helpers can still collect additional loads. They can also take the final load if the worker is away, busy, blocked or has already acted. This rule applies only to **Shuttle supplies and freight**.

The earlier [overnight loading trial](verification-status.md#shuttle-loading-teams) shows why these distinctions matter. Two helpers delivered everything the job had reserved. The flight still needed three more units of breathing mix. With the new pickup rule, the [same orders led to a launch](verification-status.md#launch-during-a-blackout).

## Priorities and physical ownership

Paid work competes with ordinary hauling by parent job priority. Ordinary hauling wins equal priorities, preserving the existing precedence of urgent automatic and life-support inputs. Existing ordinary pickup commitments continue. Equal-priority paid jobs retain their stable job order.

Approaching a source creates no saved helper job or quantity promise. Each pickup rechecks the remaining goods and moves only that physical parcel. Several carriers can therefore serve one job without duplicating payment, taking its work assignment or advancing its remaining work. Food types and ages, individual item identities and packaged fluid heat remain attached to the cargo.

The all-jobs setting covers ordinary paid construction, repairs, maintenance, care, cultivation, trade, satellite work and shuttle/freight loading. Specialized item/resource relocation, animal transport, carcass handling and machine-operation jobs retain their existing paths. Helpers do not withdraw a second payment from public stock.

## Shared commands and observations

Players and local agents use `logistics.assistance { "enabled": true }` or `false` through the same dispatcher. `definitions().jobSupplies` describes the default and priority rules. Colony observations expose `derived.jobSupplyAssistance`; job observations expose detached `derived.supplies` with reserved, in-transit and staged counts plus carrier IDs. These counts describe actual custody; quoted cost is not another inventory.

Named `logistics.job_supplies.changed`, `job.supply.picked_up` and `job.supply.staged` events identify setting changes and physical transfers. Pickup and staging also emit the shared inventory/item movement records. Existing specialized relocation and named freight events remain available. Observation changes use the `job_supplies` system label.

At checkpoint135, save schema **130** admitted only the optional root `jobSupplyAssistance: true`; absence means off. Older schemas reject injected policy fields, and loading an older save does not enable automation. Observation/recording schema is **67**. Package version remains **0.1.15**, and this checkpoint is unreleased.

Checkpoint151 adds the optional `scope` argument and [structured approach events](simulation-interface.md). Save 144 stores `jobSupplyScope` only when enabled for `shuttle`. Earlier versions reject this field. Existing broad assistance remains broad and disabled colonies stay disabled. Observation and recording schema 81 exposes the selected scope.

## Verification boundary

The original 256 checkpoint135 cases covered helper custody, route/readiness/priority gates, food/item/fluid metadata, strict save admission, genuine schema129 continuation, shared actions, recording reconstruction and folded controls. The scope contains **47 focused cases, 208 affected cases and one native external-base journey**. One synthetic test initially tried to stage cargo after only an approach step; preparing its actual pickup cell corrected the fixture without changing runtime behavior or weakening assertions. The original failure is preserved. All 35 filtered exclusions are excluded from pass totals.

The fresh [external-base acceptance](external-base-loop.md) passes at tick465/800 using86/128commands, with the same seed/resources/crew/positions/endpoints and original stage caps plus one shared assistance-enable action. The earlier unassisted failure remains preserved. Conservation, retained base/depletion, exact saves and complete bounded recording reconstruction pass. This does not establish sustained habitation or close the separate automatic two-trip supply milestone.
