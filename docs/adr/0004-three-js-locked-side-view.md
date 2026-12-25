# Three.js renderer with a locked side-on camera

The game is drawn in 3D with Three.js (`src/render/`), replacing the PixiJS 2D renderer, but the camera is locked side-on: a narrow-FOV (24°) perspective camera that can only pan and zoom, never rotate. Materials are toon-shaded with outlines, so the Building reads like a cutaway diorama: Floors have depth, Escalators and Ramps visibly slope, and people are chunky chibi figures, while gameplay stays a 2D grid of Floors × Cells.

We chose this over free orbiting because every interaction (drag-to-build, painting Stop Rail lamps, picking Tenants) maps straight onto the Building's front plane: the renderer casts the pointer onto the plane `z = PICK_Z` and reads off a Cell and Floor. A narrow FOV keeps the perspective gentle, so Floors line up across the screen and screen-space overlays (Floor demand badges, cards) can be placed by projecting world points.

## Consequences

- The simulation stays headless and deterministic (ADR 0002); renderers only read `Simulation` state each frame.
- People are drawn with `InstancedMesh` to keep busy Scenarios cheap.
- A Lift car is drawn exactly at `floorY(pos)`, so a stopped car always lines up with its Floor's slab (tested).
- HTML overlays (HUD, toolbar, cards, demand badges) stay in the DOM rather than in WebGL, which keeps text crisp and accessible.
