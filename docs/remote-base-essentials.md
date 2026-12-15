# Power and growing at remote bases

The local development build extends stored-cell installation to remote batteries and fixes daylight recognition for sunberries on natural planetary outcrops. These support local production within the broader [external-planet development loop](../ROADMAP.md#external-planet-development-and-base-building).

## Install local power cells

Inspect a healthy battery and choose **Load power cell · 100 kJ**. The bank needs 100 kJ of free capacity and local workers must be able to reach the supplies and destination. Cells must already be physically available at that site, such as in a depot, ground pile or unloaded dock imports.

The order reserves one actual cell. Crew collect and carry it, then finish installation before the bank receives energy. The cell becomes 100 kJ in that bank and its site's energy ledger. Pickup holds, job priorities, installed floors and the existing hauling rules still apply. Cancellation, a removed bank or insufficient capacity preserve the cell through the normal refund and cargo rules.

Players and local agents share `power.discharge_cell {site?, x?, y?, z?}`. Omitted site selects home for compatibility. Omit both coordinates to choose an eligible local bank; a supplied position defaults to floor zero. The callable form is `dischargeCell(state, x, y, z, site)`. The inspector sends the selected bank's full location and rejects stale selections.

## Planetary plant daylight

Generated natural outcrop destinations retain their existing expedition classification. Their canonical planetary definition now also permits daylight growth. Sunberries can grow there when the existing daylight cycle, temperature and overhead exposure permit it. Cultivated beds still require finite water, and the existing planting, gathering, regrowth and food ownership rules apply.

Local checkpoint124 adds [planetary daylight](planetary-daylight.md): new frontier planets have deterministic local cycles shared by solar generation and light-dependent plants. Existing saved colonies retain their previous shared timing. [Local surface temperatures](planet-climate.md) now follow that cycle in new colonies, while older saves retain their previous thermal behavior.

Orbital wrecks and other destinations without that natural-surface capability retain their existing darkness rules. Home and surveyed planetary sectors retain their existing growth behavior. See [cultivation](cultivation.md) for water, growth and harvest rules.

## Saves and verification

Save105 permits remote `chargeCell` jobs; earlier schemas reject that new meaning before migration. Valid older saves retain their physical inventories and state. Observation39 includes the actual site, worker, job, consumed cell, injected energy and before/after bank charge in `power.cell.installed`; plant stage changes retain their existing semantic records.

Thirteen new and fourteen affected checks cover these changes. A bounded run also has crew collect one initially supplied cell at tick5 and finish installation at tick11, with four exact save boundaries, local energy accounting and reconstructable observations. Its remote mission and empty bank are supplied test conditions; it does not establish a fresh-colony expedition, cell harvesting or sustained habitation. This work is local and unreleased. [Verification scopes](verification-status.md).
