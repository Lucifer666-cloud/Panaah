import {useState} from 'react'
import {createRoot} from 'react-dom/client'
const api = (import.meta.env.VITE_API_BASE || '').replace(/\/$/,'')
const examples = ['Baseline','Close K-I','Close both','Open refuge J after K-I closes','Remove Alpha','Eleven people']
type Result={covered:number,people:number,plans:{minutes:number,team:string,refuge:string,path:string[]}[]}
function Check(){
 const [result,setResult]=useState<Result|null>(null)
 const [status,setStatus]=useState('Choose a test')
 const [busy,setBusy]=useState(false)
 async function run(i:number){
   setBusy(true);setResult(null);setStatus('Loading')
   try{
     const cases=await (await fetch('/cases.json')).json()
     const c=cases[i]
     const response=api?await fetch(api+'/simulate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(c.input)}):null
     if(response&&!response.ok)throw Error('HTTP '+response.status)
     const r:Result=response?await response.json():c.output
     setResult(r);setStatus(examples[i]+(r.plans[0]?.minutes===c.output.plans[0]?.minutes && r.covered===c.output.covered?' • matches expected time and coverage':' • check mismatch'))
   }catch(e){setStatus('Failed: '+String(e))}finally{setBusy(false)}
 }
 const top=result?.plans[0]
 return <main style={{maxWidth:760,margin:'8vh auto',fontFamily:'system-ui',color:'#103847',padding:20}}>
 <strong>PANAAH / EXERCISE ONLY</strong><h1>Scenario integration check</h1>
 <p>{api?'API '+api:'Local examples • no cloud requests'}</p>
 {examples.map((name,i)=><button key={name} disabled={busy} style={{margin:4,padding:10}} onClick={()=>run(i)}>{name}</button>)}
 <h2 aria-live="polite">{status}</h2>
 {result&&<><p>Planning coverage {result.covered}/{result.people}</p><p>{top?top.team+' to '+top.refuge+' • '+top.minutes+' simulated min • '+top.path.join(' → '):'No eligible route • field review required'}</p></>}
 <small>Fictional exercise. No dispatch or navigation. For an emergency in India call 112.</small></main>
}
createRoot(document.getElementById('root')!).render(<Check/>)
