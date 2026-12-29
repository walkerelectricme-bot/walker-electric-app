/**
 * Headless Chrome checks for the v1.9.6 / v1.9.7 polish pass:
 * cache-first Home, update banner, Home punch, Generators ergonomics, More tools,
 * featured Picture gallery, and service-worker offline shell.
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

  await page.waitForFunction(function () {
    var jobs = document.getElementById('jobs');
    return jobs && /Fresh afternoon job/.test(jobs.textContent || '');
  }, { timeout: 4000 });
  assert(true, 'Home swapped in the fresh job after the delayed refresh');

  await page.waitForSelector('#homePunch', { timeout: 2000 });
  var punchText = await page.$eval('#homePunch', function (el) { return el.textContent; });
  assert(/Not clocked in|Clocked in|Today/.test(punchText), 'Home shows today\'s clock status from the local time card');
  assert(await page.$('#homeClockIn'), 'Home has a one-tap Clock in shortcut');

  await page.click('#homeClockIn');
  await page.click('#homeClockIn').catch(function () {});
  await page.waitForFunction(function () {
    return /Clocked in/.test((document.getElementById('homePunchStatus') || {}).textContent || '');
  }, { timeout: 3000 });
  var pending = await page.evaluate(function () { return window.WES_ENGINE.pendingCount(); });
  assert(pending <= 1, 'double-tap Clock in did not queue a second punch (pending=' + pending + ')');
  assert(await page.$('#homeClockOut'), 'Home punch switches to Clock out after clock-in');

  await page.evaluate(function () {
    window.__upd = { msgs: [] };
    window.WES_SHELL.showUpdate({ postMessage: function (m) { window.__upd.msgs.push(m); } });
  });
  var bar = await page.$eval('#updbar', function (el) {
    return { hidden: el.classList.contains('hidden'), text: el.textContent };
  });
  assert(!bar.hidden && /Update available/.test(bar.text) && /tap to reload/.test(bar.text),
    'update banner reads "Update available — tap to reload"');

  await page.evaluate(function () {
    var inp = document.createElement('input');
    inp.id = 'dirtyProbe';
    document.getElementById('app').appendChild(inp);
    inp.value = 'typing';
  });
  var blocked = await page.evaluate(function () { return window.WES_SHELL.applyUpdate(); });
  assert(blocked === false, 'update reload waits while a form is dirty so unsynced work is not interrupted');
  var stillBar = await page.$eval('#updbar', function (el) { return !el.classList.contains('hidden'); });
  assert(stillBar, 'update banner stays visible when reload is deferred');
  await page.evaluate(function () {
    var n = document.getElementById('dirtyProbe');
    if (n) n.parentNode.removeChild(n);
  });

  await page.click('a[data-tab="tools"]');
  await page.waitForSelector('#toolGrid .tile.pin[data-tool="generators"]', { timeout: 3000 });
  var featured = await page.$$eval('#toolGrid .tile.pin', function (els) {
    return els.map(function (e) {
      var r = e.getBoundingClientRect();
      return { id: e.getAttribute('data-tool'), w: Math.round(r.width), h: Math.round(r.height), title: (e.querySelector('.tt') || {}).textContent || '' };
    });
  });
  assert(featured.length === 3 && featured[0].id === 'generators' && featured[1].id === 'gallery' && featured[2].id === 'workorders',
    'Generator service, Picture gallery, and Work order generator are the featured Tools buttons');
  assert(featured[0].w > 300 && featured[1].w > 300 && featured[2].w > 300 && featured[0].h >= 80 && featured[1].h >= 80 && featured[2].h >= 80,
    'featured Tools buttons are large full-width cards (' + featured.map(function (f) { return f.id + ' ' + f.w + 'x' + f.h; }).join(', ') + ')');
  var firstTool = await page.$eval('#toolGrid .tile', function (el) { return el.getAttribute('data-tool'); });
  assert(firstTool === 'generators', 'Generators is the first Tools tile');
  var topIds = await page.$$eval('#toolGrid .tile', function (els) { return els.map(function (e) { return e.getAttribute('data-tool'); }); });
  assert(topIds.indexOf('receipt') < 0 && topIds.indexOf('odds') < 0, 'rarely used tools start out of the top grid');
  assert(topIds.indexOf('pending') < 0 && topIds.indexOf('finish') < 0 && topIds.indexOf('vehicles') < 0,
    'Slips waiting to sync, Finish lists, and Vehicles start out of the top grid');
  await page.waitForSelector('#moreTools', { timeout: 2000 });
  var moreClosed = await page.$eval('#moreTools', function (el) { return !el.open; });
  assert(moreClosed, 'More tools starts collapsed');
  await page.click('#moreTools summary');
  var moreIds = await page.$$eval('#moreToolGrid .tile', function (els) { return els.map(function (e) { return e.getAttribute('data-tool'); }); });
  assert(moreIds.indexOf('receipt') >= 0 && moreIds.indexOf('odds') >= 0, 'More tools expands in one tap and holds Receipt and Odds and Ends');
  assert(moreIds.indexOf('workorders') < 0, 'Work order generator is not tucked in More tools');
  assert(moreIds.indexOf('pending') >= 0 && moreIds.indexOf('finish') >= 0 && moreIds.indexOf('vehicles') >= 0,
    'expanded More tools shows Slips waiting to sync, Finish lists, and Vehicles');
  var moreVisible = await page.$$eval('#moreToolGrid .tile', function (els) {
    return els.filter(function (e) {
      var id = e.getAttribute('data-tool');
      return (id === 'pending' || id === 'finish' || id === 'vehicles') && e.getBoundingClientRect().height > 20;
    }).map(function (e) { return e.getAttribute('data-tool'); });
  });
  assert(moreVisible.length === 3, 'tucked tools are visible after expanding More tools');

  await page.evaluate(function () {
    window.WES_ENGINE.recordUsage('tool', 'receipt');
    window.WES_ENGINE.recordUsage('tool', 'receipt');
    window.WES_ENGINE.recordUsage('tool', 'odds');
    window.WES_ENGINE.recordUsage('tool', 'odds');
    window.WES_ENGINE.recordUsage('tool', 'odds');
    window.WES_ENGINE.recordUsage('tool', 'pending');
    window.WES_ENGINE.recordUsage('tool', 'pending');
    window.WES_ENGINE.recordUsage('tool', 'finish');
    window.WES_ENGINE.recordUsage('tool', 'finish');
    window.WES_ENGINE.recordUsage('tool', 'vehicles');
    window.WES_ENGINE.recordUsage('tool', 'vehicles');
  });
  await page.click('a[data-tab="home"]');
  await page.click('a[data-tab="tools"]');
  await page.waitForSelector('#toolGrid .tile[data-tool="receipt"]', { timeout: 3000 });
  assert(true, 'a tool this phone actually uses rises out of More tools');
  var afterUseTop = await page.$$eval('#toolGrid .tile', function (els) { return els.map(function (e) { return e.getAttribute('data-tool'); }); });
  assert(afterUseTop.indexOf('pending') < 0 && afterUseTop.indexOf('finish') < 0 && afterUseTop.indexOf('vehicles') < 0,
    'Slips waiting, Finish lists, and Vehicles stay in More tools even after 2+ opens');
  assert(afterUseTop.indexOf('odds') < 0, 'Odds and Ends stays in More tools even after 2+ opens');
  assert(afterUseTop.indexOf('workorders') >= 0, 'Work order generator stays featured after Odds and Ends usage');
  var oddsStillMore = await page.$('#moreToolGrid .tile[data-tool="odds"]');
  if (!oddsStillMore) {
    await page.click('#moreTools summary');
    oddsStillMore = await page.$('#moreToolGrid .tile[data-tool="odds"]');
  }
  assert(!!oddsStillMore, 'Odds and Ends remains reachable from More tools');

  await page.click('a[data-tab="home"]');
  await page.waitForSelector('#homePunch', { timeout: 3000 });
  var homeHasGen = await page.evaluate(function () {
    var app = document.getElementById('app');
    return !!(document.getElementById('homeGen') || (app && /Generator service/.test(app.textContent || '') && app.querySelector('a[href="#tool/generators"]')));
  });
  assert(!homeHasGen, 'Home no longer shows the Generator service shortcut');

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
  assert(true, 'offline Home still shows the cached jobs');
  await page.setOfflineMode(false);

  await page.goto('http://127.0.0.1:' + PORT + '/index.html#tool/generators', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#genQuickQ', { timeout: 4000 });
  await page.type('#genQuickQ', 'SN-22001');
  await page.waitForFunction(function () {
    return /Oak Hill Farm/.test((document.getElementById('genQuickResults') || {}).textContent || '');
  }, { timeout: 2000 });
  assert(true, 'Generators instant search finds a unit by serial number');

  await page.evaluate(function () {
    localStorage.setItem('wes1.gen.recent', JSON.stringify([{ gid: 'g2', name: 'Oak Hill Farm', serial: 'SN-22001' }]));
  });
  await page.goto('http://127.0.0.1:' + PORT + '/index.html?recent=1#tool/generators', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#genRecent a', { timeout: 4000 });
  var recent = await page.$eval('#genRecent', function (el) { return el.textContent; });
  assert(/Oak Hill Farm/.test(recent), 'Recent units strip shows the last opened generator');

  await page.evaluate(function () {
    var eng = window.WES_ENGINE;
    eng.outbox.push({
      cid: 'queued-gen-1', seq: 99, owner: eng.owner, type: 'genService',
      gen: { generatorId: 'g1', serviceDate: eng.today() }, createdAt: Date.now(), tries: 0
    });
    location.hash = '#tool/generators/stop/g1';
  });
  await page.waitForFunction(function () {
    return /Saved offline/.test((document.getElementById('app') || {}).textContent || '');
  }, { timeout: 4000 });
  assert(true, 'queued generator service shows Saved offline — will sync');

  await page.evaluate(function () { return navigator.serviceWorker.ready; });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.evaluate(function () { return navigator.serviceWorker.ready; });
  await page.setOfflineMode(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#topbar', { timeout: 4000 });
  var offlineShell = await page.$eval('#topbar .title', function (el) { return el.textContent; });
  assert(/Walker Electrical/.test(offlineShell), 'service worker still opens the app shell with no signal');
  await page.setOfflineMode(false);

  await browser.close();
  srv.close();
  console.log('\nbrowser checks passed');
})().catch(function (e) {
  console.error(e);
  process.exit(1);
});
