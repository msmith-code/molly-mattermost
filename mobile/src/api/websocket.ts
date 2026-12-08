import {buildQueryString, normalizeServerUrl} from './client';
import type {WebSocketConnectionStatus, WebSocketMessage} from './types';

export type WebSocketLike = {
    readonly readyState: number;
    onopen: ((event: unknown) => void) | null;
    onmessage: ((event: {data: string}) => void) | null;
    onerror: ((event: unknown) => void) | null;
    onclose: ((event: unknown) => void) | null;
    send: (data: string) => void;
    close: (code?: number, reason?: string) => void;
};

export type WebSocketFactory = (url: string) => WebSocketLike;

export type MattermostWebSocketConfig = {
    minRetryDelayMs: number;
    maxRetryDelayMs: number;
    jitterMs: number;
    createWebSocket: WebSocketFactory;
    random: () => number;
};

const DEFAULT_CONFIG: MattermostWebSocketConfig = {
    minRetryDelayMs: 1000,
    maxRetryDelayMs: 30000,
    jitterMs: 500,
    createWebSocket: (url: string) => new WebSocket(url) as unknown as WebSocketLike,
    random: () => Math.random(),
};

const WS_OPEN = 1;

export type WebSocketEventListener = (message: WebSocketMessage) => void;
export type WebSocketStatusListener = (status: WebSocketConnectionStatus) => void;
export type WebSocketMissedEventsListener = () => void;

