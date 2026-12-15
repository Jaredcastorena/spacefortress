# Workshop supply routes

Local development save92 and observation/recording26 add input and output routes to production machines. Open a machine inspector and expand **Supply routes**. Choose source depots or dock imports for inputs, and destination depots for output. Each address includes its floor. Apply the choices through the same `production.links` action used by local agents.

Each side has three states:

- **Unrestricted:** existing hauling rules choose eligible stores.
- **Chosen stores:** only those stores can supply new input pickups or receive new output pickups.
- **Chosen stores with no selection:** hold new pickups on that side.

Crew still walk to the physical source, collect finite stock and deliver it. Normal priorities, paths, production demand, depot filters and capacity remain in force. Selection order does not set priority. Links do not reserve all stock for a machine or guarantee available workers. Construction, freight, personal needs and emergency consumption keep their own rules.

Editing a route releases affected pickups that have not collected anything. Cargo already being carried keeps its original delivery and recovery rules. Existing machine inputs, paid batches and outputs remain owned where they are; holding inputs does not pause an already-funded batch. The same input rules apply to automatic production and life-support machines. Sanitary-only waste output retains its existing behavior.

Saved links retain a removed store's address and display it as unavailable. They never silently become unrestricted. To apply new choices, remove unavailable selections or rebuild the corresponding store. Removing a machine uses the existing inventory spill rules and removes its links with it.

The optional machine field is `supplyLinks: {inputs, outputs}`. Each list can be null. Input entries are `{x,y,z,kind}` with `kind` equal to `stock` or `imports`; output entries are `{x,y,z}`. Entries must be unique, on an installed floor of the same site and distinct from the machine. Genuine older saves gain no invented routes.

Observations expose detached `derived.productionLinks`, including unavailable-store diagnostics and input/output holds. Changes use the `production_links` system label. Events `production.links.changed` and `production.links.pickup_cancelled` identify the machine or worker and physical endpoints; cancelled intent is not reported as moved inventory. [Verification scope](verification-status.md).

Direct [paid-job output reservations](construction-output.md) use only unrestricted producer outputs. Chosen-store and held output policies continue to control fresh withdrawals; already paid and carried supplies keep their custody.
