'use strict';
// Optional same-Wi-Fi preview. Serve one in-memory file, never the project directory.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const qr = require('qrcode');

const folder = path.resolve(__dirname, '..');
const file = path.join(folder, '冒险之书-离线版.html');
const qrFile = path.join(folder, '同网扫码.local.png');
const candidates = Object.entries(os.networkInterfaces()).flatMap(([name, ips]) => ips
  .filter(ip => ip.family === 'IPv4' && !ip.internal &&
    /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip.address))
  .map(ip => ({ ...ip, name })));
const preferred = candidates.find(ip => /WLAN|Wi-?Fi|无线/i.test(ip.name))
  || candidates.find(ip => !/virtual|hyper-v|vmware|docker|VPN|tun|vEthernet/i.test(ip.name));

function ipv4(address) {
  return address.split('.').reduce((total, part) => (total << 8) | Number(part), 0);
}
function createServer(network, bytes) {
  const { address, netmask } = network;
  return http.createServer((request, response) => {
    const client = request.socket.remoteAddress;
    if (!client || (ipv4(client) & ipv4(netmask)) !== (ipv4(address) & ipv4(netmask)) ||
        request.headers.host !== address + ':' + request.socket.localPort) {
      response.writeHead(403).end();
    } else if ((request.method !== 'GET' && request.method !== 'HEAD') || request.url !== '/') {
      response.writeHead(404).end();
    } else {
      response.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8', 'Content-Length': bytes.length,
        'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer'
      });
      response.end(request.method === 'HEAD' ? undefined : bytes);
    }
  });
}

if (require.main === module) {
  if (!preferred) throw new Error('没有找到家庭网络地址，请先连接与手机相同的 Wi-Fi。');
  if (!fs.existsSync(file)) throw new Error('找不到离线版，请先运行 npm run build。');
  const server = createServer(preferred, fs.readFileSync(file));
  server.on('error', error => {
    console.error(error.code === 'EADDRINUSE' ? '同网试玩可能已经在运行，请先关闭旧窗口。' : error.message);
    process.exitCode = 1;
  });
  server.listen(18432, preferred.address, async () => {
    const url = 'http://' + preferred.address + ':18432/';
    console.log('冒险之书 · 同网试玩\n请让手机和电脑连同一个可信 Wi-Fi，再扫码或打开 ' + url);
    console.log('本机只分享游戏网页。按 Ctrl+C 或关闭本窗口即可停止。');
    await qr.toFile(qrFile, url, { margin: 4, width: 448, errorCorrectionLevel: 'Q' });
    if (process.platform === 'win32') execFile('explorer.exe', [qrFile], { windowsHide: true });
  });
}
module.exports = { createServer };
