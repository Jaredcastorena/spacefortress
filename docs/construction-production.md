# Production for construction plans

A refinery or fabricator can use **Supply construction** in its existing production-order menu. It makes materials for enabled [construction plans](construction-plans.md) at that site, then waits when the budget is covered. Existing continuous, fixed-batch and stock-target orders retain their behavior.

## Finite demand and real work

The budget adds the exact material costs of every enabled pending plan, including separate floor and equipment plans and composite material costs. Paused, removed or already admitted plans stop contributing. Plans still wait for normal construction access and payment; a site-wide budget is not a promise that supplies can reach every building.

Coverage distinguishes available public stock, deliveries to usable storage, factory output, incoming freight and promised output from actual batches or queued operations. Held supplies, construction-owned materials and goods committed to other consumers cannot cover the same demand again. Output waiting at a factory still needs ordinary hauling before construction can reserve it.

Fabricators in this mode create the missing components. When an enabled fabricator uses this mode, refineries also budget the alloy needed for those components. Alloy already in or heading to a fabricator reduces that extra requirement only when it is not backing an already counted component batch. For example, two needed components, one queued batch and three alloy in its input still require three more alloy for the second component.

Factories retain their existing ingredients, power, operators, atmosphere, start conditions, links, output capacity and hauling rules. Production follows whole batches, so a final batch can leave a small usable surplus. Changing a plan or production order does not refund, erase or recreate a committed batch; it finishes under the existing rules. Pausing the machine still pauses its work.

## Controls, saves and observations

The shared `production.order` action accepts `mode: "construction"` for refineries and fabricators. Its stored limit and remaining count are zero because pending plans supply the target. Other machines reject this mode. The player menu uses the same action and hides the numeric amount for this automatic target.

Colony save109 permits the new order mode. Original saves through108 reject injected construction modes before migration; existing valid orders migrate without gaining new behavior. The derived budget is not stored as inventory or a reservation.

Observation44 includes a detached `constructionDemand` budget in the machine's production conditions while this mode is selected. Successful order changes emit `production.order.configured` with before/after settings. Existing batch and construction handoff events identify physical work. These observations describe state and commitments, not proven causal explanations or rewards.

## Current verification and limits

Checkpoint111 passes **90 distinct focused cases on the first run**:39new and51affected. They cover finite budgets, queued and committed ownership, held and incoming material, component-input accounting, parallel factories, reclaimed materials, shared actions, observations/replay, menus and saves. Genuine schemas108 and107 match their original two-tick continuations after normalizing only the comparison version.

A bounded synthetic native-work case consumes one physical ore batch and produces two alloy after its plan is removed; the committed batch remains intact and future demand stops. Another case verifies that covered factory output still cannot pay for construction before normal hauling. These are focused subsystem checks, not an ordinary colony or remote habitation acceptance run. The menu was verified through headless/VM checks; no rendered-browser claim is made.

This increment covers the existing alloy/component construction chain. [Construction-driven extraction](construction-extraction.md) now lets selected ore sources follow this demand through ordinary mining. Supply schedules retain their explicit settings. It does not create workshops, choose mining sites, alter supply-trip targets, provide free resources or establish an arbitrary production dependency graph. The full external-planet gather/process/build/export journey and sustained habitation remain open.
