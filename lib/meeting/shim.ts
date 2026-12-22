// The board on claude.ai reaches its records through window.claude.use("db") and Google Calendar through
// window.claude.use("mcp") (handover section 5). In the dashboard the same page gets this stand-in with the same method
// names, backed by ./docs and ./calendar under /management/meeting, so the page's own script runs unchanged.
// Records are read again every 20 s and straight after a save; the calendar every 2 minutes, as the board asks.
// A call that fails throws { code } as the connector did: the page then says so and shows nothing as booked.
export const BOARD_SHIM = `<script>
(()=>{const base="/management/meeting",subs=[];
const load=async c=>{const r=await fetch(base+"/docs?c="+encodeURIComponent(c),{cache:"no-store",credentials:"same-origin"});
  if(!r.ok)throw new Error("Could not load ("+r.status+")");return (await r.json()).docs};
const snap=docs=>({docs:docs.map(d=>({id:d.id,data:()=>d.data})),metadata:{fromCache:false}});
const poll=async s=>{try{const d=await load(s.c);if(subs.includes(s))s.cb(snap(d))}catch(e){s.err&&s.err(e)}};
setInterval(()=>{if(!document.hidden)subs.forEach(poll)},20000);
const write=async(path,op,data)=>{const r=await fetch(base+"/docs",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({path,op,data})});
  let j=null;try{j=await r.json()}catch(e){}
  if(!r.ok||!j||!j.ok)throw new Error((j&&j.error)||"Not saved ("+r.status+")");
  const c=path.split("/")[0];subs.filter(s=>s.c===c).forEach(poll)};
const db={collection:c=>({onSnapshot(cb,err){const s={c,cb,err};subs.push(s);poll(s);return()=>{const i=subs.indexOf(s);if(i>=0)subs.splice(i,1)}}}),
  doc:p=>({set:d=>write(p,"set",d),delete:()=>write(p,"delete",null)})};
const cal=async(tool,args)=>{let r;try{r=await fetch(base+"/calendar",{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({tool,args})})}catch(e){throw {code:"server_unavailable"}}
  let j=null;try{j=await r.json()}catch(e){}
  if(!r.ok||!j||!j.payload)throw {code:(j&&j.code)||"server_not_connected",message:(j&&j.error)||""};
  return {payload:j.payload}};
const mcp={callTool:(s,t,a)=>cal(t,a),invalidate:async()=>{},
  watchTool(s,t,a,cb,o){const go=()=>cal(t,a).then(r=>cb({type:"data",result:r}),e=>cb({type:"error",error:e}));go();
    return setInterval(()=>{if(!document.hidden)go()},(o&&o.refetchInterval)||120000)}};
window.claude={use:async n=>n==="db"?db:mcp};
})();
</script>`;
