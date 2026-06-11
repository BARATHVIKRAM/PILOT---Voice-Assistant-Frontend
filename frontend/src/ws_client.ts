/**
 * WebSocket client — /ws/events + /ws/audio.
 * FSE-B owns this.
 */
import type { WSEvent, WSEventType } from "../../contracts/ws_events";

type Handlers = Partial<Record<WSEventType, (payload: unknown) => void>>;

export class PilotWSClient {
  private eventsWs: WebSocket | null = null;
  private audioWs:  WebSocket | null = null;
  private _closed = false;

  constructor(
    private sessionId: string,
    private token: string,
    private handlers: Handlers & { onOpen?: () => void }
  ) {}

  connectEvents() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    this.eventsWs = new WebSocket(
      `${proto}://${location.host}/ws/events/${this.sessionId}?token=${this.token}`
    );
    this.eventsWs.onopen  = () => this.handlers.onOpen?.();
    this.eventsWs.onmessage = (e) => {
      try {
        const msg: WSEvent = JSON.parse(e.data);
        if (msg.type !== "ping") {
          (this.handlers as Record<string, (p: unknown) => void>)[msg.type]?.(msg.payload);
        }
      } catch { /* ignore parse errors */ }
    };
    this.eventsWs.onclose = () => {
      if (!this._closed) setTimeout(() => this.connectEvents(), 2000);
    };
  }

  connectAudio() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    this.audioWs = new WebSocket(`${proto}://${location.host}/ws/audio/${this.sessionId}`);
    this.audioWs.onclose = () => {
      if (!this._closed) setTimeout(() => this.connectAudio(), 2000);
    };
  }

  sendAudio(pcm: ArrayBuffer) {
    if (this.audioWs?.readyState === WebSocket.OPEN) {
      this.audioWs.send(pcm);
    }
  }

  close() {
    this._closed = true;
    this.eventsWs?.close();
    this.audioWs?.close();
  }
}
