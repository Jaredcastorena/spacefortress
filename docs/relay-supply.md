# Relay K-07 challenge

Get 25 units of breathing mix, two food, two water and one component to the wreck. Bring both travelers home and keep the starting habitat breathable through the second night. The shuttle holds 18 units, so one trip cannot finish the job.

## Start at tick zero

[Download the opening save](https://github.com/Jaredcastorena/spacefortress/releases/download/v0.1.16/spacefortress-v0.1.16-relay-k07.json) and open the [game](https://jaredcastorena.github.io/spacefortress/). To generate the same opening from the [source](../README.md#play-locally), run this once with Node.js in the project root. Pick a new output name if the file exists.

```sh
node tools/relay-supply.mjs relay-k07.json
```

**Export your current colony first.** Import replaces the active colony and the game autosaves. Use **Game menu → Import save** and choose the new file. The game opens paused. The generated save needs v0.1.16 or a compatible newer build. The v0.1.15 game cannot load it.

## What to watch

1. Inspect the shuttle at (16, 11). Open **Standing supply orders → Current stock & next load**. The first load is all breathing mix. The order checks again 60 ticks after the crew returns. Haulers can help with shuttle supplies and prepare the next shipment while the crew is away.
2. Inspect the building job at (12, 8). The colony must spend four alloy and one component on the second battery. The two full banks together store 240 kJ. A 3 kW scrubber needs that entire amount for 80 dark ticks. The farm and refinery have daylight and standby controls enabled.
3. Inspect the scrubber at (7, 7). [Meter breathing mix](atmosphere.md#meter-breathing-mix) limits fresh supply while the room is safe. The south door uses Quick seal to reduce leakage.
4. Start time. Follow **Completed trips** on the standing order and check the room at dawn. For a first run, leave the orders alone. For a harder challenge, plan to replace the water and breathing mix spent on the route.

The [standing order](standing-supplies.md#protect-home-reserves-from-flight-costs) keeps 30 air, eight food and four fuel at home when booking cargo and flight costs. Other work can consume those reserves afterward. This is a supply drop to an unoccupied dock. Establishing a resident base takes more work.

## Replay the opening

[The generator](../tools/relay-supply.mjs) creates seed 74219 with regional schema 2 and issues nine ordinary orders through the shared controls. It advances no time and adds no resources. Importing the save requires no background script. The colony runs on its own once time starts.

See the [two-night flight log](verification-status.md#relay-k-07-through-two-nights) for the observed schedule and limits.
