# Going Up!

A side-on building-management game where the player designs lift systems and tunes the rules lifts follow, so that passengers reach their floors quickly.

## Language

### The building

**Building**:
The fixed structure of Floors a Scenario provides; the player does not add or remove Floors.
_Avoid_: Tower, map

**Floor**:
One storey of the Building, identified by its number, with the ground floor (the Lobby) as 0.
_Avoid_: Level, storey

**Tenant**:
The occupant type of a Floor (e.g. Office, Residential, Restaurant, Hotel), which determines how many Passengers it has and when they travel.
_Avoid_: Room, zone, business

**Shaft**:
A vertical slot the player places in the Building, spanning a contiguous range of Floors, that contains exactly one Lift.
_Avoid_: Elevator bank, column

**Shaft Slot**:
A fixed position in the Building's core, set by the Scenario, where a Shaft may be placed.
_Avoid_: Column, bay

**Sky Lobby**:
A Floor where Shafts meet so that Passengers can transfer between Lifts.
_Avoid_: Transfer floor, hub

**Destination Panel**:
A buildable upgrade on a Floor that lets Passengers enter their destination before boarding, instead of pressing up/down.
_Avoid_: Destination dispatch, keypad

### Lifts

**Lift**:
A car that moves within a Shaft and carries Passengers between the Floors it serves.
_Avoid_: Elevator, car, cab

**Lift Model**:
A buildable kind of Lift with its own stats (e.g. capacity, top speed, acceleration, door speed, cost).
_Avoid_: Lift type, lift class

**Standard / Express / Freight**:
The three Lift Models: balanced and cheap; fast with a small car; large and slow.
_Avoid_: Normal, high-speed, cargo

**Service Zone**:
The set of Floors within its Shaft's span that a given Lift is allowed to stop at; belongs to the Lift, not its Strategy.
_Avoid_: Stops, coverage

**Strategy**:
A named, reusable set of rules, assigned to one or more Lifts, governing which Calls a Lift answers, where it goes next, and where it waits when idle.
_Avoid_: Algorithm, AI, logic, program

**Sweep Mode**:
The part of a Strategy that picks the order in which a Lift serves Calls (e.g. Collective, Nearest Call First, Lobby Shuttle).
_Avoid_: Scheduling mode, routing mode

**Home Floor**:
Where a Lift parks when it has nothing to do.
_Avoid_: Idle floor, parking floor, rest floor

**Full Threshold**:
The load above which a Lift stops answering Calls and only drops Passengers off.
_Avoid_: Bypass load, capacity limit

**Door Dwell**:
How long a Lift holds its doors open at a stop.
_Avoid_: Door time, wait time

**Dispatcher**:
A building-wide controller, unlocked mid-game, that assigns each Call to exactly one Lift.
_Avoid_: Group controller, scheduler, manager

**Dispatch Policy**:
The rule the Dispatcher uses to assign Calls (Nearest Lift, Least Loaded, Best Estimated Arrival, or Zoned).
_Avoid_: Dispatch mode, algorithm

### People

**Passenger**:
A person in the Building who wants to travel from one Floor to another.
_Avoid_: Person, sim, rider, agent

**Call**:
A Passenger's request at a Floor for a Lift, carrying a direction (or a destination, with a Destination Panel).
_Avoid_: Request, hail, button press, hall call

**Car Call**:
A destination a Passenger selects from inside a Lift.
_Avoid_: Stop request, floor button

**Route**:
The sequence of Lift rides (with any transfers at Sky Lobbies) a Passenger plans to reach their destination.
_Avoid_: Path, itinerary, journey

**Patience**:
How long a Passenger will wait for a Lift before giving up and taking the stairs; varies by Tenant.
_Avoid_: Tolerance, timeout

### Play

**Scenario**:
A playable level: a Building, Shaft Slots, a build budget, a traffic pattern over a simulated day, and target scores to beat.
_Avoid_: Level, stage, mission

**Rush Hour**:
One of three fixed, named windows of heavy traffic shared by every Scenario: Morning Rush (07:30–10:00, mostly up), Lunch Rush (11:45–13:30) and Evening Rush (17:00–19:00, mostly down).
_Avoid_: Peak, surge

**Wait Time**:
How long a Passenger waits from placing a Call until boarding a Lift; the primary scored measure.
_Avoid_: Queue time, delay

**Stair Walker**:
A Passenger whose Patience ran out and who took the stairs; counted against the score.
_Avoid_: Lost passenger, dropout, abandon

**Day Clock**:
The time of day shown to the player, which runs far faster than the motion of Lifts and Passengers.
_Avoid_: Game time, world time

**Game Second**:
The unit in which motion, Patience and Wait Time are measured; a fixed number of Game Seconds pass per Day Clock minute.
_Avoid_: Tick, real second, sim time

**Stars**:
The 0–3 rating a Scenario awards, from its Wait Time and Stair Walker targets.
_Avoid_: Grade, rank, medal

**Hako-chan**:
The lift-attendant mascot who introduces each Scenario.
_Avoid_: Guide, tutor
