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

const DEFAULT_LOL_PATH = process.env.LOL_PATH || 'C:\\Riot Games\\League of Legends';

function lcuRequest(port, password, endpoint) {
  return new Promise((resolve, reject) => {
    const auth = Buffer.from(`riot:${password}`).toString('base64');
    const req = https.get(
      `https://127.0.0.1:${port}${endpoint}`,
      {
        agent: liveClientAgent,
        timeout: 3000,
        headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' }
      },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error(`LCU HTTP ${res.statusCode}`));
          }
          try {
            resolve(JSON.parse(body));
          } catch {
            reject(new Error('LCU JSON ayrıştırma hatası'));
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('LCU zaman aşımı'));
    });
    req.on('error', (err) => reject(err));
  });
}

async function fetchOwnedSkinsFromLCU(lolPath) {
  const targetDir = (lolPath || DEFAULT_LOL_PATH).trim();
  const lockfilePath = path.join(targetDir, 'lockfile');

  if (!fs.existsSync(lockfilePath)) {
    return {
      connected: false,
      lockfilePath,
      reason: `League Client açık değil veya lockfile bulunamadı: ${lockfilePath}`
    };
  }

  try {
    const raw = fs.readFileSync(lockfilePath, 'utf8').trim();
    const parts = raw.split(':');
    if (parts.length < 5) {
      return { connected: false, lockfilePath, reason: 'Geçersiz lockfile formatı' };
    }
    const port = parts[2];
    const password = parts[3];

    const summoner = await lcuRequest(port, password, '/lol-summoner/v1/current-summoner');
    const summonerId = summoner.summonerId;
    const skins = await lcuRequest(
      port,
      password,
      `/lol-champions/v1/inventories/${summonerId}/skins-minimal`
    );

    const ownedSkins = (Array.isArray(skins) ? skins : [])
      .filter((s) => s && s.ownership && s.ownership.owned)
      .map((s) => ({
        skinId: s.id,
        championKey: String(s.championId),
        skinNum: s.id % 1000,
        name: s.name || ''
      }));

    return {
      connected: true,
      lockfilePath,
      summoner: {
        name: summoner.gameName ? `${summoner.gameName}#${summoner.tagLine || ''}` : summoner.displayName,
        level: summoner.summonerLevel
      },
      totalOwned: ownedSkins.length,
      ownedSkins
    };
  } catch (err) {
    return {
      connected: false,
      lockfilePath,
      reason: `League Client API'ye bağlanılamadı: ${err.message}`
    };
  }
}

function readLoadout() {
  try {
    if (fs.existsSync(LOADOUT_FILE)) {
      return JSON.parse(fs.readFileSync(LOADOUT_FILE, 'utf8'));
    }
  } catch {}
  return { owned: [], favorites: [], equipped: {}, skinNames: {} };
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
  const parsedUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const urlPath = parsedUrl.pathname;

  // API: Live Client Data proxy (127.0.0.1:2999)
  if (urlPath === '/api/live' && req.method === 'GET') {
    const result = await fetchLiveClientData();
    return sendJson(res, 200, result);
  }

  // API: League Client (LCU) owned skins reader via lockfile
  if (urlPath === '/api/lcu/skins' && req.method === 'GET') {
    const customPath = parsedUrl.searchParams.get('path') || DEFAULT_LOL_PATH;
    const result = await fetchOwnedSkinsFromLCU(customPath);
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
          equipped: parsed.equipped && typeof parsed.equipped === 'object' ? parsed.equipped : {},
          skinNames: parsed.skinNames && typeof parsed.skinNames === 'object' ? parsed.skinNames : {}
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