export function buildWebSocketUrl(
    serverUrl: string,
    connectionId = '',
    sequenceNumber = 0,
): string {
    const normalized = normalizeServerUrl(serverUrl);
    const wsBase = normalized.replace(/^http(s?):\/\//i, 'ws$1://');
    const query = buildQueryString({
        connection_id: connectionId || undefined,
        sequence_number: connectionId ? sequenceNumber : undefined,
    });
    return `${wsBase}/api/v4/websocket${query}`;
}

export class MattermostWebSocketClient {
    private readonly config: MattermostWebSocketConfig;
    private socket: WebSocketLike | null = null;
    private serverUrl = '';
    private token = '';
    private connectionId = '';
    private serverSequence = 0;
    private actionSequence = 1;
    private retryAttempt = 0;
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private shouldReconnect = false;
    private status: WebSocketConnectionStatus = 'disconnected';

    private readonly eventListeners = new Set<WebSocketEventListener>();
    private readonly statusListeners = new Set<WebSocketStatusListener>();
    private readonly missedEventsListeners = new Set<WebSocketMissedEventsListener>();

    constructor(config: Partial<MattermostWebSocketConfig> = {}) {
        this.config = {...DEFAULT_CONFIG, ...config};
    }

    getStatus(): WebSocketConnectionStatus {
        return this.status;
    }

    getConnectionId(): string {
        return this.connectionId;
    }

    getServerSequence(): number {
        return this.serverSequence;
    }

    onEvent(listener: WebSocketEventListener): () => void {
        this.eventListeners.add(listener);
        return () => {
            this.eventListeners.delete(listener);
        };
    }

    onStatusChange(listener: WebSocketStatusListener): () => void {
        this.statusListeners.add(listener);
        return () => {
            this.statusListeners.delete(listener);
        };
    }

    onMissedEvents(listener: WebSocketMissedEventsListener): () => void {
        this.missedEventsListeners.add(listener);
        return () => {
            this.missedEventsListeners.delete(listener);
        };
    }

    connect(serverUrl: string, token: string): void {
        const normalizedUrl = normalizeServerUrl(serverUrl);
        if (this.socket && this.serverUrl === normalizedUrl && this.token === token) {
            return;
        }

        this.teardownSocket();
        this.clearReconnectTimer();

        this.serverUrl = normalizedUrl;
        this.token = token;
        this.connectionId = '';
        this.serverSequence = 0;
        this.retryAttempt = 0;
        this.shouldReconnect = true;

        this.openSocket(false);
    }

    disconnect(): void {
        this.shouldReconnect = false;
        this.clearReconnectTimer();
        this.teardownSocket();
        this.connectionId = '';
        this.serverSequence = 0;
        this.retryAttempt = 0;
        this.setStatus('disconnected');
    }

    sendAction(action: string, data: Record<string, unknown> = {}): boolean {
        if (!this.socket || this.socket.readyState !== WS_OPEN) {
            return false;
        }

        const payload = {
            seq: this.actionSequence++,
            action,
            data,
        };
        this.socket.send(JSON.stringify(payload));
        return true;
    }

    private openSocket(isReconnect: boolean): void {
        this.setStatus(isReconnect ? 'reconnecting' : 'connecting');

        const url = buildWebSocketUrl(this.serverUrl, this.connectionId, this.serverSequence);
        const socket = this.config.createWebSocket(url);
        this.socket = socket;

        socket.onopen = () => {
            if (this.socket !== socket) {
                return;
            }
            this.retryAttempt = 0;
            if (this.token) {
                this.sendAction('authentication_challenge', {token: this.token});
            }
            this.setStatus('connected');
        };

        socket.onmessage = (event) => {
            if (this.socket !== socket) {
                return;
            }
            this.handleMessage(event.data);
        };

        socket.onerror = () => {
            // Errors are followed by onclose, which drives reconnection.
        };

        socket.onclose = () => {
            if (this.socket !== socket) {
                return;
            }
            this.socket = null;
            if (this.shouldReconnect) {
                this.scheduleReconnect();
            } else {
                this.setStatus('disconnected');
            }
        };
    }

    private handleMessage(raw: string): void {
        let parsed: Record<string, unknown>;
        try {
            parsed = JSON.parse(raw) as Record<string, unknown>;
        } catch {
            return;
        }

        // Ignore action replies (seq_reply) for event stream dispatch.
        if (typeof parsed.seq_reply === 'number') {
            return;
        }

        if (typeof parsed.event !== 'string') {
            return;
        }

        const message = parsed as unknown as WebSocketMessage;

        if (message.event === 'hello') {
            const incomingConnectionId = typeof message.data?.connection_id === 'string'
                ? message.data.connection_id
                : '';
            if (incomingConnectionId && this.connectionId && incomingConnectionId !== this.connectionId) {
                // Server assigned a new connection ID, so reset sequence tracking.
                this.serverSequence = 0;
            }
            if (incomingConnectionId) {
                this.connectionId = incomingConnectionId;
            }
        }

        if (typeof message.seq === 'number') {
            if (this.serverSequence > 0 && message.seq !== this.serverSequence) {
                this.missedEventsListeners.forEach((listener) => listener());
            }
            this.serverSequence = message.seq + 1;
        }

        this.eventListeners.forEach((listener) => listener(message));
    }

    private scheduleReconnect(): void {
        this.clearReconnectTimer();
        this.setStatus('reconnecting');

        const exponentialDelay = Math.min(
            this.config.minRetryDelayMs * Math.pow(2, this.retryAttempt),
            this.config.maxRetryDelayMs,
        );
        const jitter = Math.floor(this.config.random() * this.config.jitterMs);
        const delayMs = exponentialDelay + jitter;
        this.retryAttempt += 1;

        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (this.shouldReconnect) {
                this.openSocket(true);
            }
        }, delayMs);
    }

    private teardownSocket(): void {
        if (!this.socket) {
            return;
        }
        const active = this.socket;
        this.socket = null;
        active.onopen = null;
        active.onmessage = null;
        active.onerror = null;
        active.onclose = null;
        try {
            active.close(1000, 'client_disconnect');
        } catch {
            // Ignore close errors on already-closed sockets.
        }
    }

    private clearReconnectTimer(): void {
        if (this.reconnectTimer !== null) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    private setStatus(next: WebSocketConnectionStatus): void {
        if (this.status === next) {
            return;
        }
        this.status = next;
        this.statusListeners.forEach((listener) => listener(next));
    }
}
