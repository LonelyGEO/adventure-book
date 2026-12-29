'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomBytes } = require('node:crypto');
const { transformSync } = require('esbuild');

const base = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(base, file), 'utf8');
const hash = data => createHash('sha256').update(data).digest('hex');
const output = path.join(base, 'dist');
const keyFile = '网页开发者口令.local.txt';
const offlineFile = '冒险之书-离线版.html';
const files = ['assets/crest.svg', 'assets/greylamp.svg', 'assets/icon-192.png',
  'assets/icon-512.png', 'assets/touch.png', 'game.webmanifest'];
const fromDisk = name => fs.readFileSync(path.join(base, name));
const minify = (source, loader) => transformSync(source, {
  loader, target: loader === 'js' ? 'es2019' : ['chrome90', 'safari14'],
  charset: 'utf8', minify: true, legalComments: 'none'
}).code.trim();
const asDataURL = file => 'data:image/svg+xml;base64,' + fromDisk(file).toString('base64');

if (!fs.existsSync(path.join(base, keyFile))) {
  fs.writeFileSync(path.join(base, keyFile), randomBytes(16).toString('base64url'), { flag: 'wx', mode: 0o600 });
  console.log('已在本机生成新的网页调试口令文件，发布前请保留它。');
}
const webKey = read(keyFile).trim();
if (webKey.length < 20 || webKey.length > 64) throw new Error('网页调试口令长度应为 20 至 64 个字符。');
const access = read('scripts/web-access.js').replace('__DIGEST__', hash(webKey));
// A fresh checkout can also use its own generated code. Preserve an existing local verifier.
const localPath = path.join(base, 'js', 'access.local.js');
if (!fs.existsSync(localPath)) fs.writeFileSync(localPath, access, { flag: 'wx', mode: 0o600 });
// WebKit disallows loading manifests from file://. Only include one in the hosted build.
const html = read('index.html').replace('<!-- web manifest -->', '<link rel="manifest" href="game.webmanifest">');
const cssFiles = ['styles.css','mobile/shell.css','mobile/town.css','mobile/dungeon.css','mobile/modals.css'];
const js = minify([read('js/data.js'), read('js/engine.js'), read('js/transfer.js'), access, read('mobile/shell.js'),
  read('mobile/town.js'), read('mobile/skills.js'), read('js/app.js')].join('\n;\n'), 'js');
const css = minify(cssFiles.map(read).join('\n').replaceAll('../assets/', 'assets/'), 'css');
const release = hash(html + css + js + read('scripts/service-worker.js') + files.map(name => hash(fromDisk(name))).join('')).slice(0, 12);
const jsName = 'game.js?v=' + release;
const cssName = 'game.css?v=' + release;
const styles = /<link rel="stylesheet"[^>]+>(?:\s*<link rel="stylesheet"[^>]+>)*/;
const scripts = /<script src="js\/data\.js">[\s\S]*?<script src="js\/app\.js"><\/script>/;
const forWeb = html
  .replace(styles, '<link rel="stylesheet" href="' + cssName + '">')
  .replace(scripts, '<script src="' + jsName + '"></script>')
  .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-web="true">');
const register = "if('serviceWorker' in navigator && window.isSecureContext){navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(function(){/* Network-only play remains available. */});}";
const bundledCss = css.replace(/assets\/(crest|greylamp)\.svg/g, name => asDataURL(name));
const offline = html
  .replace(/^\s*<link rel="(manifest|apple-touch-icon)"[^>]+>/gm, '')
  .replace('assets/crest.svg', asDataURL('assets/crest.svg'))
  .replace(styles, () => '<style>' + bundledCss + '</style>')
  .replace(scripts, () => '<script>' + js.replace(/<\/script/gi, '<\\/script') + '</script>');
const worker = read('scripts/service-worker.js')
  .replace('__BUILD__', release)
  .replace('__FILES__', JSON.stringify(['./', cssName, jsName, ...files]));
const bundle = {
  'index.html': forWeb, 'game.css': css, 'game.js': js + ';\n' + register,
  'sw.js': worker, 'offline.html': offline, ...Object.fromEntries(files.map(name => [name, fromDisk(name)]))
};
for (const [name, bytes] of Object.entries(bundle)) {
  if (bytes.includes(webKey) || bytes.includes('access.local.js') || bytes.includes('sourceMappingURL=')) {
    throw new Error('Unexpected private material in ' + name);
  }
  const dest = path.join(output, name);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, bytes);
}
fs.writeFileSync(path.join(base, offlineFile), offline);
console.log('Build', release, '·', Object.keys(bundle).length, 'files · offline', Buffer.byteLength(offline), 'bytes');
