# YASH handoff

## Current engineering status

- Owner: Yash Avinash Mahajan
- Current branch: feat/approval-store
- Last confirmed committed implementation: 6d5b017
- Latest checkpoint: A3.2 — Transactional local storage
- A3.2 implementation status: Locally verified, commit pending
- Existing PR: #1 — Exercise lifecycle and closure impact engine
- PR #1 review and merge status: Pending confirmation
- API contract: v1 unchanged
- Cloud deployment: Deferred
- AWS Winter Hacks credits: Requested, approval pending
- Project mode: Synthetic exercise only

## A3.1 — Exercise lifecycle and closure impact engine

Implementation branch: feat/planner-events
Implementation commit: 6d5b017

### Implemented

- Synthetic incident review
- Human-approved planning
- Refuge capacity reservation
- Team assignment management
- Road closure impact detection
- Approved-plan invalidation
- Revised approval and reservation transfer
- Contact and arrival acknowledgements
- Revision-based conflict detection
- Request and event idempotency
- In-process concurrency protection
- Isolated what-if simulation

### Verification

- Backend unit tests: 14/14 passed
- Original six scenario fixtures: Independently verified
- Baseline route: Alpha to Hotel B, 31 minutes
- Replacement route after closure: Alpha to Hall C, 35 minutes
- Additional closure: No eligible route
- Temporary refuge J: 22 minutes
- Infrastructure template generation: Passed
- Frontend production build: Passed

## A3.2 — Transactional local storage

Implementation branch: feat/approval-store
Base implementation: 6d5b017

### Implemented

- SQLite-backed exercise persistence
- Ordered operational command history
- State reconstruction through deterministic replay
- Revision-based conditional writes
- Atomic database transactions
- Persistent approval and closure idempotency
- Recovery after reopening the database
- Concurrency protection across independent processes
- Rollback on database write failure
- Rejection of incompatible baseline fixtures
- Detection of incomplete command histories
- Preservation of existing reservations after failed replacements

### Verification

- Backend unit tests: 21/21 passed
- Windows Python 3.12 verification: Passed
- Independent Linux Python 3.12 verification: Passed
- Competing independent processes: Exactly one approval succeeds
- Failed database write: Previous state preserved
- Duplicate request replay: No additional reservation
- Persistent lifecycle demonstration: Passed
- Final database revision: 7
- Stored operational commands: 6
- SQLite integrity check: ok
- Simulation isolation: Passed
- Infrastructure template generation: Passed
- Frontend production build: Passed
- Generated exercise database excluded from Git: Verified

### Persistent exercise demonstration

| Revision | Operation | Result |
| -------- | --------- | ------ |
| R1 | Initial fixture | Synthetic incident |
| R2 | Review | Five exercise travellers reviewed |
| R3 | Approve | Hotel B reservation |
| R4 | Closure | Approved plan requires review |
| R5 | Reapprove | Hall C reservation |
| R6 | Contact | Exercise contact acknowledged |
| R7 | Arrival | Exercise completed |

### Final refuge state

| Refuge | Free | Held | Exercise arrivals |
| ------ | ---- | ---- | ----------------- |
| Shelter A | 10 | 0 | 0 |
| Hall C | 25 | 0 | 5 |
| Hotel B | 8 | 0 | 0 |

### Local development notes

The SQLite database stores one synthetic exercise fixture
and an ordered history of successful operational commands.

Running backend/demo_storage.py creates a new exercise
database under the ignored build/ directory.

Database files must remain local and must not be committed.

The existing public API remains unchanged. No public write
endpoints have been enabled.

## Known limitations

- Single synthetic incident per local database.
- Replay requires compatible lifecycle code and fixture.
- No database schema migration system.
- No distributed cloud database verification yet.
- No authenticated remote mutation endpoints yet.
- No real-world emergency dispatch.
- No guaranteed safe routes or medical triage.
- Post-contact route invalidation requires human review.

## Pending work

- Review and merge PR #1.
- Commit and review A3.2 transactional storage.
- A3.3: Define and jointly review API contract v2.
- A3.4: Implement authorised local API integration.
- A3.5: Integrate persistent lifecycle with frontend.
- A4: DynamoDB adapter and AWS deployment.
- A5: Optional Sarathi AI integration.
- A6: End-to-end acceptance, recording and submission.

## AI assistance disclosure

ChatGPT/Codex assisted with architecture, implementation,
test generation, troubleshooting and documentation.
All implemented checkpoints require local verification.

## 19 December — A3.3 Proposed API v2 contract

Branch: feat/api-contract-v2
Base commit: 030faab
Checkpoint commit: pending

Confirmed preceding work:
- PR #1: lifecycle engine, commit 6d5b017
- PR #2: transactional storage, commit 030faab
- PR #2 depends on PR #1

Proposed contract:
- Seven versioned exercise endpoints
- Separate operational and hypothetical session state
- Explicit coordinator approval
- Revision and idempotency requirements
- Local operator-token access gate
- Consistent request, response and error formats
- Backward compatibility with public API v1

