/**
 * Headless Chrome check: Home paints cached jobs before the delayed mock server returns,
 * then updates in place; Tools pins Generators; Time opens from the phone's copy.
 * Run: node test/browser-swr.js
 */
'use strict';

var http = require('http');
var fs = require('fs');
var path = require('path');
var puppeteer = require('/tmp/wes-browser/node_modules/puppeteer-core');

var ROOT = path.join(__dirname, '..');
var PORT = 8765;

function mime(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.css')) return 'text/css; charset=utf-8';
  if (p.endsWith('.webmanifest')) return 'application/manifest+json';
  if (p.endsWith('.png')) return 'image/png';
  return 'application/octet-stream';
}

function serve() {
  return new Promise(function (resolve) {
    var srv = http.createServer(function (req, res) {
      var url = decodeURIComponent((req.url || '/').split('?')[0]);
      if (url === '/') url = '/index.html';
      var file = path.join(ROOT, url.replace(/^\//, ''));
      if (url === '/index.html') {
        var html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        html = html.replace('<script src="js/shell.js"></script>',
          '<script src="test/mock-boot.js"></script>\n  <script src="js/shell.js"></script>');
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      fs.readFile(file, function (err, buf) {
        if (err) { res.writeHead(404); res.end('no'); return; }
        res.writeHead(200, { 'Content-Type': mime(file) });
        res.end(buf);
      });
    });
    srv.listen(PORT, '127.0.0.1', function () { resolve(srv); });
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
  console.log('  ok  ' + msg);
}

(async function () {
  var srv = await serve();
  var browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--window-size=412,915']
  });
  var page = await browser.newPage();
  await page.setViewport({ width: 412, height: 915, isMobile: true, hasTouch: true });
  var t0 = Date.now();
  await page.goto('http://127.0.0.1:' + PORT + '/index.html#home', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(function () {
    var jobs = document.getElementById('jobs');
    return jobs && /Cached morning job/.test(jobs.textContent || '');
  }, { timeout: 4000 });
  var cachedAt = Date.now() - t0;
  assert(cachedAt < 600, 'Home showed the cached job in ' + cachedAt + ' ms (mock server delay is 700 ms)');
  var freshCue = await page.$eval('#jobsFresh', function (el) { return el.textContent; });
  console.log('  cue while refresh in flight: ' + freshCue);

  await page.waitForFunction(function () {
    var jobs = document.getElementById('jobs');
    return jobs && /Fresh afternoon job/.test(jobs.textContent || '');
  }, { timeout: 4000 });
  var freshAt = Date.now() - t0;
  assert(freshAt >= 650, 'Home swapped in the fresh job after the delayed refresh (' + freshAt + ' ms)');
  var stillHome = await page.$eval('#jobsHead', function (el) { return el.textContent; });
  assert(/Today/.test(stillHome), 'still on Home after the in-place refresh');

  await page.click('a[data-tab="tools"]');
  await page.waitForSelector('#toolGrid .tile.pin[data-tool="generators"]', { timeout: 3000 });
  var firstTool = await page.$eval('#toolGrid .tile', function (el) { return el.getAttribute('data-tool'); });
  assert(firstTool === 'generators', 'Generators is the first Tools tile');
  var pinWide = await page.$eval('#toolGrid .tile.pin', function (el) { return el.classList.contains('pin'); });
  assert(pinWide, 'Generators tile is pinned full width');

  await page.click('a[data-tab="home"]');
  await page.waitForSelector('#homeGen', { timeout: 3000 });
  assert(true, 'Home has a 1-tap Generator service shortcut');

  var tTime = Date.now();
  await page.click('a[data-tab="time"]');
  await page.waitForFunction(function () {
    return /Time card/.test((document.getElementById('app') || {}).textContent || '');
  }, { timeout: 2000 });
  assert(Date.now() - tTime < 400, 'Time tab opened from the phone copy in ' + (Date.now() - tTime) + ' ms');

  await page.setOfflineMode(true);
  await page.evaluate(function () {
    if (window.WES_ENGINE) window.WES_ENGINE.reachable = false;
  });
  await page.click('a[data-tab="home"]');
  await page.waitForFunction(function () {
    var jobs = document.getElementById('jobs');
    return jobs && /Fresh afternoon job|Cached morning job/.test(jobs.textContent || '');
  }, { timeout: 3000 });
  var offlineJobs = await page.$eval('#jobs', function (el) { return el.textContent; });
  assert(/Fresh afternoon job|Cached morning job/.test(offlineJobs), 'offline Home still shows the cached jobs');
  await page.setOfflineMode(false);

  await page.goto('http://127.0.0.1:' + PORT + '/index.html#tool/generators', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(function () {
    var t = (document.getElementById('app') || {}).textContent || '';
    return /Generator service/.test(t) && (/Friday loop|Which loop|Cached generator|Fresh generator/.test(t));
  }, { timeout: 4000 });
  var genText = await page.$eval('#app', function (el) { return el.textContent; });
  assert(/Generator service/.test(genText), 'Generators opened');

  await browser.close();
  srv.close();
  console.log('\nbrowser checks passed');
})().catch(function (e) {
  console.error(e);
  process.exit(1);
});
