---
name: War damage and peace settlements
description: User’s rules for repair compensation messages and ending wars.
---

After a strike, record the repair cost as an in-game compensation offer to the attacked country. Let the player accept or reject incoming offers, retain each offer and its outcome in the Chronicle, and pay the recipient while rebuilding repairable losses when accepted. Ending a war must transfer all unpaid compensation from the original aggressor to the attacked country; peace cannot be signed if the aggressor cannot pay, and the payment should improve relations.

**Why:** the user asked for attack losses to appear as priced repair messages that can be accepted and revisited in the log, and for the party that started the war to compensate the other side as part of peace.

**How to apply:** keep the payment direction and war initiator explicit when changing battle reports, campaign saves, or peace proposals. Do not make peace a diplomatic-only flag change. Unconditional surrender (`capitulate` in engine/diplomacy.ts, player-facing `surrender`) is the other way a war ends: it pays 50% of the loser's treasury as spoils and writes off pending repair claims between the two sides instead of settling them.