Verification:
- 17 proposed success examples match the local storage engine
- Backend regression suite: 21 tests passed
- Infrastructure build: passed
- Frontend build: passed
- Synthetic 31 / 35 / unreachable / 22-minute story preserved

Limitations:
Contract proposal only. HTTP v2 routes and access control
are not implemented or verified. Cloud deployment is pending.
The local token design is not production identity management.

Review required:
Both developers must approve the proposed contract before
implementing or integrating v2 endpoints.

Next:
A3.4 - coordinator-authorized local API with SQLite persistence,
strict request validation, HTTP integration tests and v1 regression tests.

## 19 December — A3.4 Local HTTP API v2

Branch: feat/local-api-v2
Base commit: 3c3c5e3
Checkpoint commit: pending

Contract:
- Both developers agreed to API v2 before implementation.
- Seven approved endpoints implemented.
- Request/response schemas unchanged.

Implemented:
- Separate loopback-only HTTP server on port 8001
- Per-run local operator token
- Exact-origin CORS policy
- Strict JSON and request validation
- Standardized HTTP error responses
- SQLite-backed transactional lifecycle operations
- Persistent idempotency and revision checks
- Read-only hypothetical simulation
- Live HTTP demonstration and restart verification

Verification:
- Backend: 33 tests passed
- Live HTTP contract: 17/17 examples passed
- Synthetic 31 / 35 / unreachable / 22-minute story preserved
- Competing approvals: one winner
- Stale revision and unauthorized requests rejected
- Database contention and corrupt history handled
- Exact R7 snapshot recovered after server restart
- Infrastructure and frontend builds passed

API:
- Public fixture API v1: http://127.0.0.1:8000
- Local persisted exercise API v2: http://127.0.0.1:8001
- Default permitted frontend origin: http://localhost:5173

Limitations:
- Exercise only; not a real rescue or dispatch system.
- Local token is not production user authentication.
- No AWS deployment or public v2 mutation endpoints.
- React frontend integration is pending.

Next:
A3.5 - integrate React Mission Control with the local v2
API and verify the complete browser-to-database exercise.

## 19 December — A4.1 DynamoDB storage adapter

Branch: feat/dynamo-storage
Base commit: 9f6e811
Checkpoint commit: pending

Implemented:
- DynamoDB single-item persistence adapter
- Explicit conditional initialization
- Strongly consistent reads
- Conditional revision-based atomic writes
- Deterministic history replay
- Persistent idempotency semantics
- Competing approval protection
- Uncertain write reconciliation
- Bounded item payload
- Temporary storage error mapping to HTTP 503

Verification:
- Backend: 46 tests passed
- New DynamoDB adapter tests: 13 passed
- All 17 contract examples verified against injected client
- Existing SQLite HTTP backend preserved
- Infrastructure build: passed
- Frontend build: passed

Limitations:
- DynamoDB tests use an offline protocol double, not AWS.
- Actual DynamoDB service behaviour remains unverified.
- Public API v1 and local HTTP v2 are unchanged.
- No cloud deployment or anonymous mutation endpoints.
- AWS credits requested but not yet received.

Parallel dependency:
Suhani is implementing A3.5 frontend integration using
the existing local SQLite-backed API v2.

Next:
A4.2 - prepare cloud Lambda integration, coordinator
authorization, scoped IAM and CloudFormation offline.

## 19 December — A4.2 Cloud backend infrastructure

Branch: feat/cloud-v2
Base implementation: 932de3b
Dependency: PR #5 — DynamoDB storage adapter

Implemented:
- AWS Lambda HTTP API v2 request adapter
- Cognito access-token authorization
- Coordinator group and scope enforcement
- Scoped DynamoDB IAM permissions
- Separate conditional exercise initializer
- API Gateway JWT-protected routes
- Configurable frontend CORS origin
- CloudFormation infrastructure generation
- Reproducible Lambda deployment ZIP
- Artifact checksum manifest
- CloudWatch log groups with bounded retention

Verification:
- Cloud adapter and infrastructure tests: 12 passed
- Full backend regression suite: 58 passed
- Contract reference examples: 17 passed
- Original infrastructure build: passed
- Cloud v2 infrastructure build: passed
- Frontend build: passed
- Git whitespace checks: passed

Contract changes:
None to the approved v2 request and success schemas.
Gateway-generated error responses may use a different
envelope from application-generated errors.

Cloud status:
Resources not deployed. AWS credits pending.
Cloud authentication and infrastructure tested offline only.

Limitations:
Real Cognito token issuance, JWT claim representation,
IAM enforcement and DynamoDB service integration remain
unverified. Synthetic exercise only.

Next:
Live cloud deployment after billing and credit verification.
Continue local frontend integration in parallel.

## 19 December — A5.1 Sarathi intelligence layer

Branch: feat/sarathi-tools
Base implementation: 7fe93c6
Dependency: PR #6 — Cloud backend infrastructure

