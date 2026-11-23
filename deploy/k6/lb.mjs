// Bộ cân bằng tải TỐI GIẢN (round-robin) chỉ để đo k6 "1 bản sao vs 2 bản sao" trên máy, không cần Docker.
// KHÔNG dùng cho production. Node thuần, không cần cài gì.
//   node deploy/k6/lb.mjs 3000 3001 3002     → nghe cổng 3000, chia đều sang 3001 và 3002
import http from 'node:http';

const [listenPort = '3000', ...targets] = process.argv.slice(2);
if (!targets.length) {
  console.error('Cách dùng: node deploy/k6/lb.mjs <cổng-nghe> <cổng-bản-sao-1> <cổng-bản-sao-2> ...');
  process.exit(2);
}
const agent = new http.Agent({ keepAlive: true, maxSockets: 256 });
const hits = Object.fromEntries(targets.map((t) => [t, 0]));
let next = 0;

http.createServer((req, res) => {
  const port = targets[next++ % targets.length];
  hits[port]++;
  const upstream = http.request({
    host: '127.0.0.1', port, method: req.method, path: req.url, agent,
    headers: { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress },
  }, (up) => {
    res.writeHead(up.statusCode, up.headers);
    up.pipe(res);
  });
  upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  req.pipe(upstream);
}).listen(Number(listenPort), () => console.log(`[lb] :${listenPort} -> ${targets.join(', ')}`));

process.on('SIGINT', () => { console.log('[lb] số request mỗi bản sao:', hits); process.exit(0); });
