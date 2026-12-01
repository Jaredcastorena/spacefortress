# Depot item sorting

Development save96 adds an **Item sorting** section to the existing depot inspector. Resource acceptance, room rules, delivery limits and total capacity still apply. Item sorting adds rules for the individual tools and keepsakes inside a shipment.

Tool rules select mining tools or engineering kits, their materials, quality levels and remaining condition. Keepsake rules select styles and quality levels. Quality ranges are inclusive from 1 to 4; tool condition ranges are inclusive percentages from 0 to 100. **Any** accepts every value in that category. **Selected only** accepts the selected values; selecting none accepts none. Apply each family's draft explicitly, or clear its rule to restore unrestricted item properties.

These rules govern storage deliveries. Supplies already in a depot remain physically present and usable for jobs or personal equipment. Job reservations and construction refunds keep their owners. A filter change never destroys, repairs, improves or replaces an item.

## Physical sorting and interruptions

Haulers reserve the specific item IDs that match the destination. A mixed pile can therefore send an alloy mining tool to one depot and a composite engineering kit to another without substituting identities or splitting an item. Each shipment still competes for finite storage space and obeys work areas and workshop output links.

An item accepted by its current depot moves to another depot only when that destination has higher hauling priority. An item rejected by its current depot's resource, room or item rule may move to an accepting depot at equal or lower priority. Only the rejected items qualify for this evacuation; accepted neighbors are not swept along with them.

Before pickup, hauling checks the actual source items again. A missing identity, changed condition or changed admission rule can release an uncollected claim. This also prevents a previously rejected item from continuing a downward-priority evacuation after it becomes accepted. Active airlock crossings retain their native ownership until rechecking is possible.

If a destination stops accepting an already-carried shipment, the hauler uses the existing full-shipment rerouting or set-down behavior. The same physical items retain their IDs, makers, quality, condition and creation times. Existing food and packaged heat in mixed cargo also retain their native transfer rules. No suitable destination does not grant extra capacity or erase the goods.

## Shared action and saves

Players and local agents use `depot.item_filter` with `{site,x,y,z,resource,filter}`. Omitted `z` retains the landing-floor convention. `resource` is `tools` or `keepsakes`; `filter:null` clears that family's rule. A tool rule has exactly `kinds`, `materials`, `minQuality`, `maxQuality`, `minCondition` and `maxCondition`. A keepsake rule has exactly `styles`, `minQuality` and `maxQuality`. Lists are `null` for Any or unique arrays for Selected. The action catalog exposes both rule shapes and their supported values.

Optional `storage.itemFilters` stores the rules. Older saves and untouched depots keep this field absent; clearing the last rule removes the empty container. Original save validation rejects unsupported versions, wrong owners, malformed lists, extra fields and invalid ranges. Filtering does not rewrite an older colony's items or policies.

Observation30 exposes configured depots' detached `derived.depotItemFilters`: canonical rules and matching/rejected counts for the actual stored item identities. It does not count reserved or carried items again as depot stock. The `depot_item_filters` system label and named `depot.item_filter.changed` / `depot.item_filter.pickup_cancelled` events make policy edits and released claims visible to recordings. [Verification scope](verification-status.md).
