# Cloud v2 backend — EXERCISE ONLY

Status: offline deployable candidate. No AWS resources created, no AWS service integration
or token-signature test executed. The pilot is a synthetic planning exercise, not a rescue
dispatch service. No real distress or personal location data. Human approval remains required.

## Local build and checks

From the repository root, with Python 3.12 and the A4.1 adapter present:

```bash
(
  unset TABLE SEED
  uv run --no-project --python 3.12 python -m unittest discover -s backend -v
  uv run --no-project --python 3.12 python docs/check_contract_v2_examples.py
  uv run --no-project --python 3.12 python infra/build.py
  uv run --no-project --python 3.12 python infra/build_v2.py
)
```

No AWS CLI, boto3 installation or credentials are required by these offline checks.
The original v1 build remains independent and unchanged. The build produces:

- `build/panaah-v2.zip`: six Python modules and the synthetic scenario, with a
  reproducible archive for identical source bytes and compression implementation.
- `build/panaah-v2.json`: CloudFormation JSON template referencing the ZIP in S3.
- `build/panaah-v2-manifest.json`: ZIP SHA-256 and exact S3 object key.

Keep build files ignored. On Windows, line-ending conversion may change source bytes
and therefore produce a different (valid) ZIP hash from another machine.

## Trust boundary

Browser -> API Gateway HTTP API (JWT authorizer) -> Lambda -> DynamoDB.
The separate IAM-invoked initializer seeds the one exercise only if absent;
repeat initialization does not reset, erase, or overwrite an existing exercise.
It has no API route, function URL, or API Gateway invocation permission.

All seven v2 routes require the same Cognito user pool and client, an access
token with the scope `aws.cognito.signin.user.admin` (a Cognito user-service
scope, not AWS account administrator privileges), and membership in the
single `coordinators` group. The handler checks the trusted gateway claims,
expected API and stage, token type, issuer, client ID, scope and exact group.
No raw request bearer token is decoded or trusted by the handler. IAM must
restrict direct invocation to trusted account operators and the exact configured
Gateway routes; do not grant untrusted callers Lambda invocation permission.
Gateway validates JWT signatures and expiry; the offline tests emulate its
payload, not its security implementation. Real claim representation, expiry,
invalid token rejection and group membership must be verified against AWS.

Each function role permits only consistent reads and conditional writes by
application logic (GetItem/PutItem permissions), limited to its own exercise
table and the key `exercise-v2`. Log permissions target only its associated
log group, with three-day retention. The API role cannot invoke the initializer.
No Bedrock, external sends, actual contact, automatic dispatch or secret sharing.

The pool is Lite, admin-created users only, no self-service signup, no client
secret, no SMS/email authentication infrastructure, MFA off for this short
synthetic exercise, not production authentication. Access tokens last 15
minutes. A frontend must handle token expiry and hold its access token in
memory, never commit it, include it in a VITE build, share it in chat or write
it to logs. Only one configured frontend origin is allowed; the local default
is http://localhost:5173 (or explicitly select http://127.0.0.1:5173). API Gateway supplies CORS and automatic preflight. Its exact header allowlist includes
Authorization, Content-Type and optional Idempotency-Key (ignored for replay;
requestId/eventId in the validated JSON body remain authoritative).
There is no public default route. Cloud v2 success bodies use the agreed
contract; gateway-generated authentication, routing and throttling errors can
have a different envelope from application errors. Handle HTTP status before
parsing an application error body. Do not automatically repeat a write after
an ambiguous network failure: refresh and use the same idempotency key where
the contract supports it.

## Deployment is a separate, gated checkpoint — do not execute yet

Before creating resources, confirm credits, owning AWS account, supported region,
billing access, and approved maximum spend. Use a single teammate-owned account
with permission to deploy; do not share root credentials or cross-account keys.
Review service availability, current AWS pricing and any quotas for that account.
This template is not a cost cap: throttling is a target, not a guaranteed limit;
usage, Cognito new users, Lambda, API requests, on-demand DynamoDB, logs,
and S3 storage/requests can incur charges. No provisioned concurrency, NAT
gateway, VPC, paid AI endpoint, or CloudFormation custom resource is included.

After the separate deployment go-ahead:

1. In the selected region, create or use an approved private artifact S3 bucket
   in the same account. Keep all public access blocked and default encryption.
   Upload the generated ZIP to the exact manifest key. Do not upload secrets.
2. In CloudFormation, create a separate short-named stack
   (e.g. `panaah-v2-exercise`) using the local JSON template and exact artifact
   bucket/key. Start with the default local origin; update that setting to the
   exact HTTPS Amplify origin only during integration. Review changes and the
   IAM capability acknowledgement. Stop if changes are unexpected.
3. Verify stack creation. In Cognito, create only a synthetic test coordinator
   and manually add it to `coordinators`. Use a secure local method to set or
   change its strong password. Do not put passwords, tokens, keys, access
   codes, or MFA codes in chat, files, screenshots, Git or shell history.
   A later checkpoint supplies a safe local token acquisition/test procedure.
4. As an authorized AWS console operator, invoke the **InitializerName**
   function via Lambda's test event `{"action":"initialize-exercise"}`.
   A fresh stack should report revision 1. Repeating it must preserve the
   current revision. No initializer invocation through the HTTP API.
5. Verify unauthorized requests are rejected without mutation, check real
   JWT access token and exact coordinator membership, test non-coordinator
   denial, then use the agreed 17-example sequence on a fresh stack and confirm
   R7, six audit records, and five Hall C exercise arrivals. Never call an
   existing R7 exercise a fresh one or reset it silently. If a fresh test is
   needed, use local SQLite or an explicitly approved disposable stack.
6. Verify frontend CORS and live integration separately. Do not mark live AWS
   tests as passed until actual sanitized results are recorded.

If cloud setup fails or credits are unavailable, use the already-tested local
SQLite HTTP v2 service and disclose local-only status. Do not substitute public
unprotected mutations, share credentials, or remove authorization.

## Clean-up after an approved deployment

Stop frontend access and delete the disposable CloudFormation stack after demo
evidence is captured. Verify deletion of its API, Lambdas, IAM roles, pool,
table and log groups. A failed deletion must be investigated, not silently
ignored. The separately managed artifact bucket/object is not owned by the
stack: delete the specific demo artifact, all its versions/delete markers if
versioning is enabled, and the bucket only if dedicated to this demo and empty.
Check any Amplify app separately, and billing usage after reporting delay.
Never delete another project's shared artifacts.

## Limitations

Single synthetic exercise, bounded single Dynamo item, no production identity
or disaster-response service. No real JWT service or CloudFormation deployment
has been tested. SDK is from the Lambda Python runtime; its installed version
and real DynamoDB request behavior remain deployment checks. Offline tests check
the generated template's structure and exact Lambda package, not CloudFormation
service acceptance. No frontend, v1 contract, or fixture changes.
