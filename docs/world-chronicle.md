# Persistent world chronicle

Development save88 adds a durable record of observed colony milestones. The **Log** drawer contains a collapsed history view with transient filters. Viewing or filtering history does not advance time, alter resources or consume random numbers.

The chronicle records paid satellite launches, preparation of surveyed destinations, actual remote arrivals, first settlement assignments, newcomer arrivals, recognized crew deaths, merchant contacts and completed exchanges. Entries link actual sites, planets, people, routes and faction transactions. They record observed outcomes and supplied quantities; they do not infer a cause of death or generate ancient civilizations.

The ledger is created on its first supported event. Valid older saves keep their existing people, worlds, trade history and physical stores without invented retrospective entries. A crew member already marked deceased in an older save does not acquire a fabricated death date. A newly recognized death is dated at the existing simulation cleanup that recognizes it.

## Retention and continuity

Each entry has its own monotonically increasing `chronicle-N` identity, independent of the colony's entity counter and RNG. The newest 256 detailed entries are retained. The ledger exposes the total recorded count, retained count and number dropped. Counts by milestone type, first observed visits and per-crew death identities survive pruning; those maps are bounded by the actual site catalog and crew roster. Other older narrative detail is no longer available from this ledger. Existing merchant transaction history remains separately owned by the trade system.

Saved entries have strict typed fields, known entity references and ordered ticks. Loading validates the sequence, bounded retention, counters and milestone references. Malformed or future-schema history is rejected rather than silently repaired. The chronicle does not establish a complete account of activity before recording began.

## Simulation and agent interface

The simulation's semantic event path updates the chronicle whether the optional training recorder is on or off. The recorder remains separate, local and optional. A recorded semantic event that creates a history entry includes its `chronicle` ID. Observation22 contains the persistent ledger on the colony and a compact `colony.derived.chronicle` summary. Recording and inspection must leave game state and RNG identical to an unrecorded run.

`chronicleStatus(state, {site, actor, kind, limit})` returns a detached, newest-first view. Filters select retained records; milestone totals describe the full recorded interval. The default result limit is 50, with a maximum of 256. Read-only interface filters are UI state, not gameplay commands.

This is a foundation for connected world history and later faction systems. Generated civilization history, institutions, cross-campaign continuity and direct-character adventures remain unfinished. [Verification status](verification-status.md) distinguishes implemented behavior from the checked scope.
