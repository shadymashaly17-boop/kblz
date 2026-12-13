/* ============ Supabase Realtime — قناة الغرفة + حضور ============ */
/* بيتحمّل بعد سكربت التطبيق. لو الإعدادات مش موجودة، التطبيق يفضل على النقل القديم. */
(function(){
const SB_URL=window.KBLZ_SB_URL||"";
const SB_KEY=window.KBLZ_SB_KEY||"";
if(!SB_URL||!SB_KEY)return;
let SB=null, SBchan=null, SBtopic="", SBready=false, sbPeerTimer=null, _myId="";

function loadSb(){
if(window.supabase)return Promise.resolve();
if(window.__sbJob)return window.__sbJob;
window.__sbJob=new Promise((res,rej)=>{
const s=document.createElement("script");
s.src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js";
s.onload=()=>res(); s.onerror=()=>{ window.__sbJob=null; rej(new Error("sb load")); };
document.head.appendChild(s);
});
return window.__sbJob;
}

function sbPresenceSync(){
if(!SBchan)return;
try{
const st=SBchan.presenceState()||{};
const now=Date.now();
Object.keys(st).forEach(k=>{
(st[k]||[]).forEach(p=>{ if(p&&p.id&&p.id!==_myId){ if(window.__kblzPeers)window.__kblzPeers[p.id]=now; } });
});
}catch(e){}
}

window.__sbPublish=function(o){
if(!SBchan||!SBready)return false;
try{ SBchan.send({type:"broadcast",event:"msg",payload:o}); return true; }catch(e){ return false; }
};
window.__sbEnsure=async function(topic){
const name="kblz-"+topic;
if(SBchan&&SBtopic===topic&&SBready)return true;
try{ await loadSb(); }catch(e){ return false; }
if(!SB){ SB=window.supabase.createClient(SB_URL,SB_KEY,{realtime:{params:{eventsPerSecond:20}},auth:{persistSession:false}}); }
if(SBchan){ try{ SB.removeChannel(SBchan); }catch(e){} SBchan=null; SBready=false; }
SBtopic=topic;
_myId=(window.__kblzMyId||('anon'+Math.random().toString(16).slice(2,8)));
const _mid=_myId;
SBchan=SB.channel(name,{config:{broadcast:{self:false},presence:{key:_mid}}});
SBchan.on("broadcast",{event:"msg"},(p)=>{ try{ if(p&&p.payload&&window.__kblzOnMsg) window.__kblzOnMsg(JSON.stringify(p.payload)); }catch(e){} });
SBchan.on("presence",{event:"sync"},sbPresenceSync);
const ok=await new Promise(res=>{
let done=false;
SBchan.subscribe((st)=>{
if(done)return;
if(st==="SUBSCRIBED"){ done=true; SBready=true; res(true); }
else if(st==="CHANNEL_ERROR"||st==="TIMED_OUT"||st==="CLOSED"){ done=true; res(false); }
});
setTimeout(()=>{ if(!done){ done=true; res(SBready); } },9000);
});
if(ok){
try{ SBchan.track({id:_mid,name:(window.__kblz&&window.__kblz.me)||"",at:Date.now()}); }catch(e){}
if(sbPeerTimer)clearInterval(sbPeerTimer);
sbPeerTimer=setInterval(()=>{ try{ if(SBchan&&SBready)SBchan.track({id:_mid,name:"",at:Date.now()}); }catch(e){} },12000);
}
return ok;
};
window.__sbReady=function(){ return SBready; };
})();
