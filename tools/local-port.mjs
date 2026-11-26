// Picks the port start-local.bat uses. Prints "running <port>" when Paw Haven already answers on a port, else "free <port>":
// 3247 first, then the next free one, so another local game or test server sitting on 3247 never gets opened as Paw Haven.
// No dependencies (runs before npm install).
import net from 'node:net';

const BASE = 3247;
const LAST = 3253; // 3254 is the test suite's port

const isOurs = async (port) => {
    try {
        const r = await fetch(`http://localhost:${port}/health`, { signal: AbortSignal.timeout(1500) });
        return (await r.json()).game === 'paw-haven';
    } catch (e) {
        return false;
    }
};
const isFree = (port) => new Promise((resolve) => {
    const s = net.createServer();
    s.once('error', () => resolve(false));
    s.once('listening', () => s.close(() => resolve(true)));
    s.listen(port);
});

for (let port = BASE; port <= LAST; port++) {
    if (await isOurs(port)) { console.log('running', port); process.exit(0); }
    if (await isFree(port)) { console.log('free', port); process.exit(0); }
}
console.log('none', BASE);
process.exit(1);
