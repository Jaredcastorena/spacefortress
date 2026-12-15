# Local crew work shifts

Local checkpoint128 adds optional day and night shifts to the existing personal routines. The crew inspector keeps the controls inside a folded **Work shift** section. **Any time** removes the schedule restriction; it is the default for existing and newly recruited crew.

## Duty and the local clock

A day worker is available during their current planet's daylight; a night worker is available during its night. Floors and orbital sites use their parent planet's clock. The current planet, light phase and ticks until the next change are shown in the inspector. Transit has no local duty clock. See [planetary daylight](planetary-daylight.md) for calendar generation and compatibility.

Personal routines remain separate. **Off duty** always prevents new work. **Focus on work** defers voluntary breaks only during the assigned shift. Balanced needs, hunger, thirst, sleep, suit air, injuries, labor permissions and work areas keep their existing checks; being on shift is permission to work, not a guarantee of availability.

## Safe handoffs

At a shift boundary, an ordinary worker releases their job and takes native downtime. The job remains available to another worker with its delivered materials and progress intact. A workshop's paid batch is preserved. Uncollected routine pickups can be released; carried supplies are delivered through the existing ownership rules.

Active airlock traversal, rescue, patient care and personal recovery retain their custody until a safe handoff. Visiting expedition crew also observe their assigned shifts: uncollected salvage waits, while already-carried shuttle cargo still reaches the dock. Duty is rechecked after recovery finishes, before any new automatic pickup. An existing rescuer continues under the normal health and capability checks; new rescue assignments require an on-duty medic. A new expedition team must be on duty, but already committed boarding and return travel keep their explicit priority when the clock changes.

Only downtime created by scheduling is automatically cleared at the next shift or committed boarding opportunity. Voluntary breaks retain their own completion rules, and manual off-duty time continues until the player changes it. No schedule changes a personal routine, fills a supply, restores a need meter or creates an operator.

## Shared controls and persistence

`crew.shift {crew,shift}` accepts `any`, `day` or `night`. Living surface crew and actual residents physically at their local site can be configured. Player buttons and local agents use this same action. Invalid actions are atomic, and setting the existing shift emits no duplicate configuration event.

Save124 stores an optional crew `workShift` (`day` or `night`) and an optional `shiftRest: true` marker on scheduling-created leisure. Older saves admit neither field and gain no policy on migration. Duty itself is derived from the current clock and location rather than saved as a separate latch.

Observation61 exposes detached crew `derived.workShift`, normal work blockers and `definitions.crewShifts`. The `crew_work_shift` label identifies changes. Named events `crew.shift.changed`, `crew.shift.duty_changed`, `crew.shift.work_released`, `crew.shift.rest_started` and `crew.shift.rest_finished` record configuration, actual duty boundaries and handoffs with stable crew identities. Queries do not emit events or alter RNG.

## Scope and verification

All 133 focused and affected cases pass (41 new and92 affected). In the bounded integration scenario, a prepared tick218 sunset boundary and one finite ore input let the day operator start a paid batch at219, the night operator take over at220 and the refinery finish at230:12elapsed test ticks within the24tick cap. One ore became two alloy, progress was retained and saved continuation matched exactly. This fixture does not represent218elapsed colony ticks or sustained external habitation.

Arbitrary timetables, rotating rosters, seasonal calendars and general programmable automation remain open. [Verification status](verification-status.md) records the completed scope separately from those goals.