Implemented:
- Six read-only copilot tools
- Ten labelled synthetic question cases
- Deterministic evidence-backed explanations
- Independent counterfactual simulations
- Bedrock Converse tool selection adapter
- Strict tool name and argument validation
- Single model request limit per accepted invocation
- Explicit model failure handling
- Separate optional IAM-only Sarathi Lambda stack
- Reproducible deployment artifact and checksum

Verification:
- Sarathi-focused tests: 13 passed
- Complete backend regression: 71 passed
- Contract reference examples: 17 passed
- Original infrastructure build: passed
- Cloud v2 infrastructure build: passed
- Optional Sarathi infrastructure build: passed
- Frontend build: passed
- Git whitespace checks: passed

Demonstration:
31 / 35 / unreachable / 22-minute scenarios preserved.
Additional cases: 37 minutes without Alpha at baseline;
unreachable with eleven modeled passengers.

Contract changes:
None. No public AI endpoint added.

Cloud status:
Offline only. AWS credit and model access pending.
No actual Bedrock inference performed.

Limitations:
Sarathi currently uses ten fixed synthetic questions
and isolated scripted R2/R4 snapshots.
Live model tool-selection accuracy is unverified.
No arbitrary report intake or frontend AI integration.

Next:
Confirm AWS account and billing readiness.
Complete live backend deployment and integration QA.
Perform an optional authorized Bedrock demonstration
if model and credit availability permit.

## 19 December — Frontend integration CORS hotfix

Branch: feat/integration-cors
Base: 039deb5
Dependency: PR #7

Issue:
Mission Control browser preflight rejected Idempotency-Key,
preventing authenticated v2 POST requests.

Implemented:
- Shared case-insensitive CORS header allowlist
- Idempotency-Key transport compatibility
- Local HTTP and cloud API Gateway configuration parity
- Browser-style lifecycle regression tests

Verification:
- Local HTTP suite: 14 passed
- Cloud adapter suite: 12 passed
- Full backend regression: 73 passed
- Contract examples: 17 passed
- All infrastructure builds: passed

Contract:
Additive CORS compatibility only.
JSON requestId/eventId remain authoritative.
Authorization and revision guards unchanged.

Cloud status:
$25 credits reported received.
Live deployment and billing checks pending.

Next:
Suhani to verify browser R2-R7 lifecycle.
Proceed with controlled AWS deployment after cost checks.


## 20 December — A4.3 Cloud deployment

Region: ap-south-1
Stack: panaah-v2-exercise

Verified:
- Deployment artifact resolved after S3 prefix correction
- DynamoDB exercise-v2 initialized at R1
- Anonymous API request rejected with HTTP 401
- Cloud CORS preflight passed with HTTP 204
- Non-coordinator denied
- Coordinator access accepted
- Invalid mutation rejected
- Exercise revision remains R1

Next:
Cloud frontend integration and Amplify deployment.
## 20 December — A4.3 Cloud deployment and authentication

Cloud region: ap-south-1
Stack: panaah-v2-exercise

Verified:
- AWS backend deployed.
- DynamoDB exercise-v2 item initialized at R1.
- Unauthenticated state request rejected with HTTP 401.
- Cloud CORS preflight returned HTTP 204.
- Authorization, Content-Type and Idempotency-Key permitted.
- Cognito coordinator access token accepted with HTTP 200.
- ID token rejected with HTTP 403.
- Invalid mutation rejected with HTTP 400.
- Operational state preserved at R1.

Local verification:
- 73 backend tests passed.
- 17 reference contract examples passed.

Limitations:
- Complete authenticated cloud lifecycle not yet exercised.
- Amplify hosting and hosted browser integration pending.
- Live Bedrock invocation not yet verified.
- Synthetic exercise only; no real dispatch or rescue.

Next:
- Coordinate Cognito frontend authentication with Suhani.
- Verify cloud connection from the browser.
- Deploy frontend to Amplify.
- Execute and record the full R1-R7 exercise.

## 20 December — Amplify hosting and CORS integration

Backend branch: feat/integration-cors
Previously confirmed commit: 0e0789a

Verified:
- Amplify production frontend deployed.
- Resolved nested static asset HTTP 404 errors.
- All five required static files return HTTP 200.
- Hosted frontend renders successfully.
- Updated backend CORS to the exact Amplify HTTPS origin.
- Cloud CORS preflight returns HTTP 204.
- Authorization, Content-Type and Idempotency-Key allowed.
- Unauthenticated state access returns HTTP 401.

Frontend URL:
https://panaah-mission-control.amplify.app

Corrected deployment artifact SHA-256:
d993d7e4be5f331d36eb224d353e0b9cd59c62862d8342f056e6139ae96aae88

Limitations:
- Static asset relocation is a deployment workaround.
- Reproducible source-level packaging correction assigned to Suhani.
- Hosted authenticated lifecycle verification pending.
- Final product-quality frontend polish in progress.
- Live Sarathi Bedrock verification pending.

Next:
- Review and integrate stacked feature PRs.
- Deploy polished frontend.
- Verify and record the R1-R7 cloud exercise.
- Complete documentation and submission.
