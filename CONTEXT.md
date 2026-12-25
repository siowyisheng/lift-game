# Going Up!

A side-on building-management game where the player builds the ways people move between Floors (Lifts, Stairs, Escalators and Ramps) and tunes how Lifts behave, so that everyone, including Wheelbound people, gets where they're going with as little Frustration and Spend as possible.

## Language

### The building

**Building**:
The fixed structure of Floors a Scenario provides; the player does not add or remove Floors.
_Avoid_: Tower, map

**Floor**:
One storey of the Building, identified by its number, with the ground floor (the Lobby) as 0. A Floor is a row of Cells.
_Avoid_: Level, storey

**Cell**:
One unit of width on a Floor; the grid on which Tenants and Transport are placed.
_Avoid_: Tile, square, block

**Tenant**:
An occupant placed by the Scenario on one or more Cells of a Floor (e.g. Office, Residential, Restaurant, Hotel, Shopping, Clinic), with its own Traffic Demand. A Floor may hold several Tenants.
_Avoid_: Room, zone, business

**Circulation Space**:
The Cells not taken by Tenants (lobbies, corridors, atria), where the player may build Transport.
_Avoid_: Free space, buildable area, Shaft Slot

**Sky Lobby**:
A Floor where many Transports meet so that people can change from one to another.
_Avoid_: Transfer floor, hub

**Destination Panel**:
A buildable upgrade on a Floor that lets people enter their destination before boarding a Lift, instead of pressing up/down.
_Avoid_: Destination dispatch, keypad

### Transport

**Transport**:
Anything the player builds that carries people between Floors: a Lift, Stairs, an Escalator or a Ramp.
_Avoid_: Connector, link, circulation

**Stairs / Escalator / Ramp**:
Fixed Transports that people move along under their own power (or the Escalator's), with no waiting for a car. Stairs and Escalators are usable only by Flexible people; Ramps by everyone.
_Avoid_: Staircase, moving stairs, slope

**Shaft**:
The vertical space a Lift occupies, spanning a contiguous range of Floors, containing exactly one Lift.
_Avoid_: Elevator bank, column

**Lift**:
A car that moves within a Shaft and carries people between the Floors it serves; usable by everyone.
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
The load above which a Lift stops answering Calls and only drops people off.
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

**Wheelbound / Flexible**:
The two kinds of Passenger. Wheelbound Passengers (wheelchairs, strollers, trolleys, luggage) can use only Lifts and Ramps; Flexible Passengers can use any Transport.
_Avoid_: Disabled, mobility-impaired, able-bodied, normal

**Traffic Demand**:
For a Tenant, how many Passengers per hour want to leave it and arrive at it at a given time of day, split into Wheelbound and Flexible; set by the Tenant's schedule, not by how well it is served. A Floor's Traffic Demand is the sum of its Tenants'.
_Avoid_: Load, traffic, footfall

**Call**:
A Passenger's request at a Floor for a Lift, carrying a direction (or a destination, with a Destination Panel).
_Avoid_: Request, hail, button press, hall call

**Car Call**:
A destination a Passenger selects from inside a Lift.
_Avoid_: Stop request, floor button

**Route**:
The sequence of Transports (with any changes between them) a Passenger plans to reach their destination.
_Avoid_: Path, itinerary, journey

**Frustration**:
How unhappy a Passenger is with their trip, which rises as their trip goes badly and is capped at Max Frustration. Passengers never give up; they keep going however frustrated they are.
_Avoid_: Anger, mood, stress

**Max Frustration**:
The cap on one Passenger's Frustration.
_Avoid_: Rage, limit

**Stranded**:
A Passenger with no Route they can use at all (e.g. a Wheelbound Passenger on a Floor with no Lift or Ramp path); they count at Max Frustration at once.
_Avoid_: Stuck, lost, trapped

### Play

**Scenario**:
A playable level: a Building with its Tenants and Circulation Space, a Budget Cap, a simulated day of Traffic Demand, and Star thresholds. Scenarios come as a Tutorial batch followed by 20 main Scenarios, each distinct in some way.
_Avoid_: Level, stage, mission

**Budget Cap**:
A single, deliberately generous limit on a Scenario's total Spend; the player cannot build beyond it.
_Avoid_: Money, funds, budget

**Spend**:
The total build cost of the Transports in a layout.
_Avoid_: Cost, expenses

**Rush Hour**:
One of three fixed, named windows of heavy traffic shared by every Scenario: Morning Rush (07:30–10:00, mostly up), Lunch Rush (11:45–13:30) and Evening Rush (17:00–19:00, mostly down).
_Avoid_: Peak, surge

**Wait Time**:
How long a Passenger waits for a Lift, from placing a Call until boarding; shown on results but not what Stars are decided by.
_Avoid_: Queue time, delay

**Day Clock**:
The time of day shown to the player, which runs far faster than the motion of Lifts and Passengers.
_Avoid_: Game time, world time

**Game Second**:
The unit in which motion, Frustration and Wait Time are measured; a fixed number of Game Seconds pass per Day Clock minute.
_Avoid_: Tick, real second, sim time

**Stars**:
The 0–3 rating a Scenario awards, decided only by average Frustration across all Passengers in the day. For each Star level the game records the lowest-Spend layout that reached it, and for 3 Stars also the lowest average Wait Time.
_Avoid_: Grade, rank, medal

**Hako-chan**:
The lift-attendant mascot who introduces each Scenario.
_Avoid_: Guide, tutor

## Flagged ambiguities

- "Stair Walker" used to mean a Passenger who gave up on Lifts and walked; retired now that Stairs are Transport and nobody gives up.
- "Patience" used to mean a time-out before giving up; retired unless re-defined as part of how Frustration rises.
- "Shaft Slot" (fixed Lift positions) is replaced by Circulation Space.
