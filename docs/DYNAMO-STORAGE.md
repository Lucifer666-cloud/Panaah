# Panaah A4.1 — DynamoDB storage adapter (EXERCISE ONLY)

No AWS account, credentials, credits, SDK installation, network requests or
resources are needed for this checkpoint. The adapter accepts an injected
low-level DynamoDB client. Tests use a narrow in-memory protocol double with
atomic condition checking, NOT DynamoDB Local or the AWS service.
Local HTTP v2 still uses SQLite. V1 and the existing stack generator are
unchanged; no v2 cloud routes or permissions are added.

## Item model

One fixed synthetic incident, I-01, uses one item with partition key
id (S) = exercise-v2. The anonymous v1 example uses id = demo and remains
untouched. No arbitrary exercise IDs or public initialization endpoints.

Attributes:
- id: DynamoDB String, exercise-v2.
- revision: DynamoDB Number representing the current positive revision.
- payload: DynamoDB String containing JSON with schema_version=1, the exact
  original synthetic fixture and ordered commands (revision, kind, args).

Each committed command is replayed through the same ExerciseSession lifecycle
rules used by SQLite. This reconstructs team assignment, held places, arrival
occupancy, ordered audit entries and historical idempotency receipts together.
Do not persist independent team/refuge records in this limited exercise.

## Initialization and reads

Normal DynamoStoredSession(client, table_name, baseline) requires an existing
valid item. Only an explicit trusted initializer may construct with
initialize=True; this conditionally creates a missing item and never replaces
an existing item. Concurrent initializers use attribute_not_exists(id).
A missing, corrupted or incompatible item fails closed; there is no reset
endpoint or automatic fallback to fixture data.

Every GetItem requests ConsistentRead=True. The complete item is restored into
one consistent model snapshot. Proposals and simulations never write.
The adapter imports no boto3 at startup and never configures credentials.

## Conditional mutation

1. Strongly read the item and reconstruct its pre-mutation state.
2. Apply the exact original client revision and command in memory.
3. For an exact historical approval/closure retry, return its original
   receipt without a write.
4. For a new command, serialize updated revision plus complete command history.
5. PutItem with the condition revision = observed revision AND payload =
   observed payload. The single conditional write records all effects or none.
6. If the condition fails, strongly reread the winner. If the exact same
   idempotent request already committed, return its original receipt.
   Otherwise surface a conflict. Do not automatically update the user's revision.

A lost response after a commit can be reconciled by reading state and retrying
the identical approval/closure with its original ID and revision. Review and
status updates have no idempotency IDs; refresh state rather than blindly retry.

Known transient service errors or transport errors map to the existing 503
contract. Unexpected failures and integrity failures map to a generic 500
in api_v2.dispatch; stale/conflicting requests remain 409. The adapter does
not automatically retry a new mutation. SDK transport/retry behaviour remains
to be verified with the actual service during authorized deployment testing.

## Limits and tradeoffs

DynamoDB limits item size to 400 KB, including attribute names and values.
The adapter caps the serialized JSON payload at 300 KiB and refuses a write
before exceeding that conservative boundary. The exercise is short and
single-incident; full replay and item rewrite cost grow with history.
There is no archive, compaction, multi-incident support, or migration of
arbitrary SQLite sessions in this checkpoint.

A cloud demo will initialize a fresh synthetic R1 exercise, not upload a
developer's SQLite file or personal information.

## Local validation

From repository root:

    (unset TABLE SEED; uv run --no-project --python 3.12 python -m unittest discover -s backend -v)

Expected: 46 tests, including 13 Dynamo adapter tests. The reference sequence
checks all 17 success examples through api_v2.dispatch with the protocol double,
including 31/35/unreachable/22 minutes, six committed commands, final R7, and
read-only simulation. Independent adapter instances and deterministic write
races model competing approvals; also test initialization, exact retries,
uncertain commit, transient failure, incompatible fixture, invalid history,
missing item and payload cap. Existing HTTP tests still use SQLite.

## Not yet deployed

Before any cloud writes: build a separate authorized v2 Lambda integration,
restrict its IAM role to the exercise item, implement Cognito JWT validation
and coordinator authorization, confirm account/region/credits/budget and
cleanup plan, then run actual AWS smoke/concurrency tests. Until those succeed,
claim only an offline-tested adapter and the verified local SQLite API.
Never expose anonymous mutations or claim real rescue capability.

Official references:
- https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_PutItem.html
- https://docs.aws.amazon.com/amazondynamodb/latest/APIReference/API_GetItem.html
- https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Constraints.html
