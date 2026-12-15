# Visiting merchants

Local checkpoint139 records the delivered [ore composition](ore-composition.md) as `receipt.oreComposition` on graded exports. Fully pooled and historical ore receipts stay empty. Six ore still buys three alloy.

The Tether Exchange supplies a finite cargo on request. Open Trading in the home overview and contact a merchant. An inbound vessel takes 30 ticks to reach the ground shuttle pad, then stays for 240 ticks. If the pad is destroyed, burning or blocked, it can wait for up to 120 extra ticks. Another contact becomes available 300 ticks after departure.

Newly contacted merchants bring six components, two power cells and twelve alloy for buying colony exports. Trading shows what the colony gives and receives, with the remaining stock for each payout.

| Exchange | Colony gives | Colony receives |
| --- | --- | --- |
| Components | 4 alloy | 2 components |
| Power cell | 8 alloy | 1 cell |
| Export provisions | 4 food | 3 alloy |
| Export ore | 6 ore | 3 alloy |
| Export ice | 4 ice | 2 alloy |

These are initial balance values. After three completed purchases or exports, component and cell purchases cost one less alloy. Export quantities stay fixed. Payments received by the merchant do not replenish its twelve-alloy payout reserve.

Ordering an exchange reserves reachable colony materials. A crew member with Hauling enabled collects the payment, carries it to the pad, then performs eight work. Completion transfers the actual payment out of colony custody and releases the finite payout onto the pad for ordinary hauling. It raises the faction relationship and records the visitor, worker, job, goods and price in history.

Provisions may contain raw food or prepared meals. Reserved, carried and delivered food keeps aging. Spoiled portions become waste through the normal food system, and the job requests replacement supplies before it can pay out. Cancellation refunds the portions that still exist. Food receipts retain the portions' composition, age and meal identity at the handoff; ice receipts retain the actual exported energy. These are historical transfer records. Merchant receipts are cumulative acknowledgements of outward custody, unavailable as colony stock; the ship's internal storage is outside the active colony simulation.

Cancelling a pending job uses the normal material refund path. When a visitor leaves, unfinished exchanges are cancelled and remaining merchant stock leaves with the vessel. Damage or fire at the pad prevents a new exchange from completing.

The registry is created by first contact and persists across travel and reload. Save89 validates the visitor catalog, faction history, typed receipts, finite stock accounting and outstanding jobs. Existing merchants from earlier saves keep their original components/cells and purchasing rules. They gain no retroactive alloy; a subsequent contact brings the expanded catalog. Prior history and chronicle entries remain intact.

Shared actions are `trade.contact` and `trade.order`. The latter accepts `offer` as `components`, `cells`, `export-food`, `export-ore` or `export-ice`. Observation23 exposes buy/sell direction, finite payout stock, food replacement status and saved receipt data through the existing trade diagnostics. `trade.exchanged` carries catalog/receipt fields for expanded-catalog exchanges and links to the persistent chronicle. Payment collection and delivery keep their existing named inventory movement records.

This is the first merchant faction. Broader diplomacy, currencies, changing markets, other trade routes and institutions remain roadmap work.
