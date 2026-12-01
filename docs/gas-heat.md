# Heat carried by gas

Local save78 models the sensible heat of room gas and pipe/tank contents. Hot gas can warm a room; recovered cold gas remains cold until it mixes or exchanges heat. Inspect a gas pipe or store to see its temperature. Empty stores show Empty.

## Quantities and transfers

The existing structural heat capacity remains 20 units per room tile. Gas adds 0.2 units per gas unit, shared by oxygen, inert gas and CO2. Local save81 adds vapor capacity 1 and a 540-unit latent-energy offset per water unit. Room temperature in kelvin uses energy minus the vapor latent offset, divided by structural plus gas capacity. Pipe and tank temperature uses their gas capacity alone. Smoke remains a massless tracer for heat and pressure, while still consuming storage space.

Every gas parcel carries its proportional energy. Pumps, passive flow, risers, diffusion, filters, exhaust, leaks and dismantling retain species, smoke and energy ownership. Removing gas at its own temperature leaves the source room temperature unchanged. Incoming gas mixes with both the receiving gas and its structural mass. Room exchange solves the final mixed pressure rather than assuming the receiver stays at its original temperature.

Node pressure responds to temperature. Vents calculate the finite quantity needed at the actual inlet temperature and stop at their target or available supply. Gas stores also exchange a bounded amount of heat with their surroundings each tick. Pipes in walls and doors use their actual neighboring compartments and exposed sides; an enclosed partition is not an exterior heat sink.

Airlock admission predicts final pressure, oxygen availability, smoke and temperature using the available gas and its energy. Existing safety bounds and physical door checks remain authoritative. The prediction retains the existing mixed-reserve approximation; it does not promise that unequal pipe paths deliver an identical composition on every intermediate tick.

## Energy accounting and compatibility

The site ledger includes rooms, gas nodes and physical water in the environment or plumbing. It records gas energy crossing into these systems under `gasLoaded` and leaving under `gasVented`. A sealed shipment or suit holds its own energy. A transfer between a room and a suit therefore changes both owners by the same amount.

Topology changes preserve structural heat with surviving floor cells. Gas energy follows the actual gas redistribution over surviving room overlap. A completely removed compartment vents its gas energy; demolishing only part of a room does not erase the retained gas's heat.

Older saves first validate their original caches and ledgers. Migration preserves room temperatures, structural heat, gas quantities, supplies, people, jobs and RNG. Previously untracked room gas energy and 20°C node energy enter an explicit `gasInitial` baseline. Current saves require consistent thermal fields and a balanced combined ledger. No gas, equipment or supplies are created by migration.

Observation/recording12 adds node temperature/heat and room heat capacity. Gas-transfer events identify carried heat; diffusion records forward and backward heat. Player and agent commands retain the same controls and costs.

Local save82 adds [finite paid compression](gas-compression.md) to pumps, vents and extractors. Useful work heats the receiving gas; the rest of the paid allocation heats the actual drive room or is exported to space. These devices replace their former generic equipment-heating contribution, avoiding a second heat charge. Vents include the entire paid heat allocation when solving their room pressure target. `thermal.compression` records retained work alongside the existing equipment and gas-boundary counters.

This remains a game-scale model. Local save81 added [water vapor and retained condensate](water-vapor.md), with composition-aware transfer energy and pressure. Compression's focused primitive, integration/migration and safety checks pass. Focused follow-ups resolved all 50 initial compatibility failures. [Verification status](verification-status.md) distinguishes focused checks from ordinary colony endurance.

## Packaged breathing mix and suit oxygen

A staffed atmosphere processor turns one water into ten units of dry breathing mix after 25 work. The recipe abstracts the chemical conversion and starts the new gas at 20 °C. Before the processor seals the batch, it exchanges heat once with the room on its own deck until both reach the same temperature. A warm room loses the heat gained by the batch. A cold room gains the heat lost by the batch. The room ledger records those amounts as `packagingOut` and `packagingIn`. A processor outside a room seals its output at the reference temperature.

Sealed mix holds 21% oxygen and 79% inert gas. Splitting a packet divides its heat proportionally, and combining packets conserves their total energy. Tanks and scrubbers unpack the gas with that energy. A suit keeps only the oxygen portion when refilled from mix. A suit drawing from a breathable room takes oxygen at room temperature. A manual release uses the suit’s current temperature to determine how much gas the room can accept. The cargo inspector and the crew’s Emergency oxygen panel show temperatures in degrees Celsius.

Save85 uses 20 °C for older unmarked cargo and suits. Newly packaged gas can carry any supported temperature, including zero kelvin. Sealed cargo and suits are insulated between transfers.
