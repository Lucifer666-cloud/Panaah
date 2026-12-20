# Panaah exercise API v2 — APPROVED CONTRACT

**EXERCISE ONLY.** Contract agreement confirmed by Yash; local HTTP
implementation is in backend/local_v2.py (A3.4). See LOCAL-V2.md for tests.
Future contract changes require both developers' approval.
Existing docs/CONTRACT.md, public v1 routes and fixtures remain unchanged.
All data, travel times, acknowledgements and routes are synthetic.

## Scope and access

One persistent exercise session, one incident (I-01), one unsplit group.
No personal data, real reports, actual dispatch, automatic approval or
medical decisions. The coordinator explicitly approves each plan.
No AI tool may call mutation routes.

Local v2 base: http://127.0.0.1:8001 (a separate loopback-only
server). Existing v1 remains at http://127.0.0.1:8000. No v2 routes are
added to the public Lambda in A3.3 or the local implementation checkpoint.
The /v2 path prefix distinguishes mutable session state from v1 fixtures.

All v2 requests require `Authorization: Bearer <local-operator-token>`,
except CORS preflight. The local server uses a high-entropy
operator capability generated per server run, supplied locally at runtime;
never commit, log, embed in a Vite bundle, store in browser persistent
storage or transmit to a hosted frontend. This is a local operator gate,
not multi-user identity or production authentication.
Browser CORS permits only the configured local development origin (default
http://localhost:5173), allows Authorization, Content-Type and the optional Idempotency-Key, GET/POST
and OPTIONS (204 for an allowed preflight), and rejects other supplied origins. Non-browser local clients
still require the token. No wildcard origin. CORS is not authentication.
Idempotency-Key is accepted only for browser transport compatibility; it is
ignored for replay semantics. The required requestId and eventId JSON fields
remain authoritative. Review/status are not made idempotent by this header.

A future AWS implementation may use the same paths and payloads only after
Cognito JWT validation, coordinator authorization and transactional
DynamoDB persistence are implemented and tested. No anonymous cloud writes.

## Routes and request bodies

All paths below are relative to the v2 server origin. JSON responses with
Cache-Control: no-store. POST requires application/json and an object.
GET has no request body. No query parameters in this contract. Success: HTTP 200.

| Method | Path | Required JSON body |
|---|---|---|
| GET | /v2/state | None |
| POST | /v2/incidents/review | {"incidentId":"I-01","people":5,"revision":1} |
| GET | /v2/proposals | None |
| POST | /v2/plans/approve | {"incidentId":"I-01","team":"Alpha","refuge":"Hotel B","revision":2,"requestId":"approval-1"} |
| POST | /v2/events | {"eventId":"closure-1","edgeId":"K-I","status":"CLOSED","revision":3} |
| POST | /v2/simulate | {"revision":4,"edits":{"close":["J-I"]}} |
| POST | /v2/plans/status | {"planId":"P-I-01-R5","status":"CONTACTED","revision":5} |

Request keys shown in the table are required; unknown keys are rejected.
Revision must be a positive JSON integer, not bool; group size is an
integer 1..100. IDs are nonblank strings of at most 100 characters.
incidentId must be I-01. Road IDs use fixture order (K-I, not I-K).
Event status is CLOSED only; reopening is not supported. Status updates
accept CONTACTED or ARRIVED only. IDs are case-sensitive. An otherwise valid but ineligible team/refuge
selection is a conflict, not a schema error. A body is limited
to 2048 UTF-8 bytes; invalid JSON, extra fields and invalid values are errors.
For simulation, edits supports the existing v1 optional keys: close
(canonical IDs), people, removeTeam (Alpha/Bravo or null), openJ (boolean).
Use edits={} for the current reviewed session with no hypothetical changes.

## Response data

The full matching JSON examples are in contract-v2-examples.json.
They are expected contract responses derived from the existing local model,
not captured HTTP traffic. Run the checker from repository root to verify
the exact fixture against the local SQLite lifecycle engine.

### State
GET /v2/state returns the full persisted snapshot:
- mode: EXERCISE; revision: integer.
- incident: id, node, people, status (REPORTED, REVIEWED, ASSIGNED,
  CONTACTED, ARRIVED).
- teams: id, node, seats, assignment (plan ID or null).
- refuges: id, node, free, held, occupied_since_start (exercise arrivals).
- edges: ordered [from,to,minutes] triples; closed: canonical road IDs.
- plan: null until approval, then the approved-plan object below.
- audit: ordered array of mutation records, each with revision and action.
  Actions and details use the model's snake_case fields:
  REVIEW (people), APPROVE (request_id, plan_id, supersedes),
  CLOSE_EDGE (event_id, edge_id, affected_plan_id),
  ADVANCE (plan_id, status). Nullable IDs are JSON null.

A plan has id, team, refuge, minutes, path (ordered node IDs including
repeated nodes), people, status, invalidated_edges. Plan status is APPROVED,
NEEDS_REVIEW or COMPLETED. Incident and plan status are distinct.

### Proposals and simulation
GET /v2/proposals returns the planner's result with mode EXERCISE,
revision, closed, people, covered, plans and rejected. POST /v2/simulate
returns the same shape with mode SIMULATION, reflecting hypothetical edits
to that revision of operational state. Each candidate contains team,
refuge, minutes, path; each rejected pair contains team, refuge, reason.
Top candidate is a suggestion, not an allocation. Sort by minutes, team,
refuge. Empty plans means covered=0 and the UI displays N/A, not 0 minutes.

A simulation must use one consistent session snapshot and return 409 if its
computed revision differs from the requested revision. It never commits a
road, a hold, a team assignment, an audit entry or a revision. Each scenario
starts from the current operational snapshot, not a previous simulation.
Temporary J is hypothetical only and cannot be approved until a future
operational resource-addition capability exists. Proposals and simulation
are available only while incident status is REVIEWED or ASSIGNED.
The planner may reclaim this incident's own hold when proposing replacements.
An approved plan requires explicit invalidation before replacement.

### Mutation receipt
The four mutation routes return mode (EXERCISE), revision, incident and plan.
The incident and plan objects match the fields in the state response.
The receipt is not a full resource snapshot; refresh GET /v2/state after
every mutation or retry to obtain authoritative capacity and audit data.
Never roll displayed state back to an older receipt revision.

Every successful new mutation advances revision once, writes an audit
record and persists atomically. Approval reruns eligibility server-side.
Closing an edge on the approved path flags NEEDS_REVIEW; the old hold and
assignment remain until a valid revised approval atomically replaces them.
Unrelated closures preserve the approval. After CONTACTED an invalidated
plan requires human intervention; this prototype cannot reassign it.
ARRIVED requires CONTACTED on an active approved plan; it converts the held
places into exercise occupancy, marks plan COMPLETED and frees the team.

Exact retries of approval (requestId) and closure (eventId) return the
original receipt, even after the session progresses. All original fields
including revision must match. Reusing the same key with different input
returns 409. A timeout on review or status change has no idempotency key:
refresh state before offering another action; do not auto-resubmit.
Never automatically retry a different approval with a newer revision.

## Error contract
All API errors use:
{"mode":"EXERCISE","error":{"code":"CONFLICT","message":"Refresh current exercise state."}}
The code is stable; message is safe human-readable text, not a branching key.

| HTTP | code | Meaning |
|---|---|---|
| 400 | INVALID_INPUT | Schema, invalid ID/value, content type or body limit |
| 401 | UNAUTHORIZED | Missing/malformed/invalid token |
| 403 | FORBIDDEN | Valid identity without coordinator permission, or disallowed Origin |
| 404 | NOT_FOUND | Unknown v2 path |
| 405 | METHOD_NOT_ALLOWED | Known path with wrong method |
| 409 | CONFLICT | Stale revision, changed idempotency payload, ineligible pair or invalid lifecycle transition |
| 503 | UNAVAILABLE | Temporary storage contention/unavailability |
| 500 | INTERNAL_ERROR | Unexpected server or integrity failure |

Errors do not mutate state. Auth is checked before protected operations.
Do not disclose tokens, paths, SQL or raw exception traces in responses.
On 409 refresh the snapshot and require the coordinator to review again.
On network failure or 503 preserve the last snapshot labelled stale; disable
mutations, retry reads explicitly and reconcile before resubmitting.
Never silently switch to fixture/browser exercise mode.

## Acceptance and story
From a fresh local database:
R1 REPORTED; review 5 -> R2; propose Alpha / Hotel B 31 min.
Approve -> R3; Hotel B free=3, held=5.
Close K-I -> R4 NEEDS_REVIEW; prior hold remains.
Proposal from R4: Alpha / Hall C 35 min (A-J-I-J-C).
From R4 simulate J-I closed -> 0/5, no eligible plans, time N/A.
Independently from R4 simulate openJ=true -> Temporary J, 22 min.
Both simulations leave R4 unchanged. Approve Alpha / Hall C -> R5;
Hotel B free=8 held=0; Hall C free=25 held=5.
Acknowledge contact -> R6; acknowledge exercise arrival -> R7.
Hall C free=25 held=0 occupied_since_start=5; all assignments null.
Restart with the same database: R7 survives. V1 still returns baseline R1.

All interfaces must show EXERCISE ONLY. The frontend must distinguish v1
fixture mode, connected local persisted exercise and hypothetical simulation.
Do not claim cloud persistence, live road safety or real rescued people.

Acceptance gates: both developers agree to contract changes;
verify the local HTTP gate and schema, authorization,
stale and duplicate requests, non-mutating simulations, persistence and
all six unchanged v1 fixtures. Deploy no new AWS resources now.
