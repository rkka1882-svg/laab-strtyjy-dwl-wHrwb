---
name: Map rendering performance
description: Why the mobile GameMap draws an oversized SVG and defers viewBox commits; constraints to keep when touching pan/zoom.
---
Rule: the SVG map is rendered ~30% larger than the screen on every side; pan accumulates a screen offset in Reanimated shared values and the viewBox is only re-committed after a pinch or when the offset drifts past ~60% of the margin (or past the full margin mid-drag). Pan limits are clamped inside the worklet so a commit never snaps the view back. Labels are native Text views, not SvgText.

**Why:** the user reported freezes when panning. Committing a new viewBox on every gesture end re-rendered every visible path (plus SvgText, 2 per label) and Android re-rasterised paths while the scale transform changed. Oversized rendering + deferred commits removed most of those re-renders.

**How to apply:** when changing the map gestures, keep the pinch focal point measured in the offset frame (focal - offset), keep the offset reset in the layout effect keyed on the box, and keep the Android render size under the 4096 px texture cap (marginFor) because the Animated.View uses a hardware layer.
