import React from "react";
import { useAppStore } from "./store/SessionStore";
import { LandingPage } from "./components/SessionHeader";
import { Dashboard }   from "./components/TranscriptOverlay";
import "./global.css";

export default function App() {
  const page = useAppStore((s) => s.page);

  React.useEffect(() => {
    const token   = localStorage.getItem("pilot_token");
    const user    = localStorage.getItem("pilot_user");
    const enrolled = localStorage.getItem("pilot_voice_enrolled") === "true";
    if (token && user) {
      try {
        const store = useAppStore.getState();
        store.setUser(JSON.parse(user), token);
        store.setPage(enrolled ? "dashboard" : "enroll");
      } catch { /* ignore */ }
    }
  }, []);

  const dashPages = ["dashboard","ppt","care","profile","settings"];
  if (dashPages.includes(page)) return <Dashboard />;
  return <LandingPage />;
}
