// Next.js ships `ws` precompiled (no bundled types). Only the browser-style
// surface used by events.ts is declared.
declare module 'next/dist/compiled/ws' {
    class WebSocket {
        constructor(url: string);
        onopen: (() => void) | null;
        onmessage: ((ev: { data: unknown }) => void) | null;
        onclose: (() => void) | null;
        onerror: ((ev: unknown) => void) | null;
        readyState: number;
        close(): void;
    }
    export default WebSocket;
}
