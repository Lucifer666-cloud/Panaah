"""Offline build of EXERCISE ONLY cloud v2 artifacts. No AWS calls."""
import hashlib
import json
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from api_v2 import CORS_HEADERS, ROUTES
from cloud_v2 import ACCESS_SCOPE, COORDINATOR_GROUP
from dynamo_storage import SESSION_ID

MODULES = ("app.py", "session.py", "storage.py", "dynamo_storage.py",
           "api_v2.py", "cloud_v2.py")


def ref(name):
    return {"Ref": name}


def attr(name, key):
    return {"Fn::GetAtt": [name, key]}


def sub(value):
    return {"Fn::Sub": value}


def package(path):
    with ZipFile(path, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        files = [(name, ROOT / "backend" / name) for name in MODULES]
        files.append(("scenario.json", ROOT / "frontend/public/scenario.json"))
        for name, source in sorted(files):
            payload = source.read_bytes()
            if name.endswith(".py"):
                compile(payload, name, "exec")
            entry = ZipInfo(name)
            entry.compress_type = ZIP_DEFLATED
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, payload, compress_type=ZIP_DEFLATED, compresslevel=9)
    return hashlib.sha256(path.read_bytes()).hexdigest()


def template(digest):
    resources = {}

    def resource(name, kind, **props):
        resources[name] = {"Type": "AWS::" + kind, "Properties": props}

    issuer = sub("https://cognito-idp.${AWS::Region}.${AWS::URLSuffix}/${Pool}")
    resource("ExerciseState", "DynamoDB::Table", BillingMode="PAY_PER_REQUEST",
             AttributeDefinitions=[{"AttributeName": "id", "AttributeType": "S"}],
             KeySchema=[{"AttributeName": "id", "KeyType": "HASH"}],
             DeletionProtectionEnabled=False)
    resource("Pool", "Cognito::UserPool", UserPoolName=sub("${AWS::StackName}-operators"),
             UserPoolTier="LITE", DeletionProtection="INACTIVE",
             AdminCreateUserConfig={"AllowAdminCreateUserOnly": True},
             UsernameConfiguration={"CaseSensitive": False}, MfaConfiguration="OFF",
             Policies={"PasswordPolicy": {"MinimumLength": 12, "RequireUppercase": True,
                                          "RequireLowercase": True, "RequireNumbers": True,
                                          "RequireSymbols": True, "TemporaryPasswordValidityDays": 1}})
    resource("Client", "Cognito::UserPoolClient", UserPoolId=ref("Pool"),
             ClientName="panaah-exercise", GenerateSecret=False,
             ExplicitAuthFlows=["ALLOW_USER_SRP_AUTH", "ALLOW_USER_PASSWORD_AUTH",
                                "ALLOW_REFRESH_TOKEN_AUTH"],
             AccessTokenValidity=15, IdTokenValidity=15, RefreshTokenValidity=1,
             TokenValidityUnits={"AccessToken": "minutes", "IdToken": "minutes",
                                 "RefreshToken": "days"},
             PreventUserExistenceErrors="ENABLED", EnableTokenRevocation=True)
    resource("Coordinators", "Cognito::UserPoolGroup", UserPoolId=ref("Pool"),
             GroupName=COORDINATOR_GROUP, Description="Synthetic exercise coordinators only")
    resource("Api", "ApiGatewayV2::Api", Name=sub("${AWS::StackName}-v2"),
             ProtocolType="HTTP", CorsConfiguration={"AllowOrigins": [ref("Origin")],
                 "AllowMethods": ["GET", "POST", "OPTIONS"],
                 "AllowHeaders": [name.lower() for name in CORS_HEADERS], "MaxAge": 60})
    resource("Authorizer", "ApiGatewayV2::Authorizer", ApiId=ref("Api"),
             Name="CognitoAccessToken", AuthorizerType="JWT",
             IdentitySource=["$request.header.Authorization"],
             JwtConfiguration={"Audience": [ref("Client")], "Issuer": issuer})
    for logical, suffix in (("ApiLogs", "exercise-api"), ("InitLogs", "exercise-init")):
        resource(logical, "Logs::LogGroup",
                 LogGroupName=sub("/aws/lambda/${AWS::StackName}-" + suffix), RetentionInDays=3)
    for role, logs in (("ApiRole", "ApiLogs"), ("InitRole", "InitLogs")):
        resource(role, "IAM::Role", AssumeRolePolicyDocument={"Version": "2012-10-17",
                 "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"},
                                "Action": "sts:AssumeRole"}]},
                 Policies=[{"PolicyName": "SingleExercise", "PolicyDocument": {"Version": "2012-10-17",
                   "Statement": [{"Effect": "Allow", "Action": ["dynamodb:GetItem", "dynamodb:PutItem"],
                     "Resource": attr("ExerciseState", "Arn"),
                     "Condition": {"ForAllValues:StringEquals": {"dynamodb:LeadingKeys": [SESSION_ID]},
                                   "Null": {"dynamodb:LeadingKeys": "false"}}},
                    {"Effect": "Allow", "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
                     "Resource": attr(logs, "Arn")} ]}}])
    code = {"S3Bucket": ref("ArtifactBucket"), "S3Key": ref("ArtifactKey")}
    resource("ApiFunction", "Lambda::Function", FunctionName=sub("${AWS::StackName}-exercise-api"),
             Runtime="python3.12", Handler="cloud_v2.handler", Role=attr("ApiRole", "Arn"),
             MemorySize=256, Timeout=12, Code=code,
             Environment={"Variables": {"TABLE": ref("ExerciseState"), "API_ID": ref("Api"),
                                        "ISSUER": issuer, "CLIENT_ID": ref("Client"), "ORIGIN": ref("Origin")}})
    resource("Initializer", "Lambda::Function", FunctionName=sub("${AWS::StackName}-exercise-init"),
             Runtime="python3.12", Handler="cloud_v2.initialize_handler", Role=attr("InitRole", "Arn"),
             MemorySize=256, Timeout=12, Code=code,
             Environment={"Variables": {"TABLE": ref("ExerciseState")}})
    resource("Integration", "ApiGatewayV2::Integration", ApiId=ref("Api"),
             IntegrationType="AWS_PROXY", IntegrationUri=attr("ApiFunction", "Arn"),
             PayloadFormatVersion="2.0")
    dependencies = []
    for index, (path, method) in enumerate(ROUTES.items()):
        name, permission = f"Route{index}", f"Invoke{index}"
        resource(name, "ApiGatewayV2::Route", ApiId=ref("Api"),
                 RouteKey=f"{method} {path}", AuthorizationType="JWT",
                 AuthorizerId=ref("Authorizer"), AuthorizationScopes=[ACCESS_SCOPE],
                 Target=sub("integrations/${Integration}"))
        # Only the exact stage, method and path of each approved route.
        resource(permission, "Lambda::Permission", FunctionName=ref("ApiFunction"),
                 Action="lambda:InvokeFunction", Principal="apigateway.amazonaws.com",
                 SourceAccount=ref("AWS::AccountId"),
                 SourceArn=sub("arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/$default/"
                               + method + path))
        dependencies.extend((name, permission))
    resource("Stage", "ApiGatewayV2::Stage", ApiId=ref("Api"), StageName="$default",
             AutoDeploy=True, DefaultRouteSettings={"ThrottlingRateLimit": 3, "ThrottlingBurstLimit": 6})
    resources["Stage"]["DependsOn"] = dependencies
    outputs = {"ApiUrl": attr("Api", "ApiEndpoint"), "UserPoolId": ref("Pool"),
               "AppClientId": ref("Client"), "Issuer": issuer,
               "InitializerName": ref("Initializer"), "TableName": ref("ExerciseState")}
    return {"AWSTemplateFormatVersion": "2010-09-09",
            "Description": "Panaah EXERCISE ONLY - authenticated v2; no public dispatch",
            "Parameters": {
                "ArtifactBucket": {"Type": "String", "MinLength": 3, "MaxLength": 63,
                                   "Description": "Private same-account, same-region artifact bucket; create only after cost approval"},
                "ArtifactKey": {"Type": "String", "Default": "panaah/panaah-v2-" + digest + ".zip",
                                "Description": "Upload matching generated ZIP to this exact key"},
                "Origin": {"Type": "String", "Default": "http://localhost:5173",
                           "AllowedPattern": r"(http://(localhost|127\.0\.0\.1):5173|https://[A-Za-z0-9.-]+)",
                           "Description": "Exact frontend origin, no wildcard or trailing slash"},
            },
            "Resources": resources, "Outputs": {key: {"Value": value} for key, value in outputs.items()}}


def build(directory):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    archive = directory / "panaah-v2.zip"
    digest = package(archive)
    stack = template(digest)
    manifest = {"sha256": digest, "artifactKey": stack["Parameters"]["ArtifactKey"]["Default"]}
    (directory / "panaah-v2.json").write_text(json.dumps(stack, indent=2) + "\n", encoding="utf-8")
    (directory / "panaah-v2-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


if __name__ == "__main__":
    print("EXERCISE ONLY — local artifact build; no AWS calls")
    print(json.dumps(build(ROOT / "build"), indent=2))
