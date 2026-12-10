/**
 * Lightweight zero-dependency Phoenix Channel WebSocket client (v2 JSON protocol)
 * Connects to ws(s)://<host>/socket/websocket?username=<username>&vsn=2.0.0
 * and joins "match:<joinCode>" for real-time score, press, hammer & side-bet broadcasts.
 */

import {
  mapEventFromServer,
  mapMatchFromServer,
  mapSideBetFromServer,
} from '~/api/bets';
import type { BetEvent, BetMatch, BetSideBet } from './engine/types';

export interface MatchChannelCallbacks {
  onConnected?: () => void;
  onDisconnected?: () => void;
  onMatchUpdated?: (match: BetMatch) => void;
  onEventsRecorded?: (events: BetEvent[]) => void;
  onSideBetCreated?: (sideBet: BetSideBet) => void;
  onSideBetUpdated?: (sideBet: BetSideBet) => void;
}

export class MatchLiveSocket {
  private ws: WebSocket | null = null;
  private heartbeatTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private refCounter = 1;
  private joinRef = '1';
  private closed = false;
  private topic: string;

  constructor(
    private username: string,
    joinCode: string,
    private callbacks: MatchChannelCallbacks,
  ) {
    this.topic = `match:${joinCode.toUpperCase()}`;
  }

  connect() {
    this.closed = false;
    const url = this.buildWsUrl();
    try {
      this.ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws.onopen = () => {
      this.joinRef = String(this.refCounter++);
      this.sendRaw([this.joinRef, this.joinRef, this.topic, 'phx_join', {}]);
      this.startHeartbeat();
    };

    this.ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (!Array.isArray(msg) || msg.length < 5) return;
        const [_joinRef, _ref, topic, event, payload] = msg;
        if (topic !== this.topic) return;

        if (event === 'phx_reply' && payload?.status === 'ok' && payload?.response?.join_code) {
          this.callbacks.onConnected?.();
          this.callbacks.onMatchUpdated?.(mapMatchFromServer(payload.response));
        } else if (event === 'match_updated' && payload) {
          this.callbacks.onMatchUpdated?.(mapMatchFromServer(payload));
        } else if (event === 'events_recorded' && Array.isArray(payload?.events)) {
          this.callbacks.onEventsRecorded?.(payload.events.map(mapEventFromServer));
        } else if (event === 'side_bet_created' && payload) {
          this.callbacks.onSideBetCreated?.(mapSideBetFromServer(payload));
        } else if (event === 'side_bet_updated' && payload) {
          this.callbacks.onSideBetUpdated?.(mapSideBetFromServer(payload));
        }
      } catch {
        // Ignore malformed frames
      }
    };

    this.ws.onclose = () => {
      this.stopHeartbeat();
      this.callbacks.onDisconnected?.();
      if (!this.closed) this.scheduleReconnect();
    };

    this.ws.onerror = () => {
      // onclose will handle reconnect
    };
  }

  disconnect() {
    this.closed = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  private sendRaw(frame: unknown[]) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(frame));
    }
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      this.sendRaw([null, String(this.refCounter++), 'phoenix', 'heartbeat', {}]);
    }, 25000);
  }

  private stopHeartbeat() {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private scheduleReconnect() {
    if (this.closed) return;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.closed && navigator.onLine) {
        this.connect();
      }
    }, 4000);
  }

  private buildWsUrl(): string {
    const apiUrl = import.meta.env.VITE_API_URL as string | undefined;
    const params = `username=${encodeURIComponent(this.username)}&vsn=2.0.0`;
    if (apiUrl && apiUrl.startsWith('http')) {
      const u = new URL(apiUrl);
      const proto = u.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${u.host}/socket/websocket?${params}`;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/socket/websocket?${params}`;
  }
}
