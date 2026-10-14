---
name: Mobile screen orientation
description: The user's required orientation for the War Game mobile app.
---

For the War Game mobile app, the initial/play menu and pre-game selection screens should be portrait. Map screens, including country selection and actual gameplay, should be landscape. Returning to the menu should restore portrait.

**Why:** The user explicitly corrected an earlier change that made the gameplay map portrait; preserving this split is important to the intended mobile experience.

**How to apply:** When adding or changing mobile routes, treat orientation as screen-specific: portrait for menus and setup, landscape for map-based play.
