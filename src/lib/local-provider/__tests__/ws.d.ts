// `ws` ships without types here (no @types/ws). Only what the mock ComfyUI uses is declared.
declare module 'ws' {
    import type { Server } from 'node:http';
    export class WebSocket {
        send(data: string): void;
        terminate(): void;
        on(event: 'close', fn: () => void): this;
    }
    export class WebSocketServer {
        constructor(opts: { server: Server; path?: string });
        on(event: 'connection', fn: (ws: WebSocket) => void): this;
        close(): void;
    }
}
