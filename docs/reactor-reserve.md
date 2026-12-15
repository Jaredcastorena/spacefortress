# Automatic reactor charge control

Local checkpoint130 adds optional battery reserve control to existing reactors. A configured reactor starts charging when its connected banks reach a lower threshold, then waits once they reach an upper threshold. Waiting consumes no reactor fuel and creates no new reactor heat. Stored heat still needs cooling.

## Configure an installed reactor

Open the reactor inspector and expand **Automatic battery reserve**. Enable the policy and choose whole-number start/stop percentages with `0 ≤ start < stop ≤ 100`. The suggested values are 25% and 75%. Disabling the policy restores the reactor's ordinary manual behavior.

The controller measures physical charge in working batteries on the reactor's actual circuit. Each usable bank contributes its full 120 kJ capacity; condition still limits the existing charge/discharge rate. Broken banks, disconnected storage, another site's batteries and carried power cells do not count.

- At or below the start threshold, request generation.
- At or above the stop threshold, wait.
- Between the thresholds, retain the previous demand.
- With no working battery on the circuit, wait.

On first configuration, the middle band starts waiting. Reconfiguration retains the existing demand unless the new thresholds change it. The inspector distinguishes the last committed demand from the next decision; inspecting a reactor does not advance its controller.

## Existing safety and resource rules

Automatic demand does not enable a manually paused reactor, change its output setting, create fuel or clear an overheat shutdown. Damage, fire, exhausted fuel and existing temperature limits still prevent generation. Resetting a cooled reactor remains an explicit action. Fuel deliveries keep their existing owners and hauling rules while the controller waits.

Connected reactors evaluate their own policies against the same physical bank charge. Existing priorities, charging rate limits and curtailment still apply, so simultaneous reactors can overshoot a threshold within one tick. This controller does not promise zero curtailed generation or optimal fuel dispatch.

Power previews evaluate the circuit without spending anything. If a breaker trips or a fuse blows, the resulting circuit is assessed again. Only the final advancing power plan commits automatic demand and consumes fuel. Solar charging, load changes, physical power risers and disconnection therefore affect the next decision through the existing electrical network.

## Shared controls, observations and saves

`reactor.reserve {site,x,y,z?,enabled,startAt,stopAt}` is shared by the player and local agents. Optional `z` defaults to the landing deck. Both thresholds remain required when disabling. Definitions expose `reactorReserve` rules; tile observations expose optional `reactorReserve` state and detached `derived.reactorReserve` measurements under the `reactor_reserve` label.

Named events distinguish configuration, removal, automatic start and automatic stop: `reactor.reserve.configured`, `.removed`, `.started`, and `.stopped`. Automatic transitions are simulation events, not additional replay commands.

Save126 stores an optional policy only on its actual reactor tile. Older colonies and new unconfigured reactors retain manual operation without a new field. Loading preserves the saved demand; it does not silently recompute the latch or grant fuel.

## Verification boundary

All **160 distinct focused and affected cases pass**, including 35 new cases. The bounded integration uses explicitly prepared installed hardware, failed solar panels and two fuel transferred from colony stock. It completes charge/hold/restart at tick 8 under its 12-tick cap, consuming 0.015 fuel for 30 electricity and 18 heat. Holding consumes no reactor fuel and produces no new reactor heat; stored core heat still evolves through ordinary cooling.

Strict save admission and a genuine schema125 continuation pass. Saved controller state, recordings and action replay continue exactly. Existing reactor, power, breaker/fuse, floor, workshop-reserve and inspector cases pass, and an independent static power review found no blocker within its scope. The source remained unchanged during verification, with no failures or repeated cases. This does not establish a fresh construction chain, full-night endurance or sustained external settlement.

[Reactors and cooling](reactors.md) · [Power networks](power-networks.md) · [Workshop battery reserves](production-power-reserve.md) · [Verification status](verification-status.md)
