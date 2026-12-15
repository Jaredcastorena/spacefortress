# Staffed production and work orders

[Water recovery](water-recovery.md) uses these same staffed orders: one delivered waste and 40 work yield 0.5 water. It requires Production 2, 3 kW, breathable air above 40% and 5–45 °C; output may be hauled or collected with a water intake.

Implemented in `src/production.js`, with hauling in `src/industry.js` and crew assignment in `src/simulation.js`.

## Staffing

Refineries, farms, fabricators, atmosphere processors and medical synthesizers now require a crew member assigned to **Production**. Life support remains an automatic continuous service.

An operation is scheduled when a machine has ingredients (or an unfinished batch), output space, power and its required atmosphere. The operator walks to an adjacent work position before starting. Inputs move into the machine's batch only when actual work begins. Skill, morale, health and energy affect the work rate, and operators gain experience while processing. Recipe durations are work units, rather than a promise of the same elapsed time regardless of staffing.

The Botanist and Technician founders begin with level 3 Production, the Engineer with level 2, and other founders at level 0. All have the duty enabled initially. Existing work routines, medical needs, meals, rest and air recovery take precedence. A replacement operator continues the same batch and fractional progress. Workers are released when power, atmosphere, input/output conditions, a pause or other work prevents production.

Repairs, engineering service and dismantling can interrupt an occupied workstation. Automatic maintenance can also schedule service while an operation exists. The unfinished raw batch remains in the machine; removing the machine spills it through the existing inventory system.

## Current operator diagnostics

Workstations distinguish qualification from personal availability. A qualified crew member has the local presence, Production duty and recipe skill; fatigue, recovery, low suit air or other personal constraints can still prevent a new assignment. Structured production readings expose each qualified member's existing work-readiness reasons and the IDs currently personally available. The recipe inspector explains when no qualified operator is ready. An already assigned operator remains valid while able to continue; no job rules, costs or recovery thresholds change. Routes and site-specific travel still require their own checks.

## Workshop hours

Use [Daylight only](power-networks.md#daylight-only-work) under **Auto standby** when the colony needs its batteries for overnight life support. Workers can stock the machine during the night. This setting follows the workshop’s planet independently of crew shifts and production orders.

## Work orders

Staffed machines start on **Continuous / Low priority**. Available orders depend on the machine.

- **Continuous:** repeat while supplied and staffed.
- **Fixed batches:** complete the requested number of batches, then stop. The number includes an already active batch when the order changes.
- **Stock target:** produce until this site's available product plus promised batch output reaches the target. Consumption or new reservations can restart production.
- **[Refill a depot](workshop-supplies.md#refill-a-depot)** replaces water or air at one linked store, including its protected stock, exclusive machine requests and an optional extra quantity.
- **Supply construction** makes missing building materials for [local plans](construction-production.md).
- **[Supply flights](dispatch-production.md)** prepares air, food or fuel for pending standing trips at supported home workshops.
- **[Supply workshops and Supply life support](workshop-supplies.md)** follow local water and breathing-mix requests plus an optional extra target. Home atmosphere processors can include flight air.

Counts and targets accept whole numbers from 0 to 1000. Changing an order preserves a started batch, which finishes even if the new target is already met or the new batch count is zero. Use **Pause production** to stop work immediately. Cancelling an operation through the job API also pauses the machine. Neither action deletes its ingredients or progress.

Production priorities use the existing Low/Normal/Urgent assignment system. Changing priority preserves remaining batch counts and applies to the current operation and future batches. Priority affects the next free worker; it does not forcibly interrupt another active job.

Machines request up to two input batches, reduced to what a finite order still needs. Already delivered or carried ingredients remain physical supplies when the order changes. Output stays in the machine until hauled, consumed or [reserved for paid work](construction-output.md). Stock targets can exceed the 12-unit output buffer, so hauling is still necessary.

## Sharing water with the farm

If a nearby farm keeps taking the meltwater, select the **atmosphere processor** and set **Production priority** to **Urgent** before the next pickup. Leave the farm on **Low**. Watch the processor input, harvested food and the scrubber’s air supply. You can lower the priority again when you have enough air.

For two eligible staffed workshops drawing from the same depot, haulers prefer the higher production priority. At equal priority they prefer the shorter combined pickup and delivery route. Changing priority also affects operator assignments. Changing priority leaves water already in transit headed to its original destination. The depot minimum and crew buffer still apply.

In [one comparison](verification-status.md#sharing-water-by-priority), this change traded two harvests for 20 units of breathing mix. Priority sets who goes first. It guarantees neither a fixed split nor a steady overnight supply.

## Stock accounting

Targets count site depots, loose piles, machine output and cargo travelling to storage. They also count output promised by unfinished batches and queued operations, so two machines do not both start an unnecessary batch for the same target. The current machine's pending operation is excluded when checking whether that operation itself is still needed.

Inputs committed inside machines, reserved construction costs, job shipments and shuttle cargo/service stores are excluded from available stock. A target concerns usable product, not the total mass of that material in every future purpose. Output granularity can exceed a target by less than one batch; already started batches finish even if another source delivers enough stock meanwhile. Queued operations retain their promised output while waiting for staff.

## Controls and persistence

Select the workstation to open its existing inspector. It shows operator, status, inputs, batch, fractional work, output, completed count, order mode/amount, priority and pause/resume. The editor keeps its values and focus during UI refresh. Submitting applies the order; switching selection replaces the old editor. No new always-visible panel was added.

Schema **16** supports versions 1–15. Version-12 migration adds enabled Production duties, founder skill defaults, continuous orders and zero completion counters. It preserves existing ingredients, output, progress, health and work. Current saves retain work orders, assigned operators, fractional progress and batch counts. Operation jobs own no extra supplies: the machine already owns its input/batch/output. Validation checks order values, completion counters, unique machine assignments and agreement between operation work and machine progress.

## Evidence and limits

Original staffing/order verification recorded **252 passing tests**, including 16 staffing/order tests. They cover local operators and permissions, skill/training, interrupted work and replacement, exact finite batches, bounded deliveries, stock replenishment, shared targets, committed/transit inventory, revised orders, pause/cancel, engineering interruption, priorities, automatic life support, deterministic saves, migration and malformed state. Existing tests were updated where they assumed fixed-time automatic processing, zero background jobs or an idle crew member immediately after recovery; their recovery, material and interruption checks remain.

An isolated headless Firefox check verified the production inspector, an edit surviving periodic refresh, fixed/stock orders, priorities, pause/resume, saved values and the Production duty toggle. Screenshots were inspected and the scoped browser log had no runtime errors. The temporary server/browser were stopped.

Hydroponics and medical synthesis now have temperature limits that preserve interrupted batches; see [temperature and climate](temperature-and-climate.md). This remains one recipe per machine. Recipe queues, tools, quality, waste/byproducts, specialized industrial occupations and richer farming remain unfinished. Enabled idle machines still draw their rated power and accrue the existing powered-operation wear; explicit pause releases that load. Depot capacity, filters and hauling priorities now constrain output collection; see [depot storage](depot-storage.md). The wider conversion inventory is still active.

## Piped water for selected recipes

Inventory-mode water outlets use the selected recipe's water requirement together with the existing batch or stock target. A finite sunberry or fungal-stew order can therefore receive its complete water input through pipes. Existing ingredients and in-flight deliveries remain physical, and a changed future recipe does not rewrite a committed batch. See [plumbing demand and shipment claims](plumbing.md#inventory-adapters-and-hauling-claims).
