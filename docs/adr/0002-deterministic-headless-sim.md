# Deterministic simulation, separate from rendering

The simulation (`src/sim/`) is a pure TypeScript engine with a fixed timestep and a seeded RNG, and imports nothing from the renderer or the DOM; the PixiJS layer (`src/render/`) only reads simulation state. The same Scenario, layout and Strategies therefore always produce the same score, which keeps Stars fair, lets the sim be unit-tested headlessly, and makes side-by-side Strategy comparison possible later. Consequence: no `Math.random()` or wall-clock reads inside `src/sim/`, and player edits are applied between ticks.
