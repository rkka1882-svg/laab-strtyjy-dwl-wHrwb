---
name: Map rendering performance
description: Why mobile map movement must not rebuild vector geometry, even at pan margins.
---
Keep a persistent full-world surface and move its camera on the UI thread. Do not rebuild a cropped SVG, update React camera state, or replace gestures while panning. Cache land separately from animated battle overlays. Preserve inertial scrolling, focal-point zoom, and inverse camera coordinates for country picking.

**Why:** the user reported that the map still froze after both viewport-culling/detail reduction and oversized-SVG/deferred-commit attempts. Deferring cropped-map rebuilds still forces costly work during a long drag; a successful web interaction check is not evidence of smooth native-device motion.

**How to apply:** prefer stable moderate-detail geometry and native camera transforms over close-up detail that introduces movement stalls. This trades cached native close-up sharpness for predictable movement. Keep changing gameplay overlays independent of the land cache; verify selection after pan and zoom and do not promise zero lag on an untested phone.

Keep country and city names visible and readable. Show ports, airports, oil, gold, minerals and other resource/facility markers only for the country selected by tapping, not globally.

**Why:** the user explicitly rejected removing country names or blurring city labels to improve performance, and requested selected-country-only facilities instead.

**How to apply:** separate place names from optional facility layers; changing map modes or zoom must not expose unselected countries’ facilities.
