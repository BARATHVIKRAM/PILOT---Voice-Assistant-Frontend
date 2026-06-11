import { create } from "zustand";

export type AppPage = "landing"|"login"|"signup"|"verify"|"enroll"|"dashboard"|"ppt"|"care";

export interface TranscriptEntry {
  text:string; speaker:string|null; role:string|null; confidence:number; timestamp:number;
}
export interface ToolCard {
  job_id:string; tool:string; status:string; speaker?:string; result?:unknown; latency_ms?:number;
}
export interface JobItem {
  job_id:string; tool:string; status:string; requester?:string; mode?:string;
}
export interface Speaker { id:number; name:string; role:string; }

interface AppState {
  page:         AppPage;
  user:         {id:number;name:string;email:string;role:string}|null;
  token:        string|null;
  sessionId:    string|null;
  usecase:      string;
  transcripts:  TranscriptEntry[];
  toolCards:    ToolCard[];
  jobQueue:     JobItem[];
  speakers:     Speaker[];
  rightTab:     string;
  confirmPrompt:{tool:string;speaker:string;message:string}|null;
  pendingEmail: string;

  setPage:         (p:AppPage|string)=>void;
  setUser:         (u:AppState["user"],token:string)=>void;
  setSession:      (id:string)=>void;
  setUsecase:      (uc:string)=>void;
  addTranscript:   (e:TranscriptEntry)=>void;
  upsertToolCard:  (c:Partial<ToolCard>&{job_id:string})=>void;
  addJob:          (j:JobItem)=>void;
  removeJob:       (id:string)=>void;
  setSpeakers:     (s:Speaker[])=>void;
  setRightTab:     (t:string)=>void;
  setConfirm:      (p:AppState["confirmPrompt"])=>void;
  setPendingEmail: (e:string)=>void;
  logout:          ()=>void;
}

export const useAppStore = create<AppState>((set)=>({
  page: "landing",
  user: (()=>{try{return JSON.parse(localStorage.getItem("pilot_user")||"null");}catch{return null;}})(),
  token: localStorage.getItem("pilot_token"),
  sessionId: null,
  usecase: "customercare",
  transcripts: [],
  toolCards: [],
  jobQueue: [],
  speakers: [],
  rightTab: "tools",
  confirmPrompt: null,
  pendingEmail: "",

  setPage:    (p)=>set({page:p as AppPage}),
  setUser:    (u,t)=>{
    localStorage.setItem("pilot_token",t);
    localStorage.setItem("pilot_user",JSON.stringify(u));
    set({user:u,token:t});
  },
  setSession:      (id)=>set({sessionId:id}),
  setUsecase:      (uc)=>set({usecase:uc}),
  addTranscript:   (e)=>set(s=>({transcripts:[...s.transcripts.slice(-199),e]})),
  upsertToolCard:  (c)=>set(s=>{
    const idx=s.toolCards.findIndex(x=>x.job_id===c.job_id);
    if(idx>=0){const a=[...s.toolCards];a[idx]={...a[idx],...c};return{toolCards:a};}
    return{toolCards:[...s.toolCards,c as ToolCard]};
  }),
  addJob:     (j)=>set(s=>({jobQueue:[...s.jobQueue,j]})),
  removeJob:  (id)=>set(s=>({jobQueue:s.jobQueue.filter(j=>j.job_id!==id)})),
  setSpeakers:(sp)=>set({speakers:sp}),
  setRightTab:(t)=>set({rightTab:t}),
  setConfirm: (p)=>set({confirmPrompt:p}),
  setPendingEmail:(e)=>set({pendingEmail:e}),
  logout:()=>{
    localStorage.removeItem("pilot_token");
    localStorage.removeItem("pilot_user");
    set({user:null,token:null,sessionId:null,page:"landing",
         transcripts:[],toolCards:[],jobQueue:[]});
  },
}));
