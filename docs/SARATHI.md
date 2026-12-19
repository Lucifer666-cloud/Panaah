# Sarathi — EXERCISE ONLY

Status: offline implementation and optional operator-only deployment candidate.
No live AWS inference, token costs, or model accuracy have been measured.

Sarathi is a constrained proof of AI tool selection, not an autonomous agent,
medical triage, real rescue service, or general-purpose chatbot. It operates
only on a fresh, scripted synthetic exercise replay at R2 or R4. It does not
read or write a live exercise database, and is not connected to the frontend.
The core approval lifecycle, local API and cloud v2 API are unchanged.

## Local evidence mode

From the repository root with Python 3.12:

```bash
uv run --no-project --python 3.12 python backend/sarathi.py --case all
uv run --no-project --python 3.12 python backend/sarathi.py --case both-roads --json
uv run --no-project --python 3.12 python backend/sarathi.py --case temporary-j --json
```

Every result says DETERMINISTIC_OFFLINE, uses the existing engine, and has
a snapshot ID, case, tool, arguments, calculated evidence and limitations.
The JSON includes eligible plans and rejected combinations where applicable.
No model-generated text is claimed in this mode. The synthetic snapshots
are newly reconstructed, independent of your running SQLite session.

| Case | Revision | Expected requested tool | Expected evidence |
| --- | --- | --- | --- |
| incident | R4 | get_incident | Five modeled people, ASSIGNED |
| resources | R4 | get_resources | Hotel B: three free, five held |
| network | R4 | get_network_status | J-S and K-I closed |
| initial-plan | R2 | get_proposals | Alpha to Hotel B, 31 min |
| replacement | R4 | get_proposals | Alpha to Hall C, 35 min |
| current-plan | R4 | explain_plan | Historical 31 min plan NEEDS_REVIEW, 35 min replacement |
| both-roads | R4 | simulate | Extra J-I closure; 0/5, N/A |
| temporary-j | R4 | simulate | Independent opening of J; 5/5, 22 min |
| remove-alpha | R2 | simulate | Bravo to Hotel B, 37 min |
| eleven-people | R2 | simulate | 0/11, N/A |

The two R4 counterfactuals are independent, not accumulated.
The 31-minute historical plan is not current or safe; the 35-minute
replacement needs human approval in the actual exercise engine.

## Model-assisted selection (optional, NOT deployed)

**Do not deploy or invoke until account, region, credit restrictions,
model eligibility and an approved cost ceiling are checked separately.**

The IAM-only Lambda handler accepts a fixed synthetic case ID and explicit
exercise confirmation, not raw user text or arbitrary reports. It uses a
single Bedrock Converse request with six tool specifications, a 256-token
output limit, no SDK retries, and bounded connect/read timeout. Model
selection is limited to a direct regional foundation model for which the
account and region explicitly permit non-streaming Converse tool use.

The model is given only the predefined question, revision and schematic
closure IDs, not any personal information or credentials. The handler
accepts exactly one requested tool and exact matching arguments for the
chosen case. It independently checks simulator edits via API v2 validation.
The tool selector has no approval, road-event, contact, storage mutation,
dispatch or network tool. The existing deterministic engine computes all
routes, durations and modeled coverage. Source is BEDROCK_TOOL_SELECTION
only when the model response is valid; Python renders the evidence-backed
answer. Arbitrary model prose is discarded, and no second request is sent.
An unavailable model or rejected request returns an explicit error with
no fabricated answer or silent offline fallback.

This deliberately evaluates a small labelled question set; it does not
demonstrate general natural-language coverage, autonomous multi-step agents,
incident extraction, live operational state access or conversational memory.
Model choice, actual tool request representation, real model accuracy,
regional availability, pricing, and security enforcement remain unverified.

## Build and offline test

```bash
(
  unset TABLE SEED
  uv run --no-project --python 3.12 python -m unittest discover -s backend -p "test_sarathi.py" -v
  uv run --no-project --python 3.12 python -m unittest discover -s backend -v
  uv run --no-project --python 3.12 python docs/check_contract_v2_examples.py
  uv run --no-project --python 3.12 python infra/build.py
  uv run --no-project --python 3.12 python infra/build_v2.py
  uv run --no-project --python 3.12 python infra/build_sarathi.py
)
```

The new ignored outputs are panaah-sarathi.zip, panaah-sarathi.json and
panaah-sarathi-manifest.json under build/. Only approved package modules and
the existing synthetic scenario are included. There is no AWS dependency
for the offline test; fake Bedrock responses verify the adapter, not model
learning, real authentication or cost.

## Later authorized cloud checkpoint

The separate optional stack contains a function, execution role and
three-day log group only. No API Gateway integration, function URL,
DynamoDB permission, public invoke permission, secret or external send.
The role permits bedrock:InvokeModel on exactly the selected regional
foundation model ARN and scoped log actions. Account administrators must
restrict lambda:InvokeFunction to trusted operators; the event confirmation
string is not an authorization credential.

If approved later, review regional direct model tool support, pricing,
credit applicability (including any model/provider restriction), IAM and
budget first; never use an inference profile, cross-account role, paid plan
upgrade or marketplace subscription as a workaround. Upload the ZIP to an
approved private same-region artifact bucket using the matching hash key,
then create a short-named optional CloudFormation stack with the actual
approved ModelId. There is intentionally no default model ID. If only
cross-region inference is supported, stop rather than relax permissions.

Use the authorized Lambda console test with the event below only after
permission and billing approval:

```json
{"case":"both-roads","confirm":"EXERCISE_ONLY_BEDROCK"}
```

A correct response must be labeled EXERCISE, source BEDROCK_TOOL_SELECTION,
snapshot SYNTHETIC-I-01-R4, tool simulate, close ["J-I"], covered 0,
people 5, no plans, time N/A. A second independent authorized test for
temporary-j should be 5/5, 22 simulated minutes. One model invocation
per accepted console event, not a global cost cap. The confirmation
field does not prevent repeated invocations by an authorized operator.
Do not repeatedly retry unavailable/denied models. Optional evidence:
record only non-sensitive returned case, tool, exact computed result,
model ID if appropriate, and runtime. If testing the ten cases, record
actual selections / ten, failures and timing; fake-response tests are not
model accuracy. All model calls and Lambda/S3/log use may incur charges.

If unavailable, omit Bedrock claims and show deterministic evidence mode
or Simulation Lab instead. The core exercise is unaffected. After demo
delete the optional stack, verify removal of function/role/log group, and
remove only its dedicated S3 artifact (including versions if applicable).
Do not remove another stack's shared bucket or artifacts. Review delayed
billing usage, and preserve honest test/demo evidence for submission.
