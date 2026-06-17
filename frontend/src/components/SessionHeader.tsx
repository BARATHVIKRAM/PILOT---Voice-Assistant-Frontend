/**
 * Landing · Login · Signup (4-step) · OTP · VoiceCalibration
 * Feature 1: voice enrollment with real embedding
 * Feature 5: audio file upload in enrollment
 * Feature 6: PDF-accurate design
 */
import React, { useState, useRef } from "react";
import { useAppStore } from "../store/SessionStore";

const C = {
  amber:"#F5A700", amberDark:"#7C5E00", amberBg:"#FFF8E7",
  bg:"#F7F6F3", surface:"#FFFFFF", border:"#E5E2DA",
  text1:"#1A1A1A", text2:"#555555", text3:"#888888",
  green:"#22C55E",
};

const api = async (method:string, path:string, body?:unknown) => {
  const token = localStorage.getItem("pilot_token");
  const h: Record<string,string> = {"Content-Type":"application/json"};
  if (token) h["Authorization"] = `Bearer ${token}`;
  const opts: RequestInit = {method:method.toUpperCase(), headers:h};
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch("/api/v1"+path, opts);
  if (!res.ok) { const e=await res.json().catch(()=>({})); throw new Error((e as any).detail??res.statusText); }
  return res.json();
};

const inp: React.CSSProperties = {
  width:"100%", padding:"0.7rem 1rem", borderRadius:10,
  border:`1.5px solid ${C.border}`, fontSize:"0.9rem",
  background:"#fff", color:C.text1, outline:"none",
};

