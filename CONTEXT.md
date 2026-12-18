# Lift Game

A side-on building-management game where the player designs lift systems and tunes the rules lifts follow, so that passengers reach their floors quickly.

## Language

### The building

**Building**:
The fixed structure of floors a Scenario provides; the player does not add or remove floors or rooms.
_Avoid_: Tower, map

**Floor**:
One storey of the Building, identified by its number, with the ground floor as 0.
_Avoid_: Level, storey

**Shaft**:
A vertical slot the player places in the Building that contains exactly one Lift.
_Avoid_: Elevator bank, column

### Lifts

**Lift**:
A car that moves within a Shaft and carries Passengers between the Floors it serves.
_Avoid_: Elevator, car, cab

**Lift Model**:
A buildable kind of Lift with its own stats (e.g. capacity, top speed, acceleration, door speed, cost).
_Avoid_: Lift type, lift class

**Service Zone**:
The set of Floors a given Lift is allowed to stop at.
_Avoid_: Stops, coverage

**Strategy**:
The rules a Lift follows to decide which Calls to answer, where to go next, and where to wait when idle.
_Avoid_: Algorithm, AI, logic, program

### People

**Passenger**:
A person in the Building who wants to travel from one Floor to another.
_Avoid_: Person, sim, rider, agent

**Call**:
A Passenger's request for a Lift at a Floor.
_Avoid_: Request, hail, button press

**Patience**:
How long a Passenger will wait for a Lift before giving up and taking the stairs.
_Avoid_: Tolerance, timeout

### Play

**Scenario**:
A playable level: a Building, a budget, a traffic pattern over a simulated day, and target scores to beat.
_Avoid_: Level, stage, mission

**Rush Hour**:
A period of the simulated day with heavy traffic in a dominant direction (e.g. morning up-peak, evening down-peak).
_Avoid_: Peak, surge
