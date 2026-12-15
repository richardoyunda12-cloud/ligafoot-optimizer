# Ticket bytecode fixture

The instructions in `programs.json` were extracted from the Hermes disassembly
of OTA `01a276dd-86b1-772d-a68a-3118eddf1cf6`. The restricted interpreter is
shared with the existing OTA fixture; it is not a full Hermes runtime.

`test_ticket_members.cjs` executes the native ticket, attendance and occasion
paths with deterministic midpoint randomness. It verifies the covered
scenarios only. Common attendance tables are supplied by the optimizer config;
the OTA values for `MEMBER_SEAT_SHARE_MAX`, `BIG_MATCH_FILL` and
`BIG_MATCH_DEMAND_SLOPE` are supplied explicitly. This is not a test of every
constant or complete match replay.
