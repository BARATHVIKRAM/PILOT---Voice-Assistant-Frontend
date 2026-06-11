/**
 * PPT Copilot view — reveal.js iframe + command bar.
 * FSE-B owns this.
 */
import React from "react";

const COMMANDS = ["first", "prev", "next", "last"];

export function PPTView() {
  function send(action: string, index?: number) {
    const f = document.getElementById("reveal-frame") as HTMLIFrameElement;
    f?.contentWindow?.postMessage({ action, index }, "*");
  }
  return (
    <div style={{ display:"flex", flexDirection:"column", height:"100%" }}>
      <iframe id="reveal-frame" src="/slides/index.html"
        style={{ flex:1, border:"none", background:"#000" }} title="Slides"/>
      <div style={{ display:"flex", gap:"0.5rem", padding:"0.75rem 1rem", background:"#12121A",
                    borderTop:"1px solid rgba(108,99,255,0.15)", alignItems:"center" }}>
        {COMMANDS.map(c => (
          <button key={c} onClick={() => send(c)}
            style={{ padding:"0.4rem 0.8rem", borderRadius:6, border:"1px solid rgba(108,99,255,0.2)",
                     background:"transparent", color:"#8888AA", cursor:"pointer", fontSize:"0.8rem" }}>
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}
