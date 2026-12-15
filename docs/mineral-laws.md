# The SPACEFORTRESS periodic chart

These are fictional laws for a colony simulator. The element names, symbols, reactions and numerical scales belong to the game.

Open **Build → Construction material → Periodic chart**. Select one element in each column. The chart predicts the resulting formula, tool performance, thermal conduction, damage, curing window and work. Changing a chart cell spends nothing and leaves your build order alone. Selecting a construction material resets the preview to that formula.

Try **Ky · Io · Vy · Ko** to see Sunwire. Now replace just Ko with Um. The harder anchor cuts predicted wear from 1 to 0.25 without slowing the edge. The extra three period shifts cost six more work. This combination has no workshop recipe yet. The chart solves 256 combinations and the colony can manufacture four.

## The four families

| Period | Spine +2 | Thread +1 | Veil −1 | Anchor −2 |
| --- | --- | --- | --- | --- |
| 1 | Va · Varyn | Lu · Lumet | Mi · Miren | Ko · Korr |
| 2 | Ta · Talar | Si · Silune | Ae · Aevin | Du · Durn |
| 3 | Br · Brannic | Io · Iorin | Ne · Neral | Or · Orrel |
| 4 | Ky · Kyrith | Za · Zaffir | Vy · Veylin | Um · Umbril |

**Neutrality and occupancy.** Each solid cell has four distinct sites. Their charges must cancel. Two spines and two anchors would cancel electrically but leave the thread and veil sites empty, so that combination cannot form a solid.

**Period shifts.** Compression can move an element along its own column. It cannot change its family. Write the four periods as S, T, V and A in chart order. A new lattice needs E = S + T + V + A − 4 shifts from the relaxed state. Each group of up to four shifts requires a binding layer. The layer count L is E / 4 rounded up.

**Cutting and fatigue.** A spine sets the edge speed. An anchor resists abrasion. A vein has hardness H = (S + A) / 2 using its own periods. For a tool of quality Q, use the tool’s periods in these rules.

- Speed multiplier = 1 + (S / 4) × (1 + 0.1 × (Q − 1)) / (1 + max(0, H − S)).
- Condition spent per unit of assisted work = (1 + max(0, H − A) / 2) / A.
- For other matching work use H = 0. Bare hands retain their normal rate. An edge that breaks during a stroke leaves the remaining time to hand labor.

**Heat and fracture.** Threads conduct heat. Mismatch across the veil scatters it. A solid slab, closed door or wall conducts T / (1 + 3 × |S − V|) times the alloy rate. Walls and doors take 3 / (1 + 2A) times the original damage. Damage to a cable on the same tile is independent. Openings and damaged seals still leak heat through their own paths.

## Thermal cycling test

Open **Build → Construction material → Periodic chart → Thermal cycling test**. Pick one element in each family and set a temperature swing and a cycle count. Each fresh sample starts at 100% condition. The first column of measurements shows the loss from heating once. The last column includes both heating and cooling on every cycle. The experiment spends no supplies, changes no build orders and leaves the colony untouched.

Try a 58 °C swing with alloy. Each one-way change costs eight points of condition. Six full cycles leave four points. The next heating step breaks the sample through fatigue. Increase the swing to 72 °C and it breaks on the first heating step through shock.

| Sample | No wear through | Shock at | Loss on first 40 °C rise | After ten 40 °C cycles |
| --- | ---: | ---: | ---: | ---: |
| Alloy | 18 °C | 72 °C | 2.42% | 51.6% |
| Composite | 22 °C | 78 °C | 2.16% | 56.8% |
| Sunwire | 18 °C | 96 °C | 1.21% | 75.8% |
| Frostglass | 30 °C | 90 °C | 0.8% | 84% |

Frostglass can absorb a larger swing without wear. Sunwire resists a sharper shock. Try a 90 °C rise to see that tradeoff. The slider specifies how much the **sample itself** changes temperature. Conductivity still determines how quickly installed material transfers heat.

For a lattice with spine, thread, veil and anchor periods S, T, V and A, let G = |S − V|. The following fictional rules govern the sample.

- Anchors strain reversibly through a span of E = 12 + 6A − 2G degrees. Mismatch reduces this elastic range.
- Threads spread abrupt changes. A one-way span of H = E + 36 + 12T + 6A − 4G degrees or more causes immediate shock fracture.
- For a span D strictly between E and H, subtract (D − E)² × (1 + G) / (100 × (A + T)) condition points. Stop at the first fracture.

Only changes in direction split a temperature history. A rise from 0 to 40 °C has the same effect whether it happens in one reading or forty. Waiting at the peak adds no wear.

## Installed thermal wear

Select a tile and open **Construction materials**. The floor slab and the wall or door above it have separate temperatures and conditions. New construction bonds the chosen material automatically. To start tracking a starter layer with no recorded material, open **Bond existing alloy** and pay one alloy. Tracking starts at the first thermal reading after installation. Older saves accrue no retroactive wear.

The chart uses a prescribed swing. In the colony, the material warms or cools gradually. Walls and doors average the distinct rooms they face, counting the exterior once when exposed. Floors use the room above the slab or local outdoor temperature, averaged with a room directly below when present. Stair openings keep their own heat path.

Each tick, a wall or door closes a fraction k / (4 + k) of the temperature gap. A slab closes k / (8 + k), where k is the material’s relative conductivity. The room heat ledger accounts for the thermal mass. The layer reading tracks exposure without storing extra energy. The chart evaluates each completed swing. An installed layer fails as soon as a reading reaches the shock or fatigue threshold, even if the temperature keeps changing.

