// The Legal app on claude.ai reads and writes its records through window.claude.use("db") (collections desks, cards,
// runs, devlist). In the company app the same page gets this stand-in, backed by /api/legal/docs, so the page runs
// unchanged. Snapshots are refreshed every 20 s and straight after each save. The AI and calendar parts of claude.ai
// (use("sample"), use("mcp")) are not here yet: the page already shows its own "not connected" lines for them.
export const DESK_SHIM = `<script>
(()=>{const api="/api/legal/docs",subs=[];
const load=async c=>{const r=await fetch(api+"?c="+encodeURIComponent(c),{cache:"no-store",credentials:"same-origin"});
  if(!r.ok)throw new Error(r.status===401||r.status===403?"You may not open Legal.":"Could not load ("+r.status+")");return (await r.json()).docs};
const snap=docs=>({docs:docs.map(d=>({id:d.id,data:()=>d.data})),metadata:{fromCache:false}});
const poll=async s=>{try{const d=await load(s.c);if(subs.includes(s))s.cb(snap(d))}catch(e){s.err&&s.err(e)}};
setInterval(()=>{if(!document.hidden)subs.forEach(poll)},20000);
const write=async(path,op,data)=>{const r=await fetch(api,{method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},body:JSON.stringify({path,op,data})});
  if(!r.ok){let m="Not saved ("+r.status+")";try{m=(await r.json()).error||m}catch{}throw new Error(m)}
  const c=path.split("/")[0];subs.filter(s=>s.c===c).forEach(poll)};
const db={collection:c=>({onSnapshot(cb,err){const s={c,cb,err};subs.push(s);poll(s);return()=>{const i=subs.indexOf(s);if(i>=0)subs.splice(i,1)}}}),
  doc:p=>({set:d=>write(p,"set",d),update:d=>write(p,"update",d),delete:()=>write(p,"delete",null),
    async get(){const[c,id]=p.split("/");const d=(await load(c)).find(x=>x.id===id);return{exists:!!d,id,data:()=>d?.data}}})};
window.claude={use:async n=>{if(n==="db")return db;throw new Error("Not in the company app yet")}};
})();
</script>`;
