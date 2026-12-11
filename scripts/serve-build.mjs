// Serves device-builds/ to this laptop's Chrome only (127.0.0.1), so a test
// build can be handed to a web simulator. Stops by itself after 10 minutes.
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';

const dir = 'device-builds';
const server = createServer((req, res) => {
  const headers = {
    'Access-Control-Allow-Origin': 'https://appetize.io',
    'Access-Control-Allow-Private-Network': 'true',
    'Access-Control-Allow-Methods': 'GET',
  };
  if (req.method === 'OPTIONS') { res.writeHead(204, headers); return res.end(); }
  const file = join(dir, basename(decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!/\.(tar\.gz|apk|zip)$/.test(file) || !existsSync(file)) { res.writeHead(404, headers); return res.end(); }
  res.writeHead(200, { ...headers, 'Content-Type': 'application/octet-stream', 'Content-Length': statSync(file).size });
  createReadStream(file).pipe(res);
  console.log('Sent', file);
});
server.listen(8099, '127.0.0.1', () => console.log('Serving device-builds on http://127.0.0.1:8099 for 10 minutes. Close this window when done.'));
setTimeout(() => process.exit(0), 10 * 60 * 1000);