As condition falls, insulation weakens. A worn solid layer adds 0.2 times the square of the worn fraction to thermal conductance. A failed wall or door loses its seal. A failed floor passes extra heat between rooms or to the exterior while supporting the equipment above it.

Use **Condition & service** to order a repair. Crew deliver the material’s repair supplies and restore that layer to 100% at its current temperature. Repairing a damaged wall or door also restores its seal. A slab repair leaves equipment and its service history alone. Saving during a temperature swing or a repair preserves progress.

## Which seam should I mine?

Inspect a vein or impact deposit, then open **Compare mining tools here**. Hardness changes tool performance. It leaves finite ore quantities and the seven units of work per cut intact.

| Natural mineral | Formula | Hardness | Alloy wear per cut | Frostglass wear per cut |
| --- | --- | ---: | ---: | ---: |
| Miststone | VaSiVyKo | 1 | 7 | 1.75 |
| Emberite | TaLuNeDu | 2 | 10.5 | 1.75 |
| Duskshale | BrZaMiOr | 3 | 14 | 1.75 |
| Starfall | KyIoAeUm | 4 | 17.5 | 1.75 |

These costs assume an intact edge lasts the full cut. A quality-one Sunwire tool cuts Starfall at twice hand speed, spending 17.5 condition. A Frostglass edge cuts it at 1.0625 times hand speed and lasts ten times as many work units. A remote site short on repair supplies has a reason to accept slower mining.

The site ID, deck and three-by-three coordinate patch determine the exposed mineral without consuming simulation randomness. Existing world generation determines which tiles are rock or ore. Identical site IDs and coordinates across seeds share a mineral type. An impact places Starfall over the original material. Exhausting it reveals the original seam if one exists.

**Ore custody.** [Ore composition](ore-composition.md) now follows physical material through hauling, storage, split deliveries and refinery batches. Older stock with no known assay remains pooled. Use [depot ore rules](ore-composition.md#keep-seams-separate) to keep incoming minerals apart. Refining yields standard alloy.

## Production and use

One ore contains two cells. Depending on hardness, a powered refinery spends 20–26 work to separate them into two alloy. A fabricator binds three alloy into one component for 45 work. These are accounting units inside the existing physical stocks. There is no separate stock of free elements.

| Material | Formula | Tool inputs | Production skill | Work | Cure °C | Conductivity | Damage taken |
| --- | --- | --- | ---: | ---: | --- | ---: | ---: |
| Alloy | VaLuMiKo | 2 alloy, 1 component | 0 | 24 | 5–40 | 100% | 100% |
| Composite | TaLuNeDu | 2 alloy, 2 components | 3 | 32 | 5–40 | 25% | 60% |
| Sunwire | KyIoVyKo | 2 alloy, 3 components | 4 | 40 | 19–40 | 300% | 100% |
| Frostglass | VaLuVyUm | 2 alloy, 3 components | 4 | 36 | 5–22 | 10% | 33⅓% |

- A mining tool and an engineering kit share the same recipe cost. Each takes two alloy, one component plus L additional components, and 24 + 2E work. With layers, required production skill is L + 2.
- The minimum die temperature is 5 + 7 × max(0, S − 2) °C. The maximum is 40 − 18 × max(0, |S − V| − 2) °C. The workshop uses its local temperature. A power outage or an unsuitable room interrupts work while preserving committed inputs. Selecting another recipe affects the next batch.
- A floor, wall or door costs its usual alloy plus L components. Multiply normal work by 1 + E / 8 and round up. Structural repair takes one alloy, L components and 5 + 3L work. Existing dismantling rounds each half-cost down.
- A tool keeps its identity through wear and repair. Repair consumes one alloy. [Reclamation](tool-reclamation.md) destroys the tool and returns one alloy plus L components, spending eight fewer work than manufacture. Four cells are lost per reclaimed tool. Tool condition measures serviceability, separate from the cell inventory.

The numbers are proposed balance choices. The system does not simulate free-form industrial synthesis, ore separation, material phase changes after manufacture, or the energy of individual nuclei. Existing power and thermal networks still own electrical consumption and heat transfer.

## Local agents and recordings

The chart arrived in save 133 and observation 70. Ore composition uses save 134 and observation 71. Existing recipes and material IDs retain their original costs. Older saves cannot introduce the new material or recipe IDs before migration.

- `definitions().minerals` contains the chart, ores, lattice profiles and cell counts. `analyzeLattice(['Ky','Io','Vy','Ko'])` is the same read-only solver used by the chart. Invalid formulas throw without changing the simulation.
- `production.recipe` accepts `sunwire_pick`, `sunwire_kit`, `frostglass_pick`, `frostglass_kit`, `reclaim_sunwire_tool` and `reclaim_frostglass_tool`. The existing construction controls accept `sunwire` and `frostglass` for floors, walls and doors.
- Check tile `derived.extraction.assay` for the source and quality-one cutting rates. Crew `derived.tool` includes the current matching seam adjustment. Workshop `derived.production.minerals` describes expected cell flow and, where applicable, local temperature and limits.
- `resource.extracted` records the original mineral ID and formula. `tool.used` records the mineral, actual assisted work, multiplier and wear on an ore cut. `production.minerals.converted` records process, recipe, input cells, output cells and loss on completion. These are observations of the simulation.

See the [implementation](../src/mineral-laws.js), [workshop tests](../tests/mineral-integration.test.js) and [verification notes](verification-status.md).
