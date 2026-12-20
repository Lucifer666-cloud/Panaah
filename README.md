# Panaah

### When the road disappears, help should still find a way.

**AWS Winter Hacks 2026**

Panaah is a winter rescue planning and safe-haven coordination prototype that helps human coordinators evaluate disruptions, compare rescue proposals, manage refuge capacity and explore alternative scenarios.

**EXERCISE ONLY — Not an operational emergency service.**

## Live Demo

[Open Panaah Mission Control](https://panaah-mission-control.amplify.app/)

The hosted exercise uses authenticated coordinator access. Recorded Sarathi reference cases are separately labelled.

## The Problem

Winter emergencies can disrupt road connectivity, isolate travellers and make rescue coordination difficult.

Decision-makers need to understand changing route availability, team capacity and refuge availability before committing resources.

## Our Solution

Panaah combines deterministic graph-based planning, transactional exercise state, an interactive mission control dashboard and evidence-backed decision support.

## Key Features

- Interactive rescue network and road closures
- Human-reviewed incident and proposal workflow
- Capacity-aware rescue recommendations
- Plan invalidation and replacement after disruptions
- Transactional team assignments and refuge reservations
- Isolated what-if simulations
- Sarathi read-only exercise intelligence
- Revision history and CSV/PDF exercise reports
- Authenticated AWS-hosted exercise backend

## System Architecture

    Human Coordinator
            |
    AWS Amplify / React Mission Control
            |
            +--- Amazon Cognito Authentication
            |
            +--- Sarathi Evidence-backed Analysis
            |       |
            |       +--- Recorded Reference Cases
            |
    Amazon API Gateway
            |
    AWS Lambda
            |
    Deterministic Planning Engine
            |
    Amazon DynamoDB

    Infrastructure: AWS CloudFormation
    Logging: Amazon CloudWatch

## AWS Services

| Service | Purpose |
|---|---|
| AWS Amplify | Frontend hosting |
| Amazon Cognito | Coordinator authentication |
| Amazon API Gateway | Authenticated API access |
| AWS Lambda | Exercise backend execution |
| Amazon DynamoDB | Conditional and persistent exercise state |
| AWS CloudFormation | Infrastructure provisioning |
| Amazon CloudWatch | Application logging |

An optional Amazon Bedrock model-selection experiment was also deployed separately. Successful live model-assisted analysis was not established for this submission.

## Demonstrated Exercise

The synthetic winter corridor contains five modeled travellers, two rescue teams and three refuges.

| Scenario | Deterministic result |
|---|---|
| Initial rescue proposal | Alpha to Hotel B, 31 minutes |
| Road K-I closes | Approved plan requires review |
| Replacement proposal | Alpha to Hall C, 35 minutes |
| Additional hypothetical J-I closure | No eligible plan |
| Independent temporary refuge at J | 22 minutes |
| Completed exercise | Five modeled arrivals at Hall C |

All travel times are synthetic, simulated estimates and exclude loading.

### Exercise Lifecycle

| Revision | Action |
|---|---|
| R1 | Incident reported |
| R2 | Incident reviewed |
| R3 | Initial plan approved |
| R4 | Road closure invalidates approved plan |
| R5 | Replacement plan approved |
| R6 | Exercise contact acknowledged |
| R7 | Exercise arrival acknowledged |

## Sarathi

Sarathi provides bounded, read-only exercise intelligence through supported questions, confirmed API evidence and separately labelled recorded reference cases.

Its capabilities include:

- Incident analysis
- Rescue team availability
- Refuge capacity analysis
- Network disruption analysis
- Ranked rescue proposals
- Explanation of invalidated plans
- What-if simulations

The demonstrated website uses deterministic analysis, not live generative-model responses.

Sarathi cannot approve proposals, dispatch teams, contact emergency services or create real reservations.

## Technical Stack

- Python 3.12
- React
- TypeScript
- Vite
- Graph-based deterministic planning
- SQLite for local exercise persistence
- Amazon DynamoDB for cloud exercise persistence
- AWS serverless infrastructure

## Local Development

Clone the repository:

    git clone https://github.com/Lucifer666-cloud/Panaah.git
    cd Panaah

See the following documentation for local execution, authentication, API contracts and deployment:

- [Local API](docs/LOCAL-V2.md)
- [API contract](docs/CONTRACT-V2.md)
- [AWS deployment](docs/CLOUD-V2.md)
- [DynamoDB storage](docs/DYNAMO-STORAGE.md)
- [Sarathi](docs/SARATHI.md)

## Verification

Backend:

    uv run --no-project --python 3.12 python -m unittest discover -s backend -p "test_*.py"
    uv run --no-project --python 3.12 python docs/check_contract_v2_examples.py
    uv run --no-project --python 3.12 python backend/sarathi.py --case all

Frontend:

    cd frontend
    npm ci
    npm run build
    node --experimental-strip-types --test tests/sarathi.test.mjs

Release verification on 20 December 2026:

- 73 backend tests passed.
- 17 contract examples passed.
- 10 deterministic Sarathi reference cases completed.
- TypeScript compilation and Vite production build passed.
- npm audit reported zero vulnerabilities.

## Safety and Limitations

Panaah is a synthetic exercise prototype.

- No real-time road safety guarantees
- No personal GPS or genuine distress information
- No automatic rescue dispatch or emergency contact
- No real-world refuge reservations
- Human approval required for exercise state changes
- Simulations do not modify confirmed exercise state
- Recorded reference cases are independent of current exercise state

## Future Scope

- Validated geospatial road network integration
- Verified weather and road disruption feeds
- Multi-incident resource coordination
- Expanded coordinator-authorized workflows
- Evaluated and policy-constrained model-assisted intelligence

These are proposed extensions, not implemented capabilities of the submitted prototype.

## AI Disclosure

ChatGPT and AI-assisted development tools were used during project planning, implementation, testing, documentation and video preparation. The submission video uses AI-generated narration.

The demonstrated rescue calculations are deterministic. Recorded reference responses are explicitly identified.

## Team

### Yash Avinash Mahajan

Backend, planning engine, intelligence systems, transactions, AWS infrastructure and integration.

### Suhani Bharti

Frontend, interactive dashboard, network visualisation, user workflows, Amplify hosting and integration testing.

---

Built for AWS Winter Hacks 2026.
