// Prints every websocket event this session receives as one JSON line on stdout.
// The session token comes from the WS_TOKEN environment variable, never from argv.
// Usage: WS_TOKEN=... node ws_listen.mjs ws://localhost:8065/api/v4/websocket
const ws = new WebSocket(process.argv[2]);
ws.addEventListener('open', () => {
    ws.send(JSON.stringify({seq: 1, action: 'authentication_challenge', data: {token: process.env.WS_TOKEN}}));
});
ws.addEventListener('message', (msg) => {
    // A frame can hold several newline-separated messages.
    for (const line of String(msg.data).split('\n')) {
        if (line.trim()) {
            process.stdout.write(line + '\n');
        }
    }
});
ws.addEventListener('error', (err) => {
    process.stderr.write(`websocket error: ${err.message || err.type}\n`);
});
process.on('SIGTERM', () => {
    ws.close();
    process.exit(0);
});
