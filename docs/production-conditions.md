# Conditional work orders

Local development save93 and observation/recording27 add **Start conditions** to staffed workshop inspectors. Add a resource, choose **At least** or **Below**, enter an amount, then apply the rules. Every rule must be met before a new batch can start. Removing all rules restores ordinary unrestricted starts; normal recipe, work, power and environmental requirements still apply.

For example, a refinery can require at least five available ore and fewer than forty alloy. Moving its ore from storage into a worker's hands or into that refinery's waiting input does not change the eligible amount. Committing one ore to a batch removes it from availability for future batches. That paid batch still finishes even if its commitment made the condition false. Later batches wait for replenishment or a rule change.

Counts cover actual packaged supplies throughout the same site and every installed floor:

- Reusable depot stock, drops, dock imports and machine outputs count once.
- This workshop's waiting input and actual cargo being carried to it count. Storage-bound or unassigned cargo also counts.
- Uncollected claims for other consumers reduce availability at their physical source. Storage transfers and this workshop's own input claims preserve the count until physical consumption or commitment.
- Other machines' inputs and active batches, job reservations, shuttle/service stores, equipped possessions, opened meals and unpackaged gas or water do not count. Future production does not count.

The rules do not reserve supplies globally or promise a reachable hauling path. Another consumer may use available stock before the workshop does, so the workshop rechecks before committing ingredients. Existing stock targets separately account for promised output; start conditions deliberately measure actual supplies.

Unmet conditions stop new input pickups and the shared demand used by pipe-fed refills. They preserve delivered ingredients and cargo already being carried. An affected uncollected pickup is released without moving its goods. Conditions remain when changing a recipe or order, and disappear with a removed machine under the existing inventory spill rules. Automatic and life-support machines keep their existing controls.

The shared player/agent action is `production.conditions({site,x,y,z,conditions})`; omitted owner `z` means floor zero. Optional `machine.productionConditions` holds at most eight exact `{resource,operator,amount}` rules. Operators are `at_least` (`>=`) and `below` (`<`), using direct comparisons. Amounts are finite from zero through one million; tools and keepsakes use whole quantities. Each resource/comparison pair is unique. Both comparisons can define a band; contradictory bands simply wait. Old saves acquire no invented conditions.

Detached `derived.productionConditions` reports each rule's available amount and result, the combined result and whether ingredients are already committed. Raw and derived changes use the `production_conditions` label. Typed configuration and pickup-cancellation events identify actual owners and assessments. A `production.conditions.blocked` event accompanies an uncommitted operation released for that specific reason. Configured `production.batch.started` events retain the admission assessment before extraction, without inferring later causality. [Verification scope](verification-status.md).
