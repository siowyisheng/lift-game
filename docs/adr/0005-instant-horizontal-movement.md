# Passengers move instantly along a Floor

Passengers do not walk along Floors: changing between Transports on the same Floor (and reaching a Tenant from one) is instant and costs no Frustration. Only vertical movement is simulated: Lift rides, and the Throughput-limited flights of Stairs, Escalators and Ramps.

We chose this because the game is about vertical circulation. Walking would add a second, mostly invisible cost (corridor distance) that players can't plan around in a side-on view, and it would make routing far slower. Wait Time still accumulates across a whole Journey, so a badly connected Route is still punished through waiting at each change.

## Consequences

- Routing is a search over (Floor, Effort) states, not over Cells, so Passengers can re-plan cheaply when a better Route opens up.
- Placement only matters for whether Transports fit (Circulation Space, overlap), not for how far apart they are.
- Renderers show people only where they wait, queue, ride or climb; they are hidden while "teleporting".
