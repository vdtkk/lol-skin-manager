const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = path.join(__dirname, 'data');
const LOADOUT_FILE = path.join(DATA_DIR, 'loadout.json');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon'
};

// Riot Live Client Data API (127.0.0.1:2999) uses a local self-signed certificate.
const liveClientAgent = new https.Agent({ rejectUnauthorized: false });

function fetchLiveClientData() {
  return new Promise((resolve) => {
    const req = https.get(
      'https://127.0.0.1:2999/liveclientdata/allgamedata',
      { agent: liveClientAgent, timeout: 1500 },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          if (res.statusCode !== 200) {
            return resolve({ connected: false, reason: `HTTP ${res.statusCode}` });
          }
          try {
            const data = JSON.parse(body);
            resolve({ connected: true, data });
          } catch {
            resolve({ connected: false, reason: 'JSON parse error' });
          }
        });
      }
    );

    req.on('timeout', () => {
      req.destroy();
      resolve({ connected: false, reason: 'Maç bulunamadı (zaman aşımı)' });
    });

    req.on('error', () => {
      resolve({ connected: false, reason: 'Aktif LoL maçı algılanmadı (127.0.0.1:2999 kapalı)' });
    });
  });
}

function readLoadout() {
  try {
    if (fs.existsSync(LOADOUT_FILE)) {
      return JSON.parse(fs.readFileSync(LOADOUT_FILE, 'utf8'));
    }
  } catch {}
  return { owned: [], favorites: [], equipped: {} };
}

function writeLoadout(payload) {
  fs.writeFileSync(LOADOUT_FILE, JSON.stringify(payload, null, 2), 'utf8');
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  // API: Live Client Data proxy
  if (urlPath === '/api/live' && req.method === 'GET') {
    const result = await fetchLiveClientData();
    return sendJson(res, 200, result);
  }

  // API: Loadout persistence
  if (urlPath === '/api/loadout' && req.method === 'GET') {
    return sendJson(res, 200, readLoadout());
  }

  if (urlPath === '/api/loadout' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1e6) req.destroy();
    });
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const clean = {
          owned: Array.isArray(parsed.owned) ? parsed.owned : [],
          favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
          equipped: parsed.equipped && typeof parsed.equipped === 'object' ? parsed.equipped : {}
        };
        writeLoadout(clean);
        sendJson(res, 200, { ok: true });
      } catch {
        sendJson(res, 400, { ok: false, error: 'Geçersiz JSON' });
      }
    });
    return;
  }

  // Static files
  const safePath = path.normalize(urlPath === '/' ? '/index.html' : urlPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Bulunamadı');
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  LoL Güvenli Skin Manager & Anlık Stat Paneli çalışıyor!`);
  console.log(`  Tarayıcıda aç: http://localhost:${PORT}`);
  console.log(`  Riot Live Client Data API: https://127.0.0.1:2999/liveclientdata/allgamedata\n`);
});
