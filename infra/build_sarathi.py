"""Build the optional IAM-only Sarathi stack locally; no AWS calls."""
import hashlib
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
# api_v2 imports the Dynamo/SQLite adapter types; neither adapter is instantiated.
MODULES = ("app.py", "session.py", "storage.py", "dynamo_storage.py", "api_v2.py", "sarathi.py")


def ref(name):
    return {"Ref": name}


def sub(value):
    return {"Fn::Sub": value}


def attr(name, key):
    return {"Fn::GetAtt": [name, key]}


def template(digest):
    return {
        "AWSTemplateFormatVersion": "2010-09-09",
        "Description": "OPTIONAL Panaah EXERCISE ONLY Sarathi - IAM invocation only; no HTTP API",
        "Parameters": {
            "ArtifactBucket": {"Type": "String", "MinLength": 3, "MaxLength": 63},
            "ArtifactKey": {"Type": "String", "Default": "panaah/panaah-sarathi-" + digest + ".zip"},
            "ModelId": {"Type": "String", "AllowedPattern": r"[a-z0-9-]+\.[A-Za-z0-9._:-]+",
                        "MaxLength": 200, "Description": "Approved DIRECT regional foundation model ID; no inference profile"},
        },
        "Resources": {
            "Logs": {"Type": "AWS::Logs::LogGroup", "Properties": {
                "LogGroupName": sub("/aws/lambda/${AWS::StackName}-sarathi"), "RetentionInDays": 3}},
            "Role": {"Type": "AWS::IAM::Role", "Properties": {
                "AssumeRolePolicyDocument": {"Version": "2012-10-17", "Statement": [{
                    "Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"},
                    "Action": "sts:AssumeRole"}]},
                "Policies": [{"PolicyName": "OneModelOnly", "PolicyDocument": {
                    "Version": "2012-10-17", "Statement": [
                        {"Effect": "Allow", "Action": "bedrock:InvokeModel", "Resource": sub(
                            "arn:${AWS::Partition}:bedrock:${AWS::Region}::foundation-model/${ModelId}")},
                        {"Effect": "Allow", "Action": ["logs:CreateLogStream", "logs:PutLogEvents"],
                         "Resource": attr("Logs", "Arn")},
                    ]}}]}},
            "Sarathi": {"Type": "AWS::Lambda::Function", "Properties": {
                "FunctionName": sub("${AWS::StackName}-sarathi"), "Runtime": "python3.12",
                "Handler": "sarathi.handler", "Role": attr("Role", "Arn"),
                "MemorySize": 128, "Timeout": 25, "Environment": {"Variables": {"MODEL_ID": ref("ModelId")}},
                "Code": {"S3Bucket": ref("ArtifactBucket"), "S3Key": ref("ArtifactKey")}}},
        },
        "Outputs": {"OperatorFunctionName": {"Value": ref("Sarathi")}},
    }


def build(directory):
    directory = Path(directory)
    directory.mkdir(parents=True, exist_ok=True)
    package = directory / "panaah-sarathi.zip"
    with ZipFile(package, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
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
    digest = hashlib.sha256(package.read_bytes()).hexdigest()
    stack = template(digest)
    manifest = {"sha256": digest, "artifactKey": stack["Parameters"]["ArtifactKey"]["Default"]}
    (directory / "panaah-sarathi.json").write_text(json.dumps(stack, indent=2) + "\n", encoding="utf-8")
    (directory / "panaah-sarathi-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


if __name__ == "__main__":
    print("EXERCISE ONLY — OPTIONAL Sarathi artifact build; no AWS calls")
    print(json.dumps(build(ROOT / "build"), indent=2))
