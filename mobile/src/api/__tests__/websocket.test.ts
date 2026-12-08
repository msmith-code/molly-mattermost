import {buildWebSocketUrl, MattermostWebSocketClient} from '../websocket';
import type {WebSocketLike} from '../websocket';

class MockWebSocket implements WebSocketLike {
    readyState = 0;
    onopen: ((event: unknown) => void) | null = null;
    onmessage: ((event: {data: string}) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    onclose: ((event: unknown) => void) | null = null;
    readonly sent: string[] = [];
    closed = false;

    constructor(public readonly url: string) {}

    send(data: string): void {
        this.sent.push(data);
    }

    close(): void {
        this.closed = true;
        this.readyState = 3;
    }

    simulateOpen(): void {
        this.readyState = 1;
        this.onopen?.({});
    }

    simulateMessage(payload: unknown): void {
        this.onmessage?.({data: JSON.stringify(payload)});
    }

    simulateClose(): void {
        this.readyState = 3;
        this.onclose?.({});
    }
}

describe('buildWebSocketUrl', () => {
    it('converts https and http URLs to wss and ws with optional resume params', () => {
        expect(buildWebSocketUrl('https://chat.example.com')).toBe(
            'wss://chat.example.com/api/v4/websocket',
        );
        expect(buildWebSocketUrl('http://localhost:8065')).toBe(
            'ws://localhost:8065/api/v4/websocket',
        );
        expect(buildWebSocketUrl('https://chat.example.com', 'conn-42', 7)).toBe(
            'wss://chat.example.com/api/v4/websocket?connection_id=conn-42&sequence_number=7',
        );
    });
});

describe('MattermostWebSocketClient', () => {
    beforeEach(() => {
        jest.useFakeTimers();
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('authenticates on open, tracks hello connection_id & sequence, and dispatches events', () => {
        const sockets: MockWebSocket[] = [];
        const wsClient = new MattermostWebSocketClient({
            createWebSocket: (url) => {
                const sock = new MockWebSocket(url);
                sockets.push(sock);
                return sock;
            },
            random: () => 0,
        });

        const statuses: string[] = [];
        const events: string[] = [];
        const missedEvents = jest.fn();

        wsClient.onStatusChange((status) => statuses.push(status));
        wsClient.onEvent((msg) => events.push(msg.event));
        wsClient.onMissedEvents(missedEvents);

        wsClient.connect('https://chat.example.com', 'token-abc');
        expect(sockets).toHaveLength(1);
        expect(sockets[0].url).toBe('wss://chat.example.com/api/v4/websocket');

        sockets[0].simulateOpen();
        expect(statuses).toEqual(['connecting', 'connected']);
        expect(JSON.parse(sockets[0].sent[0])).toEqual({
            seq: 1,
            action: 'authentication_challenge',
            data: {token: 'token-abc'},
        });

        sockets[0].simulateMessage({
            event: 'hello',
            data: {connection_id: 'conn-1'},
            broadcast: {},
            seq: 0,
        });
        expect(wsClient.getConnectionId()).toBe('conn-1');
        expect(wsClient.getServerSequence()).toBe(1);

        sockets[0].simulateMessage({
            event: 'posted',
            data: {post: '{}'},
            broadcast: {channel_id: 'chan-1'},
            seq: 1,
        });
        expect(events).toEqual(['hello', 'posted']);
        expect(missedEvents).not.toHaveBeenCalled();

        // Sequence gap triggers missed events callback
        sockets[0].simulateMessage({
            event: 'reaction_added',
            data: {},
            broadcast: {},
            seq: 5,
        });
        expect(missedEvents).toHaveBeenCalledTimes(1);
        expect(wsClient.getServerSequence()).toBe(6);
    });

    it('reconnects with backoff carrying connection_id and sequence_number, and stops on disconnect', () => {
        const sockets: MockWebSocket[] = [];
        const wsClient = new MattermostWebSocketClient({
            minRetryDelayMs: 1000,
            maxRetryDelayMs: 8000,
            jitterMs: 0,
            random: () => 0,
            createWebSocket: (url) => {
                const sock = new MockWebSocket(url);
                sockets.push(sock);
                return sock;
            },
        });

        wsClient.connect('https://chat.example.com', 'token-abc');
        sockets[0].simulateOpen();
        sockets[0].simulateMessage({
            event: 'hello',
            data: {connection_id: 'conn-99'},
            broadcast: {},
            seq: 0,
        });

        sockets[0].simulateClose();
        expect(wsClient.getStatus()).toBe('reconnecting');

        jest.advanceTimersByTime(1000);
        expect(sockets).toHaveLength(2);
        expect(sockets[1].url).toBe(
            'wss://chat.example.com/api/v4/websocket?connection_id=conn-99&sequence_number=1',
        );

        wsClient.disconnect();
        expect(wsClient.getStatus()).toBe('disconnected');
        expect(sockets[1].closed).toBe(true);

        jest.advanceTimersByTime(10000);
        expect(sockets).toHaveLength(2);
    });
});