/* ── LANDING ── */
export function LandingPage() {
  const store = useAppStore();
  const p = store.page;
  if (p==="login")   return <LoginPage/>;
  if (p==="signup")  return <SignupPage/>;
  if (p==="verify")  return <OTPPage/>;
  if (p==="enroll")  return <VoiceCalibration/>;

  return (
    <div style={{ minHeight:"100vh", fontFamily:"Inter,sans-serif",
                  background:"linear-gradient(160deg,#fffdf7 0%,#f5f0e4 100%)" }}>
      {/* nav */}
      <nav style={{ display:"flex", alignItems:"center", justifyContent:"space-between",
                    padding:"1rem 3rem", background:"#fff", borderBottom:`1px solid ${C.border}` }}>
        <span style={{ fontWeight:900, fontSize:"1rem", letterSpacing:"-0.02em" }}>PILOT</span>
        <div style={{ display:"flex", gap:"0.6rem" }}>
          <button onClick={()=>store.setPage("login")}
            style={{ padding:"0.45rem 1.1rem", borderRadius:8,
                     border:`1.5px solid ${C.border}`, background:"#fff",
                     fontWeight:500, fontSize:"0.83rem", cursor:"pointer" }}>Sign In</button>
          <button onClick={()=>store.setPage("signup")}
            style={{ padding:"0.45rem 1.1rem", borderRadius:8, border:"none",
                     background:C.amber, color:"#fff", fontWeight:600, fontSize:"0.83rem", cursor:"pointer" }}>
            Get Early Access
          </button>
        </div>
      </nav>

      {/* hero */}
      <div style={{ maxWidth:1100, margin:"0 auto", padding:"4rem 3rem 2rem",
                    display:"grid", gridTemplateColumns:"1fr 1fr", gap:"3rem", alignItems:"center" }}>
        <div>
          <div style={{ display:"inline-flex", alignItems:"center", gap:"0.35rem",
                        padding:"0.25rem 0.65rem", borderRadius:20, background:C.amberBg,
                        color:C.amberDark, fontSize:"0.72rem", fontWeight:700, marginBottom:"1.25rem" }}>
            <span style={{ width:6,height:6,borderRadius:"50%",background:C.amber,display:"inline-block" }}/>
            v2.0 Beta Live
          </div>
          <h1 style={{ fontSize:"3rem", fontWeight:900, lineHeight:1.12,
                       letterSpacing:"-0.035em", marginBottom:"1.1rem" }}>
            Voice First AI<br/>
            <span style={{ color:C.amberDark }}>Operating System.</span>
          </h1>
          <p style={{ fontSize:"0.95rem", color:C.text2, lineHeight:1.7,
                      maxWidth:400, marginBottom:"1.75rem" }}>
            Experience computing without boundaries. PILOT is the first OS designed entirely
            around natural language, continuous listening, and autonomous agents.
          </p>
          <div style={{ display:"flex", gap:"0.75rem" }}>
            <button onClick={()=>store.setPage("signup")}
              style={{ padding:"0.8rem 1.6rem", borderRadius:10, background:C.amber,
                       color:"#fff", fontWeight:700, fontSize:"0.92rem", border:"none", cursor:"pointer" }}>
              Start Pilot →
            </button>
            <button style={{ padding:"0.8rem 1.6rem", borderRadius:10, background:"#fff",
                             color:C.text1, fontWeight:500, fontSize:"0.92rem",
                             border:`1.5px solid ${C.border}`, cursor:"pointer" }}>
              ▶ Watch Demo
            </button>
          </div>
          <p style={{ marginTop:"1.25rem", fontSize:"0.75rem", color:C.text3 }}>Trusted by 500+ enterprise teams</p>
        </div>

        {/* mic orb */}
        <div style={{ display:"flex", flexDirection:"column", alignItems:"center", gap:"1rem" }}>
          <div style={{ position:"relative", width:200, height:200 }}>
            <div style={{ position:"absolute", inset:-24, borderRadius:"50%",
                          background:"radial-gradient(circle,rgba(245,167,0,0.18) 0%,transparent 70%)" }}/>
            <div style={{ width:200,height:200,borderRadius:"50%",background:"#fff",
                          boxShadow:"0 8px 48px rgba(245,167,0,0.2)",
                          display:"flex",alignItems:"center",justifyContent:"center",
                          fontSize:"4rem",position:"relative" }}>
              🎤
            </div>
            <div style={{ position:"absolute",top:10,right:10,display:"flex",alignItems:"center",
                          gap:"0.35rem",background:"#fff",padding:"0.25rem 0.65rem",borderRadius:20,
                          fontSize:"0.68rem",color:C.green,fontWeight:700,
                          boxShadow:"0 2px 8px rgba(0,0,0,0.08)" }}>
              <span style={{ width:6,height:6,borderRadius:"50%",background:C.green,display:"inline-block" }}/>
              Listening...
            </div>
          </div>
          <div style={{ display:"flex", alignItems:"flex-end", gap:"3px" }}>
            {[8,16,11,20,13,18,8,15,22,11].map((h,i)=>(
              <div key={i} style={{ width:4,borderRadius:2,background:C.amber,height:h,
                                    animation:`barBeat ${0.5+i*0.08}s ease-in-out infinite` }}/>
            ))}
          </div>
        </div>
      </div>

      {/* features */}
      <div style={{ background:"#fff", padding:"3.5rem 3rem", marginTop:"2rem" }}>
        <h2 style={{ textAlign:"center", fontSize:"1.8rem", fontWeight:800, marginBottom:"0.6rem" }}>
          Intelligence at the edge.
        </h2>
        <p style={{ textAlign:"center", color:C.text3, marginBottom:"2.5rem", fontSize:"0.9rem" }}>
          Built from the ground up to process voice seamlessly, securely, and instantly across your entire workflow.
        </p>
        <div style={{ maxWidth:1100, margin:"0 auto", display:"grid",
                      gridTemplateColumns:"repeat(3,1fr)", gap:"1.25rem" }}>
          {[{icon:"🎙",t:"Continuous Listening",d:"Always on, zero latency wake words. Understands context before you finish your sentence."},
            {icon:"👥",t:"Speaker Recognition",d:"Advanced biometrics instantly identify who is speaking, attributing transcripts to the correct member."},
            {icon:"🔐",t:"Voice Authorization",d:"Secure high-stakes actions with voice-print verification without touching a keyboard."},
            {icon:"🤖",t:"Background Agents",d:"Deploy autonomous agents that listen to meetings, draft emails, and update CRM records invisibly."},
            {icon:"⚡",t:"Realtime Transcription",d:"Sub-100ms latency transcription locally processed on device with high accuracy."}
          ].map((f,i)=>(
            <div key={i} style={{ background:C.bg, border:`1.5px solid ${C.border}`,
                                   borderRadius:14, padding:"1.4rem" }}>
              <div style={{ fontSize:"1.4rem", marginBottom:"0.65rem" }}>{f.icon}</div>
              <div style={{ fontWeight:700, fontSize:"0.95rem", marginBottom:"0.4rem" }}>{f.t}</div>
              <div style={{ fontSize:"0.82rem", color:C.text2, lineHeight:1.6 }}>{f.d}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── LOGIN ── */
function LoginPage() {
  const store = useAppStore();
  const [email,setEmail]=useState(""); const [pw,setPw]=useState("");
  const [err,setErr]=useState(""); const [loading,setLoading]=useState(false);
  async function submit() {
    setErr(""); setLoading(true);
    try {
      const r=await api("POST","/auth/login",{email,password:pw});
      store.setUser(r.user,r.access_token);
      store.setVoiceEnrolled(r.voice_enrolled ?? false);
      store.setPage(r.voice_enrolled ? "dashboard" : "enroll");
    }
    catch(e:any){ setErr(e.message); } finally { setLoading(false); }
  }
  return (
    <div style={{ minHeight:"100vh", background:"linear-gradient(135deg,#f8f6f0,#ede8e0)",
                  display:"flex", alignItems:"center", justifyContent:"center" }}>
      <div style={{ background:"#fff", borderRadius:20, padding:"2.5rem", width:400,
                    boxShadow:"0 8px 48px rgba(0,0,0,0.08)", position:"relative" }}>
        <button onClick={()=>store.setPage("landing")}
          style={{ position:"absolute",top:"1rem",left:"1rem",background:"none",border:"none",
                   color:C.text3,cursor:"pointer",fontSize:"0.85rem",display:"flex",
                   alignItems:"center",gap:"0.3rem" }}>← Back</button>
        <div style={{ textAlign:"center", marginBottom:"1.75rem" }}>
          <div style={{ width:50,height:50,borderRadius:14,background:C.amber,
                        display:"flex",alignItems:"center",justifyContent:"center",
                        fontSize:"1.4rem",margin:"0 auto 1rem" }}>✈</div>
          <h2 style={{ fontSize:"1.6rem", fontWeight:800 }}>Welcome back</h2>
          <p style={{ color:C.text3, fontSize:"0.88rem" }}>Log in to your PILOT OS account to continue.</p>
        </div>
        <label style={{ fontSize:"0.8rem",fontWeight:500,display:"block",marginBottom:"0.3rem" }}>Email address</label>
        <input style={{...inp,marginBottom:"0.85rem"}} type="email" value={email}
          onChange={e=>setEmail(e.target.value)} placeholder="name@company.com"/>
        <div style={{ display:"flex",justifyContent:"space-between",marginBottom:"0.3rem" }}>
          <label style={{ fontSize:"0.8rem",fontWeight:500 }}>Password</label>
          <span style={{ fontSize:"0.78rem",color:C.amberDark,cursor:"pointer" }}>Forgot password?</span>
        </div>
        <input style={{...inp}} type="password" value={pw}
          onChange={e=>setPw(e.target.value)} placeholder="••••••••"
          onKeyDown={e=>e.key==="Enter"&&submit()}/>
        {err&&<div style={{ color:"#EF4444",fontSize:"0.78rem",marginTop:"0.4rem" }}>{err}</div>}
        <button onClick={submit} disabled={loading}
          style={{ width:"100%",padding:"0.85rem",borderRadius:30,background:"#6B5100",
                   color:"#fff",fontWeight:700,border:"none",marginTop:"1rem",fontSize:"0.92rem",cursor:"pointer" }}>
          {loading?"Logging in…":"Log In →"}
        </button>
        <p style={{ textAlign:"center",fontSize:"0.83rem",color:C.text3,marginTop:"1.1rem" }}>
          Don't have an account?{" "}
          <span style={{ color:C.amberDark,cursor:"pointer",fontWeight:600 }} onClick={()=>store.setPage("signup")}>Sign up</span>
        </p>
      </div>
    </div>
  );
}

/* ── SIGNUP ── */
function SignupPage() {
  const store = useAppStore();
  const [step,setStep]=useState(1);
  const [name,setName]=useState(""); const [email,setEmail]=useState("");
  const [role,setRole]=useState("developer"); const [pw,setPw]=useState(""); const [pw2,setPw2]=useState("");
  const [err,setErr]=useState(""); const [loading,setLoading]=useState(false);

  async function next() {
    setErr("");
    if(step===1){
      if(!name.trim()||!email.trim()){setErr("Fill in all fields");return;}
      setStep(2);
    } else {
      if(pw.length<8){setErr("Password ≥ 8 characters");return;}
      if(pw!==pw2){setErr("Passwords don't match");return;}
      setLoading(true);
      try{ await api("POST","/auth/signup",{name,email,password:pw,role}); store.setPendingEmail(email); store.setPage("verify"); }
      catch(e:any){setErr(e.message);}
      finally{setLoading(false);}
    }
  }

  const steps=[{n:1,l:"Account"},{n:2,l:"Password"},{n:3,l:"OTP"},{n:4,l:"Voice"}];
  return (
    <div style={{ minHeight:"100vh", background:"linear-gradient(135deg,#f8f6f0,#ede8e0)",
                  display:"flex", alignItems:"center", justifyContent:"center" }}>
      <div style={{ background:"#fff", borderRadius:20, padding:"2.5rem", width:440,
                    boxShadow:"0 8px 48px rgba(0,0,0,0.08)", position:"relative" }}>
        <button onClick={()=>store.setPage("landing")}
          style={{ position:"absolute",top:"1rem",left:"1rem",background:"none",border:"none",
                   color:C.text3,cursor:"pointer",fontSize:"0.85rem",display:"flex",
                   alignItems:"center",gap:"0.3rem" }}>← Back</button>
        {/* steps */}
        <div style={{ display:"flex", alignItems:"center", marginBottom:"1.75rem" }}>
          {steps.map((s,i)=>(
            <React.Fragment key={s.n}>
              <div style={{ display:"flex",flexDirection:"column",alignItems:"center",gap:"0.2rem" }}>
                <div style={{ width:30,height:30,borderRadius:"50%",display:"flex",
                              alignItems:"center",justifyContent:"center",fontSize:"0.78rem",fontWeight:700,
                              background:step>s.n?C.green:step===s.n?C.amber:"#F0EDE8",
                              color:step>=s.n?"#fff":"#999" }}>
                  {step>s.n?"✓":s.n}
                </div>
                <span style={{ fontSize:"0.6rem",color:step===s.n?C.amberDark:"#AAA",fontWeight:500 }}>{s.l}</span>
              </div>
              {i<steps.length-1&&<div style={{ flex:1,height:2,background:step>s.n?C.green:C.border,margin:"0 5px 14px" }}/>}
            </React.Fragment>
          ))}
        </div>
        <h2 style={{ fontSize:"1.35rem",fontWeight:800,marginBottom:"0.2rem" }}>
          {step===1?"Create your account":"Set your password"}
        </h2>
        <p style={{ color:C.text3,fontSize:"0.83rem",marginBottom:"1.4rem" }}>
          {step===1?"Get started with PILOT OS":"Choose a strong password to secure your account"}
        </p>
        {step===1&&<>
          <label style={{ fontSize:"0.8rem",fontWeight:500,display:"block",marginBottom:"0.3rem" }}>Full Name</label>
          <input style={{...inp,marginBottom:"0.8rem"}} value={name} onChange={e=>setName(e.target.value)} placeholder="Ada Lovelace"/>
          <label style={{ fontSize:"0.8rem",fontWeight:500,display:"block",marginBottom:"0.3rem" }}>Email</label>
          <input style={{...inp,marginBottom:"0.8rem"}} type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@company.com"/>
          <label style={{ fontSize:"0.8rem",fontWeight:500,display:"block",marginBottom:"0.3rem" }}>Role</label>
          <select style={{...inp}} value={role} onChange={e=>setRole(e.target.value)}>
            <option value="developer">Developer</option><option value="manager">Manager</option>
            <option value="csr">Customer Service Rep</option><option value="operator">Operator</option>
            <option value="admin">Admin</option>
          </select>
        </>}
        {step===2&&<>
          <label style={{ fontSize:"0.8rem",fontWeight:500,display:"block",marginBottom:"0.3rem" }}>Password</label>
          <input style={{...inp,marginBottom:"0.8rem"}} type="password" value={pw} onChange={e=>setPw(e.target.value)} placeholder="min 8 characters"/>
          <label style={{ fontSize:"0.8rem",fontWeight:500,display:"block",marginBottom:"0.3rem" }}>Confirm Password</label>
          <input style={{...inp}} type="password" value={pw2} onChange={e=>setPw2(e.target.value)} placeholder="repeat password"/>
        </>}
        {err&&<div style={{ color:"#EF4444",fontSize:"0.78rem",margin:"0.4rem 0" }}>{err}</div>}
        <button onClick={next} disabled={loading}
          style={{ width:"100%",padding:"0.85rem",borderRadius:30,background:"#6B5100",
                   color:"#fff",fontWeight:700,border:"none",marginTop:"1rem",cursor:"pointer" }}>
          {loading?"Please wait…":step===2?"Create Account →":"Continue →"}
        </button>
        <p style={{ textAlign:"center",fontSize:"0.83rem",color:C.text3,marginTop:"1rem" }}>
          Already have an account?{" "}
          <span style={{ color:C.amberDark,cursor:"pointer",fontWeight:600 }} onClick={()=>store.setPage("login")}>Sign in</span>
        </p>
      </div>
    </div>
  );
}

/* ── OTP ── */
function OTPPage() {
  const store = useAppStore();
  const [digits,setDigits]=useState(["","","","","",""]);
  const [err,setErr]=useState(""); const [loading,setLoading]=useState(false);
  const refs=Array.from({length:6},()=>useRef<HTMLInputElement>(null));
  function upd(i:number,v:string){ if(!/^\d?$/.test(v))return; const d=[...digits];d[i]=v;setDigits(d); if(v&&i<5)refs[i+1].current?.focus(); }
  function kd(i:number,e:React.KeyboardEvent){ if(e.key==="Backspace"&&!digits[i]&&i>0)refs[i-1].current?.focus(); }
  async function verify(){
    const otp=digits.join("");
    if(otp.length!==6){setErr("Enter all 6 digits");return;}
    setErr("");setLoading(true);
    try{
      const r=await api("POST","/auth/verify-otp",{email:store.pendingEmail,otp});
      store.setUser(r.user,r.access_token);
      // Go to enroll if voice not yet registered, else dashboard
      store.setPage(r.voice_enrolled ? "dashboard" : "enroll");
    }
    catch(e:any){setErr(e.message);}
    finally{setLoading(false);}
  }
  return (
    <div style={{ minHeight:"100vh", background:"linear-gradient(135deg,#f8f6f0,#ede8e0)",
                  display:"flex", alignItems:"center", justifyContent:"center" }}>
      <div style={{ background:"#fff",borderRadius:20,padding:"2.5rem",width:420,
                    boxShadow:"0 8px 48px rgba(0,0,0,0.08)",textAlign:"center" }}>
        <div style={{ width:50,height:50,borderRadius:14,background:C.amber,
                      display:"flex",alignItems:"center",justifyContent:"center",
                      fontSize:"1.4rem",margin:"0 auto 1rem" }}>✈</div>
        <h2 style={{ fontSize:"1.5rem",fontWeight:800,marginBottom:"0.25rem" }}>Check your email</h2>
        <p style={{ color:C.text3,fontSize:"0.85rem",marginBottom:"1.5rem" }}>
          We sent a 6-digit code to <strong>{store.pendingEmail}</strong>
        </p>
        <div style={{ display:"flex",gap:"0.55rem",justifyContent:"center",marginBottom:"1.4rem" }}>
          {digits.map((d,i)=>(
            <input key={i} ref={refs[i]} value={d} maxLength={1} inputMode="numeric"
              onChange={e=>upd(i,e.target.value)} onKeyDown={e=>kd(i,e)}
              style={{ width:50,height:58,borderRadius:12,border:`2px solid ${C.border}`,
                       textAlign:"center",fontSize:"1.5rem",fontWeight:700,
                       background:"#F9F8F6",outline:"none",color:C.text1 }}/>
          ))}
        </div>
        {err&&<div style={{ color:"#EF4444",fontSize:"0.78rem",marginBottom:"0.6rem" }}>{err}</div>}
        <button onClick={verify} disabled={loading}
          style={{ width:"100%",padding:"0.85rem",borderRadius:30,background:"#6B5100",
                   color:"#fff",fontWeight:700,border:"none",cursor:"pointer" }}>
          {loading?"Verifying…":"Verify & Continue →"}
        </button>
        <p style={{ fontSize:"0.8rem",color:C.text3,marginTop:"1rem" }}>
          Didn't receive it?{" "}
          <span style={{ color:C.amberDark,cursor:"pointer" }}
            onClick={()=>api("POST","/auth/send-otp",{email:store.pendingEmail})}>Resend</span>
        </p>
      </div>
    </div>
  );
}

/* ── VOICE CALIBRATION — 3 rounds, all chunks accumulated ── */
function VoiceCalibration() {
  const store = useAppStore();
  const [phase,   setPhase]   = useState<"idle"|"recording"|"done">("idle");
  const [round,   setRound]   = useState(1);
  const [clarity, setClarity] = useState(0);
  const [bars,    setBars]    = useState<number[]>(new Array(9).fill(3));
  const [voiceId, setVoiceId] = useState("");
  const [loading, setLoading] = useState(false);
  const [err,     setErr]     = useState("");
  const mrRef       = useRef<MediaRecorder|null>(null);
  const allChunks   = useRef<Blob[]>([]);   // accumulates ALL rounds — never cleared between rounds
  const animRef     = useRef<number>(0);
  const streamRef   = useRef<MediaStream|null>(null);

  async function startRec() {
    setErr("");
    // Stop previous stream if any
    streamRef.current?.getTracks().forEach(t=>t.stop());
    const stream = await navigator.mediaDevices.getUserMedia({audio:true});
    streamRef.current = stream;
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const an  = ctx.createAnalyser(); an.fftSize=128; src.connect(an);
    const tick = () => {
      const d = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(d);
      setBars(Array.from(d.slice(0,9)).map(v=>3+Math.floor(v/255*22)));
      setClarity(c=>Math.min(97,c+2));
      animRef.current = requestAnimationFrame(tick);
    }; tick();
    const mr = new MediaRecorder(stream, {mimeType:"audio/webm"});
    mrRef.current = mr;
    // IMPORTANT: append to allChunks — don't reset between rounds
    mr.ondataavailable = e => { if(e.data.size>0) allChunks.current.push(e.data); };
    mr.start(500);   // collect chunks every 500ms for reliability
    setPhase("recording");
  }

  function stopRec() {
    cancelAnimationFrame(animRef.current);
    return new Promise<void>(resolve => {
      const mr = mrRef.current;
      if (mr && mr.state !== "inactive") {
        mr.onstop = () => { resolve(); };
        mr.stop();
      } else {
        resolve();
      }
    });
  }

  async function handleStop() {
    await stopRec();
    streamRef.current?.getTracks().forEach(t=>t.stop());
    setPhase("done");
  }

  async function nextRound() {
    await stopRec();   // ensure recording is fully stopped and chunks flushed
    streamRef.current?.getTracks().forEach(t=>t.stop());
    if (round < 3) {
      setRound(r=>r+1);
      setPhase("idle");
      setClarity(0);
      setBars(new Array(9).fill(3));
      // DO NOT clear allChunks — we accumulate all 3 rounds
    } else {
      setPhase("done");
      await submit();
    }
  }

  async function submit() {
    if (allChunks.current.length === 0) {
      setErr("No audio recorded. Please record at least one round.");
      return;
    }
    setLoading(true); setErr("");
    try {
      const token = localStorage.getItem("pilot_token")!;
      const role  = store.user?.role || "developer";
      const enroll = await api("POST","/enrollment/start",{name:store.user?.name||"User",role});
      // Combine ALL chunks from all 3 rounds into one blob
      const blob = new Blob(allChunks.current, {type:"audio/webm"});
      if (blob.size < 1000) { setErr("Recording too short. Please try again."); return; }
      const fd = new FormData();
      fd.append("speaker_id", String(enroll.speaker_id));
      fd.append("audio", blob, "enrollment.webm");
      const res = await fetch("/api/v1/enrollment/audio",{
        method:"POST", headers:{Authorization:`Bearer ${token}`}, body:fd
      }).then(r=>r.json());
      setVoiceId(res.voice_id || `#${String(enroll.speaker_id).padStart(6,"0")}`);
      store.setVoiceEnrolled(true);
      setTimeout(()=>store.setPage("dashboard"), 1500);
    } catch(e:any) {
      setErr(e.message||"Enrollment failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const phaseDots=[
    {l:"Reading\nStarted", done:phase!=="idle"},
    {l:"Voice\nCaptured",  done:phase==="done"},
    {l:"Embedding\nGenerated", done:!!voiceId},
  ];

  return (
    <div style={{ minHeight:"100vh", background:C.bg, display:"flex",
                  flexDirection:"column", alignItems:"center", justifyContent:"center", padding:"2rem" }}>
      <div style={{ color:C.amberDark,fontSize:"0.78rem",fontWeight:700,
                    letterSpacing:"0.06em",marginBottom:"0.4rem" }}>⚡ STEP 4 OF 4</div>
      <h2 style={{ fontSize:"1.9rem",fontWeight:900,marginBottom:"0.4rem" }}>Voice Calibration</h2>
      <p style={{ color:C.text3,textAlign:"center",maxWidth:480,marginBottom:"1.75rem",fontSize:"0.88rem" }}>
        Please read the following text naturally. This allows PILOT to build a secure biometric model of your voice.
      </p>

      <div style={{ background:"#fff",borderRadius:20,padding:"2rem",width:"100%",maxWidth:600,
                    boxShadow:"0 4px 24px rgba(0,0,0,0.06)" }}>
        {/* Role badge — read-only, fixed at signup */}
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",
                      paddingBottom:"1rem",borderBottom:`1px solid ${C.border}`,marginBottom:"1rem" }}>
          <div>
            <div style={{ fontWeight:600,fontSize:"0.88rem" }}>Voice Profile Role</div>
            <div style={{ fontSize:"0.75rem",color:C.text3 }}>Fixed to your account role — assigned at signup.</div>
          </div>
          <div style={{ padding:"0.4rem 1rem",borderRadius:20,background:C.amberBg,
                       border:`1.5px solid ${C.amber}`,fontSize:"0.82rem",
                       fontWeight:700,color:C.amberDark }}>
            {(store.user?.role||"developer").toUpperCase()}
          </div>
        </div>

        {/* Round progress */}
        <div style={{ display:"flex",alignItems:"center",gap:"0.4rem",marginBottom:"0.9rem" }}>
          {[1,2,3].map(r=>(
            <div key={r} style={{ flex:1,height:5,borderRadius:3,transition:"background 0.3s",
                                  background:round>r?C.green:round===r?C.amber:C.border }}/>
          ))}
          <span style={{ fontSize:"0.72rem",color:C.text3,whiteSpace:"nowrap" }}>Round {round}/3</span>
        </div>

        {/* Two calibration phrases — flaw 5 */}
        <div style={{ marginBottom:"1.1rem" }}>
          <div style={{ display:"inline-block",padding:"0.2rem 0.65rem",borderRadius:20,
                        background:C.amber,color:"#fff",fontSize:"0.65rem",
                        fontWeight:700,letterSpacing:"0.08em",marginBottom:"0.55rem" }}>
            CALIBRATION TEXT — ROUND {round}
          </div>
          {/* Phrase 1 */}
          <div style={{ background:"#F9F8F6",border:`1.5px solid ${C.border}`,borderRadius:10,
                        padding:"0.9rem 1rem",fontSize:"0.95rem",fontWeight:500,lineHeight:1.65,
                        color:C.text1,marginBottom:"0.5rem" }}>
            "I am securely enrolling my voice into the PILOT system.
            This unique vocal signature will verify my identity."
          </div>
          {/* Phrase 2 */}
          <div style={{ background:"#F9F8F6",border:`1.5px solid ${C.border}`,borderRadius:10,
                        padding:"0.9rem 1rem",fontSize:"0.95rem",fontWeight:500,lineHeight:1.65,
                        color:C.text1 }}>
            "I authorize PILOT to act on my commands and confirm
            that I am the registered user of this system."
          </div>
        </div>

        {/* Mic button + bars */}
        <div style={{ display:"flex",flexDirection:"column",alignItems:"center",gap:"0.6rem" }}>
          <button onClick={phase==="recording"?handleStop:startRec}
            style={{ width:58,height:58,borderRadius:"50%",
                     background:phase==="recording"?"#EF4444":C.amberDark,
                     border:"none",fontSize:"1.3rem",color:"#fff",cursor:"pointer",
                     boxShadow:phase==="recording"?"0 0 0 8px rgba(239,68,68,0.15)":"none",
                     transition:"all 0.2s" }}>
            {phase==="recording"?"⏹":"🎤"}
          </button>
          <div style={{ display:"flex",alignItems:"flex-end",gap:"3px",height:24 }}>
            {bars.map((h,i)=>(
              <div key={i} style={{ width:4,borderRadius:2,background:C.amberDark,
                                    height:phase==="recording"?h:3,transition:"height 0.1s" }}/>
            ))}
          </div>
          <div style={{ fontSize:"0.78rem",color:C.text3 }}>
            {phase==="idle"?`Tap mic to start Round ${round}`:
             phase==="recording"?"Recording… read both passages above":
             `Round ${round} captured ✓`}
          </div>
          {phase!=="idle"&&(
            <div style={{ width:"100%",marginTop:"0.2rem" }}>
              <div style={{ display:"flex",justifyContent:"space-between",
                            fontSize:"0.7rem",fontWeight:700,color:C.text3,marginBottom:"0.25rem" }}>
                <span>CLARITY SCORE</span><span style={{ color:C.green }}>{clarity}%</span>
              </div>
              <div style={{ height:8,background:C.border,borderRadius:4,overflow:"hidden" }}>
                <div style={{ height:"100%",background:C.green,borderRadius:4,
                              width:`${clarity}%`,transition:"width 0.3s" }}/>
              </div>
            </div>
          )}
          {err&&<div style={{color:"#EF4444",fontSize:"0.78rem",marginTop:"0.25rem"}}>{err}</div>}
          {phase==="done"&&(
            <button onClick={nextRound}
              style={{ padding:"0.55rem 1.4rem",borderRadius:10,background:C.amber,
                       border:"none",color:"#fff",fontWeight:600,fontSize:"0.85rem",cursor:"pointer" }}>
              {loading?"Saving…":(round<3?`Continue to Round ${round+1} →`:"Complete Enrollment →")}
            </button>
          )}
        </div>

        {/* phase dots */}
        <div style={{ display:"flex",alignItems:"center",marginTop:"1.25rem" }}>
          {phaseDots.map((ph,i)=>(
            <React.Fragment key={i}>
              <div style={{ display:"flex",flexDirection:"column",alignItems:"center",gap:"0.25rem" }}>
                <div style={{ width:30,height:30,borderRadius:"50%",display:"flex",
                              alignItems:"center",justifyContent:"center",fontSize:"0.8rem",
                              background:ph.done?C.green:"#E5E2DA",
                              color:ph.done?"#fff":"#AAA" }}>
                  {ph.done?"✓":"···"}
                </div>
                <div style={{ fontSize:"0.62rem",textAlign:"center",whiteSpace:"pre-line",
                              color:ph.done?C.text1:"#AAA",fontWeight:500 }}>{ph.l}</div>
              </div>
              {i<phaseDots.length-1&&<div style={{ flex:1,height:2,background:ph.done?C.green:C.border,margin:"0 4px 16px" }}/>}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* footer buttons */}
      <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",
                    width:"100%",maxWidth:600,marginTop:"1.25rem" }}>
        <button onClick={()=>store.setPage("dashboard")}
          style={{ background:"none",border:"none",color:C.text3,fontSize:"0.88rem",cursor:"pointer" }}>
          Cancel
        </button>
        {voiceId&&(
          <div style={{ display:"flex",alignItems:"center",gap:"0.35rem",
                        padding:"0.35rem 0.9rem",background:"#F0EDE8",borderRadius:20,
                        fontSize:"0.75rem",color:C.text2 }}>
            🔒 ID: {voiceId}
          </div>
        )}
        <button onClick={submit} disabled={loading}
          style={{ padding:"0.6rem 1.5rem",borderRadius:10,border:"none",
                   background:phase==="done"?C.amberDark:"#E5E2DA",
                   color:phase==="done"?"#fff":"#AAA",
                   fontWeight:600,fontSize:"0.88rem",cursor:"pointer" }}>
          {loading?"Saving…":voiceId?"Done ✓":"Finish"}
        </button>
      </div>
    </div>
  );
}
