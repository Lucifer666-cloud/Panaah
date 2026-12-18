"""Single-incident exercise. No real routing, user data or dispatch."""
import copy
import heapq
import json
import os
from pathlib import Path

def seed():
    if 'TABLE' in os.environ:
        import boto3
        tab = boto3.resource('dynamodb').Table(os.environ['TABLE'])
        item = tab.get_item(Key={'id':'demo'},ConsistentRead=True).get('Item')
        if item:
            return json.loads(item['payload'])
        raw = os.environ['SEED']
        try:
            tab.put_item(Item={'id':'demo','payload':raw},ConditionExpression='attribute_not_exists(id)')
        except tab.meta.client.exceptions.ConditionalCheckFailedException:
            return json.loads(tab.get_item(Key={'id':'demo'},ConsistentRead=True)['Item']['payload'])
        return json.loads(raw)
    return json.loads((Path(__file__).resolve().parents[1]/'frontend/public/scenario.json').read_text())

def shortest(graph,start,end):
    queue=[(0,[start])]
    seen=set()
    while queue:
        cost,path=heapq.heappop(queue)
        node=path[-1]
        if node in seen: continue
        if node==end: return cost,path
        seen.add(node)
        for nxt,t in graph.get(node,[]):
            if nxt not in seen: heapq.heappush(queue,(cost+t,path+[nxt]))
    return None

def simulate(base, edits):
    if not isinstance(edits,dict) or set(edits)-{'close','removeTeam','openJ','people'}:
        raise ValueError('Unknown input')
    s=copy.deepcopy(base)
    closed=edits.get('close',[])
    valid={a+'-'+b for a,b,_ in s['edges']}
    if not isinstance(closed,list) or any(type(e)!=str or e not in valid for e in closed):
        raise ValueError('Use canonical road IDs')
    if edits.get('removeTeam') not in [None,'Alpha','Bravo'] or type(edits.get('openJ',False))!=bool:
        raise ValueError('Invalid change')
    count=edits.get('people',s['incident']['people'])
    if type(count)!=int or not 1<=count<=100: raise ValueError('Invalid group size')
    s['closed']=sorted(set(s['closed']+closed))
    if edits.get('openJ'): s['refuges'].append(dict(id='Temporary J',node='J',free=5))
    graph={}
    for a,b,t in s['edges']:
        if a+'-'+b not in s['closed']:
            graph.setdefault(a,[]).append((b,t))
            graph.setdefault(b,[]).append((a,t))
    plans=[]
    rejected=[]
    for team in s['teams']:
        for site in s['refuges']:
            first=shortest(graph,team['node'],s['incident']['node'])
            second=shortest(graph,s['incident']['node'],site['node'])
            pair=dict(team=team['id'],refuge=site['id'])
            if team['id']==edits.get('removeTeam'): reason='team unavailable'
            elif count>team['seats']: reason='insufficient seats'
            elif count>site['free']: reason='insufficient places'
            elif not first or not second: reason='no eligible path'
            else:
                plans.append(dict(**pair,minutes=first[0]+second[0],path=first[1]+second[1][1:]))
                continue
            rejected.append(dict(**pair,reason=reason))
    plans.sort(key=lambda p:(p['minutes'],p['team'],p['refuge']))
    return dict(mode='SIMULATION',revision=s['revision'],closed=s['closed'],people=count,
                covered=count if plans else 0,plans=plans,rejected=rejected)

def handler(event,context):
    path=event.get('rawPath')
    status=200
    try:
        if path=='/health': result={'ok':True,'mode':'EXERCISE'}
        elif path=='/state': result=seed()
        elif path=='/simulate':
            if len(event.get('body') or '')>2048 or event.get('isBase64Encoded'): raise ValueError('Invalid body')
            result=simulate(seed(),json.loads(event.get('body') or '{}'))
        else: status,result=404,{'error':'Unknown route'}
    except ValueError:
        status,result=400,{'error':'Check input against contract v1'}
    return {'statusCode':status,'headers':{'content-type':'application/json','cache-control':'no-store'},'body':json.dumps(result)}
