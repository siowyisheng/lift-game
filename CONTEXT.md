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
An occupant placed by the Scenario on one or more Cells of a Floor (e.g. Office, Residential, Restaurant, Hotel, Shopping, Clinic, Cinema), with its own Traffic Demand. A Floor may hold several Tenants. Passengers move instantly along a Floor; only travel between Floors takes time.
_Avoid_: Room, zone, business

**Ingress / Egress**:
A place where Passengers enter / leave the Building (e.g. the street entrance, a Metro Station, a Parking Garage, which may be below ground).
_Avoid_: Entrance, exit, spawn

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

**Wheelbound-Only Lift**:
A Lift the player has marked so that only Wheelbound Passengers may board it.
_Avoid_: Accessible lift, priority lift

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

**Journey**:
One trip by one Passenger: from an Ingress to a Tenant, from a Tenant to an Egress, or from one Tenant to another.
_Avoid_: Trip, travel

**Route**:
The sequence of Transports a Passenger plans to complete a Journey; changing between Transports on a Floor is instant and free of Frustration.
_Avoid_: Path, itinerary

**Throughput**:
The most Passengers per minute that Stairs, an Escalator or a Ramp can carry; beyond it, Passengers queue, and queueing counts as Wait Time.
_Avoid_: Capacity, flow rate

**Patience**:
How long a Passenger can wait, summed over a Journey, before waiting starts adding Frustration; the same for everyone.
_Avoid_: Tolerance, timeout, grace

**Effort**:
How much climbing a Journey takes: 2 per Floor on Stairs or a Ramp, 1 per Floor on an Escalator, 0 in a Lift. It adds up over the whole Journey and turns into Frustration through one curve: the first 2 Effort are free (one flight of Stairs or Ramp, *or* two Escalator Floors, never both), then each extra point costs more than the last, so an extra flight of Stairs never costs less than an extra Escalator Floor at the same point.
_Avoid_: Fatigue, exertion, stamina

**Frustration**:
How unhappy a Passenger is with a Journey, capped at Max Frustration: the Effort curve plus one point per Game Second of Wait Time beyond Patience. Passengers never give up; they keep going however frustrated they are.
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
A single, deliberately generous limit on a Scenario's total Spend. The player may build beyond it to experiment, but a layout over the Budget Cap cannot pass the Scenario.
_Avoid_: Money, funds, budget

**Spend**:
The total build cost of the Transports in a layout.
_Avoid_: Cost, expenses

**Wait Time**:
How long a Passenger spends waiting during a Journey, for Lifts or in a Throughput queue, summed over the Journey; shown on results but not what Stars are decided by.
_Avoid_: Queue time, delay

**Day Clock**:
The time of day shown to the player, which runs far faster than the motion of Lifts and Passengers.
_Avoid_: Game time, world time

**Game Second**:
The unit in which motion, Frustration and Wait Time are measured; a fixed number of Game Seconds pass per Day Clock minute.
_Avoid_: Tick, real second, sim time

**Stars**:
The 0–3 rating a Scenario awards, decided only by average Frustration across all Passengers in the day. For each Star level the game saves, locally, the player's lowest-Spend layout that reached it, and for 3 Stars also the lowest average Wait Time.
_Avoid_: Grade, rank, medal

**Hako-chan**:
The lift-attendant mascot who introduces each Scenario.
_Avoid_: Guide, tutor

## Flagged ambiguities

- "Stair Walker" used to mean a Passenger who gave up on Lifts and walked; retired now that Stairs are Transport and nobody gives up.
- "Patience" used to mean a per-Tenant time-out before giving up; now one constant allowance of waiting per Journey.
- "Rush Hour" (three fixed traffic windows) is retired; busy periods come only from Tenants' own schedules.
- "Shaft Slot" (fixed Lift positions) is replaced by Circulation Space.
