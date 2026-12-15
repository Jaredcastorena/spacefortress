# Crew species and resource needs

**Checkpoint115 is verified within its scope:** 166 focused checks pass and compatibility is reconciled, with 3,443 distinct passes across the recorded scopes. This page describes the local implementation. [Verification status](verification-status.md) records completed work.

The seven existing alien body designs gain persistent species identities and different food and water needs. A thirsty species makes local water recovery more useful; a species with a larger appetite puts more pressure on farming and kitchens. Every profile trades one demand against the other.

## Native profiles

Rates below are points lost from the Fed or Hydration meter per 100 living ticks on a local map. They are need values, not quantities of stored food or water.

| Species | Existing body design | Fed decrease | Hydration decrease |
| --- | --- | ---: | ---: |
| Crestkin | Crest | 5 | 4 |
| Kettari | Mantid | 6 | 3 |
| Lenskin | Cyclops | 5.5 | 3.5 |
| Frondkin | Frond | 4 | 5 |
| Dustwing | Moth | 6.5 | 2.5 |
| Reedkin | Amphibian | 3.5 | 5.5 |
| Coilkin | Cephalid | 4.5 | 4.5 |

New-game founders keep their existing appearances and use the corresponding native profile. Recruitment offers show their species and needs before acceptance. An offer retains that identity through travel and arrival; changing roster order, role or clothing color does not change a person's body or consumption profile.

## Shared colony rules

Different drain rates feed the existing hunger and [hydration](hydration.md) systems. Crew still eat paid meal portions, walk to usable public water and receive native bedside care when dependent. Species grants no supplies, bypasses no reservation and changes no food or water conversion. Dead crew and crew in transit retain their existing paused-needs rules.

Energy, sleep, oxygen, gas safety, temperature tolerance, recovery thresholds, meal compatibility and waste production retain their current rules. This increment does not introduce detailed body chemistry or prove sustained settlement survival.

The existing hidden crew inspector and recruitment panel show species and need rates. Shared recruitment actions remain unchanged. Structured observations expose the stable identity, active profile and exact rates for players and local agents.

## Saved colonies

Colony schema113 adds `speciesId` and `needsProfile` to crew and active recruitment offers. Existing crew keep their prior body designs, current needs, physical inventories and consumption rates: 5 Fed and 4 Hydration points per 100 local ticks. An already contacted or inbound passenger keeps that same legacy profile. Newly contacted offers use native profiles.

Migration grants no resources and draws no random numbers. Original older saves must reject injected future physiology fields; current saves must contain known identities and profiles. Observation/recording48 exposes the new identity and rates. Focused migration, exact continuation and recording checks pass, and broader compatibility is reconciled. The historical skip and standing two-trip TODO remain; sustained habitation is still open.

[Crew life](crew-life.md) · [Recruitment](recruitment.md) · [Conversion inventory](conversion-inventory.md)
