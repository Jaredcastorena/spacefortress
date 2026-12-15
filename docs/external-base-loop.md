# External-planet production and base expansion

This bounded journey connects supplied travel, native mining, local staffed production, paid construction and deliberate exports at an existing planetary landing. It uses ordinary initial colony stores and shared controls. It does not provide a sealed habitat or prove sustained settlement.

## Finite work kit

For seed 74219, the already surveyed outcrop on the first frontier planet has a dock and native ore. The standard 18-unit hold carries 14 alloy and 4 air. The alloy pays a depot (2), a refinery (6), its separate floor (1) and an adjacent solar array (5). Adjacent electrical equipment connects without a cable. The air remains finite; four units are only 8.4 suit points shared across the crew, not a long-term breathing supply.

The Miner and Technician retain their native skills. Shared labor/routine controls assign hauling, mining, construction and production. Initial machines are paused to preserve finite transport supplies, as in the existing route tests; that setup makes no claim about ordinary home-colony endurance. Travel still pays its actual fuel, food and suit-refill costs.

## Local resources fund expansion

Disable automatic shuttle collection of ore/alloy so local production retains them. After physically unloading, build the paid depot, refinery floor/refinery and adjacent solar array. Select one fixed refinery batch. Mine the native ore cell: five ore move through a real pile, depot and machine input. One staffed batch consumes one ore and produces two alloy. Local daylight supplies the power; night can delay operation.

All imported alloy has already paid for the work kit. One locally produced alloy then pays for a separate floor. The other is physically loaded at the remote dock, brought home and unloaded. A second actual visit must retain the base, the depleted ore cell and the four remaining ore; neither travel nor saves may recreate their supplies or restore building condition.

## Acceptance boundary

With checkpoint135 [paid-job supply assistance](job-supplies.md) enabled, the complete finite loop **passes at tick 465 using 86 shared commands**. The only setup addition is the shared assistance-enable action; seed, crew, resources, positions, assertions and the original 800-tick/128-command totals and stage caps remain unchanged. The original failed run is preserved below.

| Assisted stage | Tick |
| --- | ---: |
| Engineering kit loaded | 25 |
| First external arrival / kit unloaded | 74 / 85 |
| Paid bootstrap / native mining complete | 104 / 109 |
| One local refinery batch complete | 356 |
| Locally paid expansion / surplus loaded | 363 / 368 |
| Home return / surplus unloaded | 399 / 406 |
| Second external arrival with persistent base | 465 |

All seven crew survive. Ore/alloy conservation, depleted ore and retained building condition, exact production/final save roundtrips, semantic endpoint events and complete bounded recording-window reconstruction pass. The revisit takes 59 ticks, below its unchanged 120-tick limit. This verifies a finite supplied loop at an existing landing; sustained habitation and the separate automatic two-trip supply acceptance remain open.

### Original checkpoint134 run

The first bounded run completed local production, expansion, surplus export and home unloading, but failed its revisit stage while the second departure was still loading at the fixed 120-tick limit. No deadline was extended and no supplies were granted.

| Observed stage | Tick |
| --- | ---: |
| First arrival on the external planet | 171 |
| Paid depot, refinery/floor and solar setup complete | 210 |
| Five native ore extracted | 215 |
| One local refinery batch complete | 356 |
| Local alloy pays for the expansion floor | 361 |
| Remaining alloy physically loaded for export | 366 |
| Crew return home | 397 |
| Exported alloy physically unloaded home | 403 |
| Second departure remains in loading at the stage limit | 523 |

The stopped loading job has 30 air staged and still owns 1.285714 air, 5 fuel and 2 food at its source. Supplies are reserved and one assigned worker is making deliveries; this is ordinary serial progress, not evidence of a missing inventory or deadlock. Checkpoint135 subsequently adds the reusable, optional supply assistance policy and verifies the fresh assisted run above.

All seven crew remain alive. The run uses 85 shared commands and 523 simulation ticks, below its overall limits of 128 commands and 800 ticks. The tighter revisit stage limit still fails. Production-state save roundtrip and complete bounded recording-window reconstruction pass; final revisit, condition/depletion persistence and final-save assertions did not execute in that original run. This is one failed full acceptance case with demonstrated intermediate results, not a passing full-loop claim.

The input and every action are retained by the local test evidence. The scenario contains no synthetic terrain, resource, crew, clock or skill edits. See the [integration case](../tests/external-base-integration.test.js) for its fixed setup and assertions.

This is an existing surveyed landing. Paid satellite deployment, virgin-sector landing infrastructure, complete habitat construction, sustained habitation and automatic resupply remain separate milestones.

[Regional travel](procedural-maps.md) · [Construction plans](construction-plans.md) · [Producer-output supplies](construction-output.md) · [Remote freight](remote-freight.md) · [Verification status](verification-status.md)
