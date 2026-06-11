/**
 * Dashboard shell — Main · PPT · Customer Care
 * Feature 4: live transcript overlay at bottom while listening
 * Feature 6: PDF-accurate design
 */
import React, { useEffect, useRef, useState } from "react";
import { useAppStore } from "../store/SessionStore";
import { PilotWSClient } from "../ws_client";
import { AudioCapture } from "../audio_capture";

/* ── colour tokens matching PDF ── */
const C = {
  amber: "#F5A700", amberDark: "#7C5E00", amberBg: "#FFF8E7",
  bg: "#F7F6F3", surface: "#FFFFFF", border: "#E5E2DA",
  text1: "#1A1A1A", text2: "#555", text3: "#888",
  green: "#22C55E", blue: "#3B82F6", red: "#EF4444",
};

/* ── Sidebar ── */
function Sidebar({ active }: { active: string }) {
  const store = useAppStore();
  return (
    <div style={{ width:228, background:C.bg, borderRight:`1.5px solid ${C.border}`,
                  display:"flex", flexDirection:"column", height:"100vh", flexShrink:0 }}>
      <div style={{ padding:"1rem", borderBottom:`1.5px solid ${C.border}`,
                    display:"flex", alignItems:"center", gap:"0.6rem" }}>
        <div style={{ width:36, height:36, borderRadius:10, background:C.amber,
                      display:"flex", alignItems:"center", justifyContent:"center", fontSize:"1.1rem" }}>📡</div>
        <div>
          <div style={{ fontWeight:800, fontSize:"0.92rem" }}>PILOT</div>
          <div style={{ fontSize:"0.62rem", color:C.text3 }}>Voice AI OS</div>
        </div>
      </div>
      <div style={{ padding:"0.6rem" }}>
        <button style={{ width:"100%", padding:"0.55rem 0.75rem", borderRadius:8,
                         background:"#F0EDE8", border:`1.5px dashed #C8C0B0`,
                         color:C.amberDark, fontWeight:600, fontSize:"0.8rem", cursor:"pointer" }}>
          + New Workspace
        </button>
      </div>
      <nav style={{ flex:1, padding:"0 0.5rem" }}>
        {[{id:"dashboard",icon:"⊞",label:"Main Dashboard"},
          {id:"ppt",icon:"🖥",label:"PPT Copilot"},
          {id:"care",icon:"🎧",label:"Customer Care"}].map(n=>(
          <button key={n.id} onClick={()=>store.setPage(n.id as any)}
            style={{ width:"100%", display:"flex", alignItems:"center", gap:"0.6rem",
                     padding:"0.6rem 0.75rem", borderRadius:8, border:"none",
                     background:active===n.id?C.amber:"transparent",
                     color:active===n.id?"#fff":C.text2,
                     fontWeight:active===n.id?600:400, fontSize:"0.85rem",
                     marginBottom:"0.1rem", cursor:"pointer", textAlign:"left" }}>
            <span>{n.icon}</span>{n.label}
          </button>
        ))}
      </nav>
      <div style={{ borderTop:`1.5px solid ${C.border}`, padding:"0.6rem" }}>
        {[{icon:"⚙",l:"Settings"},{icon:"?",l:"Support"}].map(i=>(
          <button key={i.l} style={{ width:"100%", display:"flex", alignItems:"center",
                                      gap:"0.6rem", padding:"0.55rem 0.75rem", borderRadius:8,
                                      border:"none", background:"transparent", color:C.text3,
                                      fontSize:"0.85rem", cursor:"pointer" }}>
            {i.icon} {i.l}
          </button>
        ))}
        <div style={{ display:"flex", alignItems:"center", gap:"0.5rem", padding:"0.55rem 0.75rem" }}>
          <div style={{ width:28, height:28, borderRadius:"50%", background:C.amberDark,
                        display:"flex", alignItems:"center", justifyContent:"center",
                        color:"#fff", fontSize:"0.72rem", fontWeight:700, flexShrink:0 }}>
            {(useAppStore.getState().user?.name||"U").charAt(0).toUpperCase()}
          </div>
          <span style={{ fontSize:"0.82rem", fontWeight:500, overflow:"hidden",
                         textOverflow:"ellipsis", whiteSpace:"nowrap" }}>
            {useAppStore.getState().user?.name||"User"}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ── Waveform bars ── */
function WaveBars({ active, level, count=8, color=C.amber }:
  { active:boolean; level:number; count?:number; color?:string }) {
  return (
    <div style={{ display:"flex", alignItems:"flex-end", gap:"2px" }}>
      {Array.from({length:count},(_,i)=>{
        const seed = (i/count)*Math.PI*2;
        const h = active ? Math.max(3, Math.floor(level*(14+Math.sin(seed+Date.now()/300)*8))) : 3;
        return <div key={i} style={{ width:3, borderRadius:2, background:color,
                                      height:h, transition:"height 0.12s" }}/>;
      })}
    </div>
  );
}

/* ── Live transcript bar (Feature 4) ── */
function LiveTranscriptBar({ transcripts, agentStatus, isListening, level, onToggle }:
  { transcripts: any[]; agentStatus: string; isListening: boolean;
    level: number; onToggle: ()=>void }) {
  const last = transcripts[transcripts.length-1];
  return (
    <div style={{ position:"absolute", bottom:0, left:0, right:0,
                  background:"rgba(255,255,255,0.97)",
                  borderTop:`1.5px solid ${C.border}`,
                  backdropFilter:"blur(8px)",
                  padding:"0.75rem 1.25rem",
                  display:"flex", alignItems:"center", gap:"1rem",
                  boxShadow:"0 -4px 20px rgba(0,0,0,0.06)" }}>
      {/* mic toggle */}
      <button onClick={onToggle}
        style={{ width:44, height:44, borderRadius:"50%", flexShrink:0,
                 background: isListening ? C.amber : "#F0EDE8", border:"none",
                 fontSize:"1.1rem", cursor:"pointer",
                 boxShadow: isListening ? `0 0 0 6px rgba(245,167,0,0.2)` : "none",
                 transition:"all 0.2s" }}>
        🎤
      </button>

      {/* live text */}
      <div style={{ flex:1, minWidth:0 }}>
        {last ? (
          <div style={{ animation:"fadeIn 0.3s ease" }}>
            <span style={{ fontSize:"0.7rem", fontWeight:700,
                           color: last.role==="PILOT" ? C.amber : C.amberDark,
                           marginRight:"0.4rem" }}>
              {last.speaker || "You"}:
            </span>
            <span style={{ fontSize:"0.88rem", color:C.text1 }}>{last.text}</span>
          </div>
        ) : (
          <span style={{ fontSize:"0.88rem", color:C.text3 }}>{agentStatus}</span>
        )}
      </div>

      {/* waveform */}
      {isListening && <WaveBars active={isListening} level={level}/>}

      {/* PILOT speaking indicator */}
      {agentStatus.includes("speaking") || agentStatus.includes("Responding") ? (
        <div style={{ display:"flex", alignItems:"center", gap:"0.4rem",
                      padding:"0.3rem 0.75rem", borderRadius:20,
                      background:C.amberBg, fontSize:"0.75rem",
                      color:C.amberDark, fontWeight:600, flexShrink:0 }}>
          <WaveBars active={true} level={0.6} count={5} color={C.amberDark}/>
          PILOT speaking
        </div>
      ) : isListening ? (
        <div style={{ display:"flex", alignItems:"center", gap:"0.35rem", flexShrink:0,
                      fontSize:"0.72rem", color:C.green, fontWeight:600 }}>
          <span style={{ width:7,height:7,borderRadius:"50%",background:C.green,
                         display:"inline-block",animation:"pulse 1.2s infinite" }}/>
          Listening
        </div>
      ) : null}
    </div>
  );
}

/* ── Session hook — shared by all dashboard views ── */
function useSession() {
  const store = useAppStore();
  const [sessionId, setSessionId]     = useState<string|null>(null);
  const [isListening, setIsListening] = useState(false);
  const [agentStatus, setAgentStatus] = useState("Speak or type a command...");
  const [level, setLevel]             = useState(0);
  const wsRef    = useRef<PilotWSClient|null>(null);
  const capRef   = useRef<AudioCapture|null>(null);
  const audioQ   = useRef<{buf: ArrayBuffer; mime: string}[]>([]);
  const playing  = useRef(false);
  const audioCtx = useRef<AudioContext|null>(null);

  // Unlock AudioContext on first user interaction (browser autoplay policy)
  React.useEffect(() => {
    const unlock = () => {
      if (!audioCtx.current) {
        audioCtx.current = new AudioContext();
        if (audioCtx.current.state === "suspended") audioCtx.current.resume();
      }
    };
    window.addEventListener("click", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => { window.removeEventListener("click", unlock); window.removeEventListener("keydown", unlock); };
  }, []);

  async function playQueue() {
    if (playing.current || audioQ.current.length === 0) return;
    playing.current = true;
    setAgentStatus("PILOT speaking...");
    while (audioQ.current.length > 0) {
      const { buf, mime } = audioQ.current.shift()!;
      try {
        // Use AudioContext for reliable playback (avoids autoplay blocks)
        if (!audioCtx.current) audioCtx.current = new AudioContext();
        if (audioCtx.current.state === "suspended") await audioCtx.current.resume();
        const decoded = await audioCtx.current.decodeAudioData(buf.slice(0));
        await new Promise<void>(res => {
          const src = audioCtx.current!.createBufferSource();
          src.buffer = decoded;
          src.connect(audioCtx.current!.destination);
          src.onended = () => res();
          src.start(0);
        });
      } catch (err) {
        // Fallback: HTML Audio element
        await new Promise<void>(res => {
          const blob = new Blob([buf], { type: mime });
          const url  = URL.createObjectURL(blob);
          const a    = new Audio(url);
          a.onended = () => { URL.revokeObjectURL(url); res(); };
          a.onerror = () => { URL.revokeObjectURL(url); res(); };
          a.play().catch(() => res());
        });
      }
    }
    playing.current = false;
    setAgentStatus("Listening...");
  }

  function enqueueB64Audio(b64: string, mime = "audio/mp3") {
    try {
      const binary = atob(b64);
      const bytes  = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      audioQ.current.push({ buf: bytes.buffer, mime });
      playQueue();
    } catch (e) { console.error("audio decode error", e); }
  }

  async function start(usecase = "customercare") {
    if (isListening) return;
    try {
      const token = store.token!;
      const res = await fetch("/api/v1/sessions", {
        method:"POST",
        headers:{"Content-Type":"application/json","Authorization":`Bearer ${token}`},
        body: JSON.stringify({usecase})
      }).then(r=>r.json());
      const sid: string = res.session_id;
      setSessionId(sid);

      const client = new PilotWSClient(sid, token, {
        onOpen: () => setAgentStatus("Listening..."),
        transcript: (p:any) => {
          store.addTranscript(p);
          if (p.speaker && p.speaker !== "spk-unknown")
            setAgentStatus(`${p.speaker}: ${p.text.substring(0,60)}...`);
        },
        tts_audio: (p:any) => {
          if (p.b64) enqueueB64Audio(p.b64, p.mime || "audio/mp3");
        },
        tool_start: (p:any) => {
          store.upsertToolCard({...p, status:"running"});
          setAgentStatus(`Running ${p.tool}...`);
          store.addTranscript({
            text:`⚙ Starting: ${p.tool}`,
            speaker:"PILOT", role:"PILOT", confidence:1, timestamp:Date.now()/1000
          });
        },
        tool_end: (p:any) => {
          store.upsertToolCard({...p, status:p.result?.status||"ok"});
          const r = p.result;
          let msg = `✓ ${p.tool} complete`;
          if (r?.ticket_ref) msg = `✓ Ticket created: ${r.ticket_ref}`;
          if (r?.booking_ref) msg = `✓ Flight booked: ${r.booking_ref}`;
          if (r?.results?.length) msg = `✓ Found ${r.results.length} results`;
          store.addTranscript({text:msg, speaker:"PILOT", role:"PILOT", confidence:1, timestamp:Date.now()/1000});
        },
        job_queued: (p:any) => store.addJob({...p, status:"pending"}),
        confirm_prompt: (p:any) => store.setConfirm(p),
        route_decision: (p:any) => {
          if (p.action==="delegate") setAgentStatus(`On it — ${p.tool}...`);
          if (p.action==="respond_now") setAgentStatus("PILOT responding...");
        },
        session_state: (p:any) => {
          const labels: Record<string,string> = {
            IDLE:"Idle", LISTENING:"Listening...", PROCESSING:"Processing speech...",
            DELEGATING:"Running task...", SPEAKING:"PILOT speaking...",
            INTERRUPTED:"Interrupted", ENDED:"Session ended"
          };
          setAgentStatus(labels[p.state] || p.state);
        },
        ppt_command: (p:any) => {
          const frame = document.getElementById("reveal-frame") as HTMLIFrameElement;
          frame?.contentWindow?.postMessage(p, "*");
        },
      });
      client.connectEvents();
      client.connectAudio();
      wsRef.current = client;

      const cap = new AudioCapture(
        (buf) => client.sendAudio(buf),
        (lvl) => setLevel(lvl)
      );
      await cap.start();
      capRef.current = cap;
      setIsListening(true);
    } catch(e:any) {
      setAgentStatus("Mic error: " + e.message);
    }
  }

  function stop() {
    capRef.current?.stop(); capRef.current = null;
    wsRef.current?.close();  wsRef.current = null;
    setIsListening(false);
    setAgentStatus("Session ended");
  }

  function toggle(usecase?: string) {
    if (isListening) stop(); else start(usecase);
  }

  return { sessionId, isListening, agentStatus, level, toggle, stop };
}

/* ── MAIN DASHBOARD ── */
function MainDashboard() {
  const store = useAppStore();
  const sess  = useSession();
  const ts    = store.transcripts;
  const tc    = store.toolCards;

  return (
    <div style={{ flex:1, display:"flex", flexDirection:"column", position:"relative", overflow:"hidden" }}>
      <div style={{ flex:1, overflow:"auto", padding:"2rem 2.5rem 6rem" }}>
        {/* header */}
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:"1.5rem" }}>
          <div>
            <h1 style={{ fontSize:"1.9rem", fontWeight:800, letterSpacing:"-0.02em" }}>Enterprise Command</h1>
            <p style={{ color:C.text3, fontSize:"0.85rem" }}>Live voice processing and agent orchestration.</p>
          </div>
          <div style={{ display:"flex", alignItems:"center", gap:"0.5rem",
                        padding:"0.5rem 1rem", background:C.surface, borderRadius:10,
                        border:`1.5px solid ${C.border}`, fontSize:"0.8rem", fontWeight:600 }}>
            <span style={{ width:8,height:8,borderRadius:"50%", display:"inline-block",
                           background:sess.isListening ? C.green : C.border }}/>
            {sess.isListening ? "Live Mode" : "Offline"}
            <WaveBars active={sess.isListening} level={sess.level} count={5}/>
          </div>
        </div>

        {/* 4 cards */}
        <div style={{ display:"grid", gridTemplateColumns:"repeat(4,1fr)", gap:"1rem", marginBottom:"1.75rem" }}>
          {/* Transcript */}
          <div style={{ background:C.surface, borderRadius:14, padding:"1.1rem",
                        border:`1.5px solid ${C.border}`, overflow:"hidden" }}>
            <div style={{ fontWeight:700, fontSize:"0.9rem", marginBottom:"0.75rem" }}>📋 Transcript</div>
            <div style={{ maxHeight:200, overflowY:"auto" }}>
              {ts.length===0
                ? <div style={{ color:C.text3, fontSize:"0.78rem" }}>Waiting for speech…</div>
                : ts.slice(-8).map((t,i)=>(
                  <div key={i} style={{ marginBottom:"0.5rem", animation:"fadeIn 0.3s ease" }}>
                    <div style={{ fontSize:"0.68rem", fontWeight:700,
                                  color: t.speaker==="PILOT" ? C.amber : C.amberDark,
                                  marginBottom:"0.1rem" }}>
                      {t.speaker||"You"}
                    </div>
                    <div style={{ background: t.speaker==="PILOT" ? C.amberBg : "#F9F8F6",
                                  borderRadius:8, padding:"0.4rem 0.6rem",
                                  fontSize:"0.8rem", lineHeight:1.5,
                                  color: t.speaker==="PILOT" ? C.amberDark : C.text1 }}>
                      {t.text}
                    </div>
                  </div>
                ))
              }
            </div>
          </div>

          {/* Tools */}
          <div style={{ background:C.surface, borderRadius:14, padding:"1.1rem", border:`1.5px solid ${C.border}` }}>
            <div style={{ fontWeight:700, fontSize:"0.9rem", marginBottom:"0.75rem" }}>✦ Tools</div>
            {[{name:"Database",icon:"🗄",active:tc.some(c=>c.tool==="kb_search"&&c.status==="running")},
              {name:"Finance",icon:"🏦",active:tc.some(c=>c.tool==="crm_lookup"&&c.status==="running")},
              {name:"Calendar",icon:"📅",active:false}].map(t=>(
              <div key={t.name} style={{ display:"flex", alignItems:"center", gap:"0.5rem",
                                          padding:"0.45rem 0.6rem", borderRadius:8, marginBottom:"0.3rem",
                                          background:t.active ? C.amberBg : "#F9F8F6",
                                          border:`1.5px solid ${t.active ? C.amber : "transparent"}` }}>
                <span>{t.icon}</span>
                <span style={{ flex:1, fontSize:"0.8rem", fontWeight:500 }}>{t.name}</span>
                <span style={{ width:7,height:7,borderRadius:"50%",display:"inline-block",
                               background:t.active ? C.green : C.border }}/>
              </div>
            ))}
            {tc.filter(c=>c.status==="running").map((c,i)=>(
              <div key={i} style={{ display:"flex", alignItems:"center", gap:"0.4rem",
                                     padding:"0.35rem 0.6rem", borderRadius:8,
                                     background:C.amberBg, marginTop:"0.3rem" }}>
                <span style={{ width:7,height:7,borderRadius:"50%",background:C.amber,
                               display:"inline-block",animation:"pulse 1s infinite" }}/>
                <span style={{ fontSize:"0.72rem", color:C.amberDark }}>Querying {c.tool}…</span>
              </div>
            ))}
          </div>

          {/* Queue */}
          <div style={{ background:C.surface, borderRadius:14, padding:"1.1rem", border:`1.5px solid ${C.border}` }}>
            <div style={{ fontWeight:700, fontSize:"0.9rem", marginBottom:"0.75rem" }}>⊡ Queue</div>
            {tc.length===0
              ? <div style={{ color:C.text3, fontSize:"0.78rem" }}>No jobs yet</div>
              : tc.map((c,i)=>(
                <div key={i} style={{ display:"flex", alignItems:"flex-start", gap:"0.45rem", marginBottom:"0.55rem" }}>
                  <div style={{ width:14,height:14,borderRadius:"50%",flexShrink:0,marginTop:2,
                                background:c.status==="ok"?C.green:c.status==="running"?C.amber:C.border,
                                display:"flex",alignItems:"center",justifyContent:"center",
                                fontSize:"0.5rem",color:"#fff" }}>
                    {c.status==="ok"?"✓":c.status==="running"?"●":"○"}
                  </div>
                  <div>
                    <div style={{ fontSize:"0.78rem", fontWeight:600 }}>{c.tool}</div>
                    <div style={{ fontSize:"0.68rem",
                                  color:c.status==="running"?C.amber:"#AAA" }}>
                      {c.status==="running"?"Running…":c.status==="ok"?"Done":"Pending"}
                    </div>
                  </div>
                </div>
              ))
            }
          </div>

          {/* Auth */}
          <div style={{ background:C.surface, borderRadius:14, padding:"1.1rem", border:`1.5px solid ${C.border}` }}>
            <div style={{ fontWeight:700, fontSize:"0.9rem", marginBottom:"0.75rem" }}>📡 Auth</div>
            <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:"0.5rem", textAlign:"center" }}>
              <div style={{ width:44,height:44,borderRadius:"50%",background:"#F9F8F6",
                            border:`1.5px solid ${C.border}`,display:"flex",
                            alignItems:"center",justifyContent:"center",fontSize:"1.3rem" }}>🧑‍💼</div>
              <div style={{ fontWeight:600, fontSize:"0.82rem" }}>Voice Signature Recognized</div>
              <div style={{ padding:"0.25rem 0.7rem", borderRadius:20, background:"#F0FFF4",
                            border:`1.5px solid ${C.green}`, fontSize:"0.7rem",
                            color:C.green, fontWeight:600 }}>✓ Level 2 Access</div>
              <div style={{ fontSize:"0.72rem", color:C.text3 }}>
                {store.user?.name} · {store.user?.role}
              </div>
            </div>
          </div>
        </div>

        {/* AI Workspace */}
        <div>
          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:"0.85rem" }}>
            <h2 style={{ fontSize:"1.2rem", fontWeight:700 }}>AI Workspace</h2>
            <span style={{ color:C.amberDark, fontSize:"0.82rem", fontWeight:600, cursor:"pointer" }}>View All →</span>
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"1rem" }}>
            {[{icon:"RE",color:C.blue,title:"PPT Copilot",
               desc:"Generate executive presentations from voice commands instantly.",
               meta:"Last used 2 hours ago", metaColor:C.text3, page:"ppt"},
              {icon:"🎧",color:C.amber,title:"Customer Care",
               desc:"Monitor live agent calls, surface KB articles, auto-summarize tickets.",
               meta:"3 Active Sessions", metaColor:C.green, page:"care"}].map(w=>(
              <div key={w.title} onClick={()=>store.setPage(w.page as any)}
                style={{ background:C.surface, borderRadius:14, padding:"1.25rem",
                         border:`1.5px solid ${C.border}`, cursor:"pointer" }}
                onMouseEnter={e=>(e.currentTarget.style.boxShadow="0 4px 16px rgba(0,0,0,0.07)")}
                onMouseLeave={e=>(e.currentTarget.style.boxShadow="none")}>
                <div style={{ width:44,height:44,borderRadius:11,background:w.color,
                              display:"flex",alignItems:"center",justifyContent:"center",
                              color:"#fff",fontWeight:800,fontSize:"0.82rem",marginBottom:"0.75rem" }}>
                  {w.icon}
                </div>
                <div style={{ fontWeight:700, fontSize:"0.95rem", marginBottom:"0.35rem" }}>{w.title}</div>
                <div style={{ fontSize:"0.8rem", color:C.text2, lineHeight:1.6, marginBottom:"0.85rem" }}>{w.desc}</div>
                <div style={{ borderTop:`1px solid ${C.border}`, paddingTop:"0.65rem",
                              fontSize:"0.72rem", color:w.metaColor }}>
                  {w.metaColor===C.green&&"● "}{w.meta}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Feature 4 — live transcript bar pinned to bottom */}
      <LiveTranscriptBar
        transcripts={ts} agentStatus={sess.agentStatus}
        isListening={sess.isListening} level={sess.level}
        onToggle={() => sess.toggle("customercare")}
      />
    </div>
  );
}

