"""Generate a small console-uploadable CloudFormation stack. Run from repo root."""
import json
from pathlib import Path
ref=lambda key: {'Ref':key}
attr=lambda key,name:{'Fn::GetAtt':[key,name]}
sub=lambda value:{'Fn::Sub':value}
r={}
def resource(name,kind,**properties):
    r[name]={'Type':'AWS::'+kind,'Properties':properties}
resource('State','DynamoDB::Table',BillingMode='PAY_PER_REQUEST',AttributeDefinitions=[dict(AttributeName='id',AttributeType='S')],KeySchema=[dict(AttributeName='id',KeyType='HASH')])
resource('Logs','Logs::LogGroup',LogGroupName=sub('/aws/lambda/${AWS::StackName}-planner'),RetentionInDays=3)
resource('Role','IAM::Role',AssumeRolePolicyDocument=dict(Version='2012-10-17',Statement=[dict(Effect='Allow',Principal=dict(Service='lambda.amazonaws.com'),Action='sts:AssumeRole')]),Policies=[dict(PolicyName='Exercise',PolicyDocument=dict(Version='2012-10-17',Statement=[
    dict(Effect='Allow',Action=['dynamodb:GetItem','dynamodb:PutItem'],Resource=attr('State','Arn')),
    dict(Effect='Allow',Action=['logs:CreateLogStream','logs:PutLogEvents'],Resource=attr('Logs','Arn'))]))])
resource('Planner','Lambda::Function',FunctionName=sub('${AWS::StackName}-planner'),Handler='index.handler',Runtime='python3.12',Role=attr('Role','Arn'),MemorySize=256,Timeout=8,Environment=dict(Variables=dict(TABLE=ref('State'),SEED=json.dumps(json.loads(Path('frontend/public/scenario.json').read_text()),separators=(',',':')))),Code=dict(ZipFile=Path('backend/app.py').read_text()))
resource('Api','ApiGatewayV2::Api',Name=ref('AWS::StackName'),ProtocolType='HTTP',CorsConfiguration=dict(AllowOrigins=['http://localhost:5173',ref('Origin')],AllowMethods=['GET','POST','OPTIONS'],AllowHeaders=['content-type']))
resource('Invoke','Lambda::Permission',FunctionName=ref('Planner'),Action='lambda:InvokeFunction',Principal='apigateway.amazonaws.com',SourceArn=sub('arn:${AWS::Partition}:execute-api:${AWS::Region}:${AWS::AccountId}:${Api}/*'))
resource('Integration','ApiGatewayV2::Integration',ApiId=ref('Api'),IntegrationType='AWS_PROXY',IntegrationUri=attr('Planner','Arn'),PayloadFormatVersion='2.0')
for i,route in enumerate(['GET /health','GET /state','POST /simulate']):
    resource('Route'+str(i),'ApiGatewayV2::Route',ApiId=ref('Api'),RouteKey=route,Target=sub('integrations/${Integration}'))
resource('Stage','ApiGatewayV2::Stage',ApiId=ref('Api'),StageName='$default',AutoDeploy=True,DefaultRouteSettings=dict(ThrottlingRateLimit=3,ThrottlingBurstLimit=6))
r['Stage']['DependsOn']=['Route0','Route1','Route2']
template=dict(AWSTemplateFormatVersion='2010-09-09',Parameters=dict(Origin=dict(Type='String',Default='https://demo.invalid',Description='Exact HTTPS frontend origin without path or trailing slash')),Resources=r,Outputs=dict(ApiUrl=dict(Value=attr('Api','ApiEndpoint'))))
Path('build').mkdir(exist_ok=True)
Path('build/panaah.json').write_text(json.dumps(template,indent=2))
