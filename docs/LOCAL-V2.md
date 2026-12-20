# Panaah local HTTP API v2 — EXERCISE ONLY

A3.4 implements the contract proposed in CONTRACT-V2.md, approved by both
developers as reported by Yash. Only contract implementation-status wording
and the model checker's scope message changed; schemas and JSON examples are unchanged. PR approval/merging is tracked separately.

## Run locally

From repository root, in terminal 1 (Git Bash):

    DB="build/exercise-v2/demo-$(date +%Y%m%d-%H%M%S).sqlite3"
    uv run --no-project --python 3.12 python backend/local_v2.py --db "$DB"

The server listens only on 127.0.0.1:8001, accepts browser requests from
http://localhost:5173, and creates a new operator token per run. Its startup
output gives the token FILE location but never its contents.
If port 8001 is busy, select another local port with --port 8002.
If Vite uses a different local port/origin, use --origin with that exact
http://localhost:PORT or http://127.0.0.1:PORT origin. No hosted origins.

The DB and generated token file are in ignored build/ by default.
Keep the operator token local, out of chat, screenshots, commits, browser
persistent storage, Vite environment variables, a hosted UI and command
arguments. It is a local capability, not a real user identity. The file
has restrictive permissions where supported; Windows uses inherited ACLs.
Stop with Ctrl+C; the DB is retained and token file is removed on graceful
shutdown. If the process crashes, its old token file may remain but cannot
authenticate to a restarted server; delete stale token files when no
longer needed. Never delete a running server's active token file.

In terminal 2, from repository root, set TOKEN_FILE to the relative path
of the actual operator-*.local file printed by terminal 1 (not its contents).
Then run:

    uv run --no-project --python 3.12 python backend/demo_api_v2.py --token-file "$TOKEN_FILE"

Requires R1 and refuses to replay a completed or partially completed DB.
The 17 approved examples run as actual authenticated requests and end at R7.
Use --port if the server uses a nondefault port.

Restart terminal 1's server using the SAME DB value; set TOKEN_FILE in
terminal 2 to the NEW file printed at startup. Then run:

    uv run --no-project --python 3.12 python backend/demo_api_v2.py --token-file "$TOKEN_FILE" --expect-completed

This checks the exact final persisted snapshot without mutating it.
Use a new database path for a fresh exercise.

## Frontend integration

Public v1 stays at port 8000; local persisted v2 is at port 8001.
The teammate owns UI integration, and must use the agreed contract.
Each v2 request requires the Authorization: Bearer header, with the local
token entered by the operator at runtime and kept only in UI memory.
Do not bundle it or permit hosted origins. Do not send a token to v1.
Always show EXERCISE ONLY, preserve the last confirmed revision, and
refresh /v2/state after mutations or 409 conflicts. V2 failure must not
silently switch to a browser exercise. Do not reuse stale receipts as state.

## Test

    (unset TABLE SEED; uv run --no-project --python 3.12 python -m unittest discover -s backend -v)

This runs existing engine/storage tests plus real loopback HTTP tests for
the approved examples, auth, CORS, body validation, stale and duplicate
operations, competing approvals, SQLite busy errors, corrupt history
and server restart. The test seeding and demo use only local SQLite.

No v2 endpoint is exposed by backend/app.py or infra/build.py. No AWS,
credentials, dispatch, personal reports, or production-auth claims.
