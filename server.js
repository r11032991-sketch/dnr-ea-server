// ============================================================
//  DnR EA — Live Server v1.0
//  Backend Node.js untuk Dashboard Multi-Investor
//  Deploy di Railway.app (gratis)
//
//  Endpoint:
//  POST /api/update   ← EA kirim data setiap tick
//  GET  /api/data     ← Dashboard baca data semua akun
//  GET  /api/data/:id ← Dashboard baca data 1 akun
//  GET  /             ← Dashboard HTML
// ============================================================

const http = require('http');
const fs   = require('fs');
const path = require('path');
const url  = require('url');

const PORT    = process.env.PORT || 3000;
const API_KEY = process.env.DNREA_API_KEY || 'DNREA_SECRET_2024';

// ── In-memory store: { accountId: { …data, lastUpdate } }
const accounts = {};

// ── Helper: parse JSON body dari request
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk.toString());
    req.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch(e) { reject(e); }
    });
    req.on('error', reject);
  });
}

// ── Helper: kirim JSON response
function sendJSON(res, status, data) {
  const json = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-API-Key'
  });
  res.end(json);
}

// ── Helper: kirim HTML file
function sendHTML(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('File not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(data);
  });
}

// ── Main HTTP Server
const server = http.createServer(async (req, res) => {
  const parsed   = url.parse(req.url, true);
  const pathname = parsed.pathname;
  const method   = req.method;

  // CORS preflight
  if (method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-API-Key'
    });
    res.end();
    return;
  }

  // ── POST /api/update — EA kirim data
  if (method === 'POST' && pathname === '/api/update') {
    const apiKey = req.headers['x-api-key'];
    if (apiKey !== API_KEY) {
      sendJSON(res, 401, { error: 'Unauthorized' });
      return;
    }
    try {
      const body = await parseBody(req);
      const id   = body.account_id;
      if (!id) { sendJSON(res, 400, { error: 'account_id required' }); return; }

      // Simpan/update data akun
      accounts[id] = {
        ...body,
        lastUpdate: new Date().toISOString(),
        online: true
      };

      console.log(`[DnR EA] Update dari akun: ${id} | Balance: ${body.balance} | Positions: ${body.open_positions}`);
      sendJSON(res, 200, { status: 'ok', account_id: id });
    } catch(e) {
      sendJSON(res, 400, { error: 'Invalid JSON' });
    }
    return;
  }

  // ── GET /api/data — semua akun
  if (method === 'GET' && pathname === '/api/data') {
    const now = Date.now();
    const result = {};
    for (const [id, acc] of Object.entries(accounts)) {
      const diff = now - new Date(acc.lastUpdate).getTime();
      result[id] = { ...acc, online: diff < 30000 };
    }
    sendJSON(res, 200, result);
    return;
  }

  // ── GET /api/data/:accountId — 1 akun spesifik
  const matchSingle = pathname.match(/^\/api\/data\/(.+)$/);
  if (method === 'GET' && matchSingle) {
    const id  = matchSingle[1];
    const acc = accounts[id];
    if (!acc) { sendJSON(res, 404, { error: 'Account not found' }); return; }
    const diff = Date.now() - new Date(acc.lastUpdate).getTime();
    sendJSON(res, 200, { ...acc, online: diff < 30000 });
    return;
  }

  // ── GET /api/stats — statistik global
  if (method === 'GET' && pathname === '/api/stats') {
    const total    = Object.keys(accounts).length;
    const online   = Object.values(accounts).filter(a => {
      return Date.now() - new Date(a.lastUpdate).getTime() < 30000;
    }).length;
    const totalBal = Object.values(accounts).reduce((s, a) => s + (parseFloat(a.balance) || 0), 0);
    const totalPnL = Object.values(accounts).reduce((s, a) => s + (parseFloat(a.float_pnl) || 0), 0);
    sendJSON(res, 200, { total_accounts: total, online, total_balance: totalBal, total_float_pnl: totalPnL });
    return;
  }

  // ── GET / — Dashboard HTML
  if (method === 'GET' && (pathname === '/' || pathname === '/dashboard')) {
    sendHTML(res, path.join(__dirname, 'Dashboard_Investor.HTML'));
    return;
  }

  // 404
  sendJSON(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log('================================================');
  console.log('  DnR EA Live Server v1.0 — RUNNING');
  console.log(`  Port     : ${PORT}`);
  console.log(`  API Key  : ${API_KEY}`);
  console.log('  Endpoint : POST /api/update');
  console.log('             GET  /api/data');
  console.log('             GET  /api/stats');
  console.log('             GET  /');
  console.log('================================================');
});

// ── Auto cleanup: hapus akun yang tidak update > 10 menit
setInterval(() => {
  const now = Date.now();
  for (const [id, acc] of Object.entries(accounts)) {
    if (now - new Date(acc.lastUpdate).getTime() > 600000) {
      delete accounts[id];
      console.log(`[DnR EA] Akun ${id} dihapus dari memory (timeout 10 menit)`);
    }
  }
}, 60000);