/* ── PPT VIEW ── */
function PPTView() {
  const store = useAppStore();
  const sess  = useSession();
  const ts    = store.transcripts;
  const [slide, setSlide] = useState(0);

  function send(action: string, index?: number) {
    const f = document.getElementById("reveal-frame") as HTMLIFrameElement;
    f?.contentWindow?.postMessage({action, ...(index!==undefined?{index}:{})}, "*");
    if (index !== undefined) setSlide(index);
  }

  return (
    <div style={{ flex:1, display:"flex", flexDirection:"column", position:"relative", overflow:"hidden" }}>
      {/* top bar */}
      <div style={{ display:"flex", alignItems:"center", gap:"1rem", padding:"0.75rem 1.5rem",
                    background:C.surface, borderBottom:`1.5px solid ${C.border}`, flexShrink:0 }}>
        <h2 style={{ fontWeight:700, fontSize:"0.95rem", flex:1 }}>Q3 Strategy Deck</h2>
        <span style={{ padding:"0.3rem 0.75rem", borderRadius:8, background:"#F0EDE8",
                       border:`1.5px solid ${C.border}`, fontSize:"0.75rem", color:C.text2 }}>
          Read-Only View
        </span>
        <div style={{ display:"flex", alignItems:"center", gap:"0.5rem",
                      padding:"0.35rem 0.9rem", background:"#F9F8F6", borderRadius:20,
                      border:`1.5px solid ${C.border}`, fontSize:"0.78rem", fontWeight:700 }}>
          <WaveBars active={sess.isListening} level={sess.level} count={5}/>
          {sess.isListening ? "LISTENING" : "OFFLINE"}
        </div>
      </div>

      <div style={{ display:"flex", flex:1, overflow:"hidden" }}>
        {/* slide + thumbnails */}
        <div style={{ flex:1, display:"flex", flexDirection:"column" }}>
          <div style={{ flex:1, background:"#2A2A2A", position:"relative" }}>
            <iframe src="/slides/index.html" id="reveal-frame"
              style={{ width:"100%", height:"100%", border:"none" }} title="Slides"/>
          </div>
          <div style={{ display:"flex", gap:"0.5rem", padding:"0.6rem 1rem",
                        background:"#1A1A1A", overflowX:"auto" }}>
            {[0,1,2,3,4,5].map(n=>(
              <div key={n} onClick={()=>send("goto",n)}
                style={{ width:72, height:44, borderRadius:6, background:"#333", flexShrink:0,
                         border:`2px solid ${n===slide?C.amber:"transparent"}`,
                         display:"flex",alignItems:"center",justifyContent:"center",
                         color:"#666",fontSize:"0.68rem",cursor:"pointer" }}>
                {n+1}
              </div>
            ))}
          </div>
        </div>

        {/* agent panel */}
        <div style={{ width:230, background:C.surface, borderLeft:`1.5px solid ${C.border}`,
                      padding:"1rem", overflowY:"auto", display:"flex", flexDirection:"column", gap:"0.5rem" }}>
          <div style={{ fontWeight:700, fontSize:"0.85rem" }}>AGENT ACTIVITY</div>
          <div style={{ fontSize:"0.7rem", color:C.text3, fontWeight:600 }}>● Current Task</div>
          {sess.isListening && (
            <div style={{ background:C.amberBg, border:`1.5px solid ${C.amber}`,
                          borderRadius:10, padding:"0.65rem" }}>
              <div style={{ fontSize:"0.78rem", fontWeight:600, marginBottom:"0.2rem" }}>
                Monitoring voice commands
              </div>
              <div style={{ fontSize:"0.68rem", color:C.text3 }}>{sess.agentStatus}</div>
              <div style={{ height:3, background:C.border, borderRadius:2, marginTop:"0.4rem", overflow:"hidden" }}>
                <div style={{ height:"100%", background:C.amber, borderRadius:2, width:"60%",
                              animation:"pulse 1.5s infinite" }}/>
              </div>
            </div>
          )}
          <div style={{ fontSize:"0.7rem", color:C.text3, fontWeight:600, marginTop:"0.4rem" }}>Recent</div>
          {store.transcripts.slice(-5).map((t,i)=>(
            <div key={i} style={{ display:"flex", gap:"0.4rem" }}>
              <span style={{ color:C.green, flexShrink:0 }}>✓</span>
              <div style={{ fontSize:"0.75rem", lineHeight:1.4, color:C.text1 }}>{t.text}</div>
            </div>
          ))}
        </div>
      </div>

      {/* bottom bar */}
      <div style={{ display:"flex", gap:"0.5rem", padding:"0.6rem 1rem",
                    background:C.surface, borderTop:`1.5px solid ${C.border}`,
                    alignItems:"center", flexShrink:0 }}>
        {["first","prev","next","last"].map(d=>(
          <button key={d} onClick={()=>send(d)}
            style={{ padding:"0.4rem 0.85rem", borderRadius:6, border:`1.5px solid ${C.border}`,
                     background:"transparent", color:C.text2, cursor:"pointer", fontSize:"0.78rem" }}>
            {d}
          </button>
        ))}
        <div style={{ flex:1 }}/>
        <button onClick={()=>sess.toggle("ppt")}
          style={{ width:40,height:40,borderRadius:"50%",
                   background:sess.isListening?C.amber:"#F0EDE8",border:"none",
                   fontSize:"1rem",cursor:"pointer",
                   boxShadow:sess.isListening?`0 0 0 5px rgba(245,167,0,0.2)`:"none" }}>
          🎤
        </button>
        <span style={{ fontSize:"0.72rem", color:C.text3 }}>HOLD SPACE TO SPEAK</span>
      </div>

      {/* Feature 4 transcript bar */}
      <LiveTranscriptBar
        transcripts={ts} agentStatus={sess.agentStatus}
        isListening={sess.isListening} level={sess.level}
        onToggle={() => sess.toggle("ppt")}
      />
    </div>
  );
}

