# Crew hydration

**Checkpoint114 verification is complete:** 140 distinct focused cases pass, compatibility is reconciled, and 74 targeted checks pass after the final patient-care fix. Sustained external-base habitation remains open. [Verification status](verification-status.md). This page describes the local implementation.

Crew need drinking water alongside food, sleep and breathing air. Hydration starts at90. [Crew species](crew-physiology.md) determine the local decay rate for new native profiles; existing saved crew retain the earlier0.04 per-tick rate. Transit keeps the existing paused-needs behavior; departure and arrival do not refill hydration.

## Getting water

Below35 hydration, crew interrupt ordinary work and seek usable public water. Boarding crew seek water below40. Critical thirst below10 can interrupt other recovery, while air and temperature emergencies retain priority. Dependent patients finish an already opened meal through the existing care rules instead of leaving care to seek water. Drinking recovery continues toward85.

Water must be fully liquid and between0 and45 °C. Frozen, mixed-phase or hot packets need physical processing or tempering first. Crew walk to an actual stockpile, intact dock import store or loose pile on the correct floor. Held supplies and quantities claimed by haulers remain protected. Machine output must first be hauled into public storage or moved through the existing plumbing and storage systems.

Each drinking tick consumes at most0.25 water; a smaller available portion or remaining need consumes proportionally less. One water restores200 hydration, capped at100. Supplies assigned to jobs, shuttle loading or carriers are never treated as public drinking stock. Interrupted work retains its physical materials through the normal release and set-down rules.

## Establishing a resident base

Habitat commissioning requires **one unit of drinkable public water per proposed resident**. The same liquid and 0–45 °C checks apply, along with local physical reachability, withdrawal holds and pickup claims. Water still in machine output, tanks or transport is not yet a public drinking reserve. This starting threshold is not an endurance prediction and does not change individual consumption rates. [Habitat readiness](staffed-orbital-outpost-design.md#readiness-measures-the-current-habitat) explains the shared settlement checks.

## Care and work

Immobile patients and crew occupying a medical cot can receive a **Give water** care order. The ordinary medicine job reserves0.25 suitable water, requires physical delivery and takes4 work. Automatic care requests water below45 hydration. Explicit cancellation delays automatic retry by120 ticks. Moving or recovering patients, interrupted carers and cancelled work retain the existing refund and cargo rules. Food and water care orders are separate.

Below35 hydration, crew are not ready for ordinary work or medical treatment. Treated-injury recovery and ordinary healing require hydration above40. At zero hydration, dehydration can cause injury through the existing health system. Emergency return and patient evacuation retain their native travel rules; able outbound or onward passengers must reach40 hydration before departure.

A working expedition automatically recalls when a selected return passenger falls below25 hydration and cannot recover locally. Local recovery requires both reachable usable water and safe shelter. Held or unreachable water cannot satisfy that check. A resident outside the selected return roster does not trigger the visitors' recall; selecting that resident for return includes them in the safety check.

Hydration appears in the existing hidden crew inspector and roster. Bedside **Give water** uses the shared `job.order` action with kind `hydrate` and the patient ID. Players and local agents use the same rules.

## State and recording

Colony schema112 introduces each crew member's hydration percentage and medical water-care retry time. Valid older colonies begin at90 hydration with no newly created water, cargo or jobs. Older schemas reject injected new hydration fields, drinking intents or water-care jobs before migration. Current saves must contain valid fields and retain actual source, carried and delivered water ownership.

Observation/recording47 exposes hydration and its derived state. `crew.water.consumed` records the actor, source, finite amount and heat, prior/resulting hydration and personal or bedside use. `crew.hydration.state_changed` marks transitions among hydrated, thirsty, critical and dehydrated states. These are observations, not training rewards or inferred causal explanations.

Drinking removes a real water packet and its heat at an explicit biological boundary. Body heat, detailed water metabolism and water-derived waste are not modeled; drinking creates no replacement supply. The [water reclaimer](water-recovery.md) remains a separate finite production process.

[Crew life](crew-life.md) · [Production and water recovery](water-recovery.md) · [Roadmap](../ROADMAP.md#external-planet-development-and-base-building)
