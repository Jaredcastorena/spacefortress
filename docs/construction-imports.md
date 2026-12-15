# Construction-aware supply orders

Enable **Include planned construction** inside an existing standing supply order to bring building materials to a remote base. The option is explicit: existing orders keep their configured stock targets unless it is enabled.

## Reserve plus construction

Configured destination targets become a desired reserve, with the direct costs of enabled pending [construction plans](construction-plans.md) added on top. A reserve of four alloy and plans costing six alloy produce a combined target of ten. Separate floor and equipment plans each contribute their actual cost. Paused, removed or already admitted plans no longer contribute.

A construction-only order can have an empty destination reserve. It waits when there are no uncovered plans. Turn the option off to return to ordinary fixed targets; that mode still requires at least one positive target.

The preview counts available public materials, local deliveries, incoming freight, factory outputs and committed production before choosing a load. Held supplies and already paid construction materials keep their existing owners. The same physical parcel or promised batch cannot cover the budget twice. Local production uses the shared [construction budget](construction-production.md).

Imports request finished building materials. They do not also add the alloy needed to manufacture imported components. Refineries and fabricators retain their independent production orders; this option does not enable machines or create mining orders.

## Existing travel and ownership rules

Home reserves, normal departure supplies, selected crew, dock availability, hold capacity, resource priority and cadence still constrain dispatch. A shortage does not create cargo or promise that a trip can depart. See [standing supply orders](supply-runs.md).

Editing, pausing or removing an order affects future checks. It does not cancel a shipment already started, rewrite its manifest, reclaim its carried supplies or move its crew. Plan changes can therefore leave a useful surplus from an already committed delivery. Stock and production estimates do not guarantee that workers can reach every planned building.

The existing collapsed preview separates the destination reserve, direct construction cost, combined targets, local output and committed production. No new always-visible panel is needed.

## Shared control and save compatibility

`supply.policy.configure` accepts an optional final `includeConstruction` boolean. True enables this behavior; false or omission keeps fixed-target behavior. Only true is stored on a policy, and an empty reserve is valid only with that option. All nonempty target amounts must still be positive and valid for their resource.

Save110 accepts the optional setting. Original saves through109 reject an injected field before migration; valid old policies retain their absence and behavior. Observation45 exposes detached targets, production coverage and contributing plan identities. Named policy check events record the targets and construction demand used for that decision, while existing freight events identify actual cargo movements.

## Verification and scope

Checkpoint112 passes **81 distinct focused cases**:34new and47affected. Two negative-test inputs wrongly assumed cells or components were discrete; the tests now use fractional tools, and only the failed cases were rerun. The original failures are retained; no runtime repairs were needed.

Coverage includes additive reserve/build targets, construction-only policies, direct costs without upstream duplication, held and committed owners, output/transit/reclamation coverage, normal dispatch limits, active loading edits/cancellation, strict flag ownership, menus, shared actions and recording reconstruction. Genuine schema109 matches its original two-tick loading continuation; the earlier genuine90 continuation also passes.

These checks include native loading admission and saved cargo boundaries. They do not establish a fresh complete voyage, repeated deliveries or sustained habitation. UI checks are headless/VM; no rendered-browser or full-suite run was repeated.

This is a supply-policy extension, not a claim that sustained external settlement is complete. The ordinary gather/process/build/export journey, repeated supplied travel and habitation remain open. No automatic schedule creation, free supplies, generic production graph or broader route system is introduced.