/* ── CUSTOMER CARE VIEW ── */
function CustomerCareView() {
  const store   = useAppStore();
  const sess    = useSession();
  const ts      = store.transcripts;
  const [input, setInput] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(()=>{
    const t = setInterval(()=>setElapsed(e=>e+1), 1000);
    return ()=>clearInterval(t);
  },[]);

  useEffect(()=>{ endRef.current?.scrollIntoView({behavior:"smooth"}); }, [ts.length]);

  const m = String(Math.floor(elapsed/60)).padStart(2,"0");
  const s = String(elapsed%60).padStart(2,"0");

  const flights = [
    {airline:"Delta Airlines",price:"$450",dep:"08:00",arr:"11:30",suggested:false},
    {airline:"United Airlines",price:"$380",dep:"10:15",arr:"13:45",suggested:true},
    {airline:"American",price:"$410",dep:"13:00",arr:"17:30",suggested:false},
  ];

  const tasks = [
    {l:"Verify User Identity",done:true,active:false},
    {l:"Confirm Flight Selection",done:false,active:true},
    {l:"Process Payment ($380)",done:false,active:false},
    {l:"Issue Ticket & Email",done:false,active:false},
  ];

  return (
    <div style={{ flex:1, display:"flex", flexDirection:"column", position:"relative", overflow:"hidden" }}>
      {/* header */}
      <div style={{ padding:"0.85rem 1.5rem", background:C.surface,
                    borderBottom:`1.5px solid ${C.border}`, flexShrink:0 }}>
        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
          <div>
            <h2 style={{ fontWeight:800, fontSize:"1rem" }}>Active Session: Flight Booking</h2>
            <p style={{ fontSize:"0.75rem", color:C.text3 }}>Connecting with user ID: 894-3B-ZULU</p>
          </div>
          <div style={{ display:"flex", gap:"0.75rem", alignItems:"center" }}>
            <button onClick={()=>sess.toggle("customercare")}
              style={{ display:"flex", alignItems:"center", gap:"0.4rem",
                       padding:"0.35rem 0.8rem", borderRadius:20,
                       background: sess.isListening ? C.amberBg : "#F0EDE8",
                       border:`1.5px solid ${sess.isListening ? C.amber : C.border}`,
                       fontSize:"0.75rem", color:C.amberDark, fontWeight:600, cursor:"pointer" }}>
              <span style={{ width:7,height:7,borderRadius:"50%",background:C.amber,
                             display:"inline-block" }}/>
              {sess.isListening ? "Live Call" : "Start Call"}
            </button>
            <span style={{ fontSize:"0.8rem", color:C.text2, fontFamily:"monospace" }}>{m}:{s}</span>
          </div>
        </div>
      </div>

      <div style={{ flex:1, display:"flex", overflow:"hidden" }}>
        {/* flight search */}
        <div style={{ width:190, background:"#F9F8F6", borderRight:`1.5px solid ${C.border}`,
                      padding:"0.85rem", overflowY:"auto", flexShrink:0 }}>
          <div style={{ fontSize:"0.68rem", fontWeight:700, letterSpacing:"0.08em",
                        color:C.text3, marginBottom:"0.6rem" }}>FLIGHT SEARCH</div>
          {["JFK – New York","LAX – Los Angeles","Oct 24, 2023"].map((v,i)=>(
            <div key={i} style={{ display:"flex", alignItems:"center", gap:"0.4rem",
                                   padding:"0.45rem 0.55rem", background:"#fff", borderRadius:8,
                                   border:`1.5px solid ${C.border}`, marginBottom:"0.35rem",
                                   fontSize:"0.75rem", color:C.text2 }}>
              <span>{i<2?"✈":"📅"}</span>{v}
            </div>
          ))}
          <div style={{ marginTop:"0.4rem" }}>
            {flights.map((f,i)=>(
              <div key={i} style={{ padding:"0.55rem", borderRadius:8, marginBottom:"0.35rem",
                                     border:`1.5px solid ${f.suggested?C.amber:C.border}`,
                                     background:f.suggested?C.amberBg:"#fff", position:"relative" }}>
                {f.suggested&&(
                  <div style={{ position:"absolute",top:-7,right:6,
                                 background:C.amber,color:"#fff",fontSize:"0.58rem",
                                 fontWeight:700,padding:"1px 5px",borderRadius:4 }}>
                    Suggested
                  </div>
                )}
                <div style={{ display:"flex", justifyContent:"space-between", marginBottom:"0.15rem" }}>
                  <span style={{ fontSize:"0.72rem", fontWeight:600 }}>{f.airline}</span>
                  <span style={{ fontSize:"0.75rem", fontWeight:700, color:C.amberDark }}>{f.price}</span>
                </div>
                <div style={{ fontSize:"0.68rem", color:C.text3 }}>{f.dep} → {f.arr} · Non-stop</div>
              </div>
            ))}
          </div>
        </div>

        {/* chat */}
        <div style={{ flex:1, display:"flex", flexDirection:"column", overflow:"hidden" }}>
          <div style={{ display:"flex", alignItems:"center", gap:"0.65rem",
                        padding:"0.65rem 1rem", background:"#fff",
                        borderBottom:`1.5px solid ${C.border}`, flexShrink:0 }}>
            <div style={{ width:32,height:32,borderRadius:"50%",background:"#E5E7EB",
                          display:"flex",alignItems:"center",justifyContent:"center",fontSize:"0.9rem" }}>🧑</div>
            <div>
              <div style={{ fontWeight:600, fontSize:"0.85rem" }}>John Doe</div>
              <div style={{ fontSize:"0.68rem", color:C.text3 }}>
                {sess.isListening ? "Speaking..." : "Connected"}
              </div>
            </div>
            {sess.isListening && (
              <div style={{ marginLeft:"auto" }}>
                <WaveBars active={true} level={sess.level} count={5}/>
              </div>
            )}
          </div>

          {/* messages = transcript */}
          <div style={{ flex:1, overflowY:"auto", padding:"0.85rem" }}>
            {ts.length===0 && (
              <div style={{ textAlign:"center", color:C.text3, fontSize:"0.82rem", marginTop:"2rem" }}>
                Start a session and speak to see the live conversation.
              </div>
            )}
            {ts.map((t,i)=>{
              const isAgent = t.speaker==="PILOT" || t.role==="PILOT";
              return (
                <div key={i} style={{ display:"flex", justifyContent:isAgent?"flex-start":"flex-end",
                                       marginBottom:"0.7rem", animation:"fadeIn 0.3s ease" }}>
                  {isAgent&&(
                    <div style={{ width:28,height:28,borderRadius:"50%",background:C.amber,
                                  display:"flex",alignItems:"center",justifyContent:"center",
                                  marginRight:"0.4rem",flexShrink:0,fontSize:"0.75rem" }}>🤖</div>
                  )}
                  <div style={{ maxWidth:"68%", padding:"0.65rem 0.85rem",
                                background:isAgent?"#fff":C.blue,
                                color:isAgent?C.text1:"#fff",
                                borderRadius:isAgent?"12px 12px 12px 3px":"12px 12px 3px 12px",
                                fontSize:"0.85rem", lineHeight:1.55,
                                border:isAgent?`1.5px solid ${C.border}`:"none",
                                boxShadow:isAgent?"0 2px 8px rgba(0,0,0,0.04)":"none" }}>
                    {t.text}
                  </div>
                  {!isAgent&&(
                    <div style={{ width:28,height:28,borderRadius:"50%",background:C.amberDark,
                                  display:"flex",alignItems:"center",justifyContent:"center",
                                  marginLeft:"0.4rem",flexShrink:0,color:"#fff",fontSize:"0.68rem",fontWeight:700 }}>
                      {(t.speaker||"U").charAt(0).toUpperCase()}
                    </div>
                  )}
                </div>
              );
            })}
            <div ref={endRef}/>
          </div>

          {/* input */}
          <div style={{ display:"flex", gap:"0.6rem", padding:"0.65rem 0.85rem",
                        background:"#fff", borderTop:`1.5px solid ${C.border}`, flexShrink:0,
                        alignItems:"flex-end" }}>
            <button style={{ width:28,height:28,borderRadius:7,background:"#F0EDE8",
                             border:`1.5px solid ${C.border}`,fontSize:"0.9rem",flexShrink:0 }}>+</button>
            <input value={input} onChange={e=>setInput(e.target.value)}
              onKeyDown={e=>{
                if(e.key==="Enter"&&input.trim()){
                  store.addTranscript({text:input,speaker:store.user?.name||"You",
                    role:store.user?.role||"user",confidence:1,timestamp:Date.now()/1000});
                  setInput("");
                }
              }}
              style={{ flex:1, padding:"0.55rem 0.8rem", borderRadius:10,
                       border:`1.5px solid ${C.border}`, fontSize:"0.85rem",
                       background:"#F9F8F6", outline:"none" }}
              placeholder="Type a message or command override..."/>
            <button style={{ padding:"0.55rem 1rem", borderRadius:10, background:C.amberDark,
                             border:"none", color:"#fff", fontWeight:600, fontSize:"0.85rem" }}>
              ▶ Send
            </button>
          </div>
        </div>

        {/* task queue */}
        <div style={{ width:190, background:"#fff", borderLeft:`1.5px solid ${C.border}`,
                      padding:"0.85rem", overflowY:"auto", flexShrink:0 }}>
          <div style={{ fontSize:"0.68rem", fontWeight:700, letterSpacing:"0.08em",
                        color:C.text3, marginBottom:"0.6rem" }}>TASK QUEUE</div>
          {tasks.map((t,i)=>(
            <div key={i} style={{ display:"flex", alignItems:"center", gap:"0.45rem",
                                   padding:"0.45rem 0.55rem", borderRadius:8, marginBottom:"0.3rem",
                                   background:t.active?C.amberBg:"transparent",
                                   border:`1.5px solid ${t.active?C.amber:"transparent"}` }}>
              <div style={{ width:16,height:16,borderRadius:"50%",flexShrink:0,
                            background:t.done?C.green:t.active?C.amber:"#F0EDE8",
                            display:"flex",alignItems:"center",justifyContent:"center",
                            fontSize:"0.55rem",color:"#fff" }}>
                {t.done?"✓":t.active?"○":""}
              </div>
              <span style={{ fontSize:"0.74rem", fontWeight:t.active?600:400,
                             textDecoration:t.done?"line-through":"none",
                             color:t.done?"#AAA":C.text1 }}>{t.l}</span>
            </div>
          ))}

          <div style={{ fontSize:"0.68rem", fontWeight:700, letterSpacing:"0.08em",
                        color:C.text3, margin:"1rem 0 0.6rem" }}>STATUS TIMELINE</div>
          {[{l:"Requested",t:"04:08 PM",done:true,active:false},
            {l:"Verified",t:"04:10 PM",done:true,active:false},
            {l:"Pending Selection",t:"Awaiting confirmation",done:false,active:true},
            {l:"Confirmed",t:"--",done:false,active:false}].map((s,i)=>(
            <div key={i} style={{ display:"flex", gap:"0.45rem", marginBottom:"0.65rem" }}>
              <div style={{ display:"flex", flexDirection:"column", alignItems:"center" }}>
                <div style={{ width:11,height:11,borderRadius:"50%",flexShrink:0,
                              background:s.done?C.green:s.active?C.amber:C.border }}/>
                {i<3&&<div style={{ width:2,height:18,background:C.border }}/>}
              </div>
              <div>
                <div style={{ fontSize:"0.75rem", fontWeight:600,
                              color:s.active?C.text1:C.text3 }}>{s.l}</div>
                <div style={{ fontSize:"0.65rem", color:s.active?C.amber:"#AAA" }}>{s.t}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Feature 4 */}
      <LiveTranscriptBar
        transcripts={ts} agentStatus={sess.agentStatus}
        isListening={sess.isListening} level={sess.level}
        onToggle={() => sess.toggle("customercare")}
      />
    </div>
  );
}

/* ── Confirm overlay ── */
function ConfirmOverlay() {
  const store = useAppStore();
  if (!store.confirmPrompt) return null;
  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,0.35)",
                  display:"flex",alignItems:"center",justifyContent:"center",zIndex:200 }}>
      <div style={{ background:"#fff",borderRadius:16,padding:"1.75rem",maxWidth:380,width:"90%",
                    boxShadow:"0 8px 40px rgba(0,0,0,0.12)" }}>
        <div style={{ fontSize:"1rem",fontWeight:700,marginBottom:"0.4rem" }}>⚠ Confirm Action</div>
        <p style={{ color:C.text2, fontSize:"0.88rem", marginBottom:"1.25rem" }}>
          {store.confirmPrompt.message}
        </p>
        <div style={{ display:"flex",gap:"0.75rem",justifyContent:"flex-end" }}>
          <button onClick={()=>store.setConfirm(null)}
            style={{ padding:"0.55rem 1.1rem",borderRadius:8,border:`1.5px solid ${C.border}`,
                     background:"#fff",cursor:"pointer",fontSize:"0.85rem" }}>Cancel</button>
          <button onClick={()=>store.setConfirm(null)}
            style={{ padding:"0.55rem 1.1rem",borderRadius:8,border:"none",
                     background:C.amberDark,color:"#fff",fontWeight:600,
                     fontSize:"0.85rem",cursor:"pointer" }}>Confirm</button>
        </div>
      </div>
    </div>
  );
}

/* ── Dashboard shell ── */
export function Dashboard() {
  const page = useAppStore(s=>s.page) as string;
  return (
    <div style={{ display:"flex", height:"100vh", overflow:"hidden", background:C.bg }}>
      <Sidebar active={page==="ppt"?"ppt":page==="care"?"care":"dashboard"}/>
      {page==="ppt"   ? <PPTView/> :
       page==="care"  ? <CustomerCareView/> :
       <MainDashboard/>}
      <ConfirmOverlay/>
    </div>
  );
}
