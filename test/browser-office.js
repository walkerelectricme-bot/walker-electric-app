/**
 * Headless Chrome checks for v1.9.8: moderator office view and phone Tools swap.
 * Run: node test/browser-office.js
 */
'use strict';

var http = require('http');
var fs = require('fs');
var path = require('path');
var puppeteer = require('/tmp/wes-browser/node_modules/puppeteer-core');

var ROOT = path.join(__dirname, '..');
var PORT = 8766;
var ART = '/opt/cursor/artifacts';

function mime(p) {
  if (p.endsWith('.html')) return 'text/html; charset=utf-8';
  if (p.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (p.endsWith('.css')) return 'text/css; charset=utf-8';
  if (p.endsWith('.webmanifest')) return 'application/manifest+json';
  if (p.endsWith('.png')) return 'image/png';
  return 'application/octet-stream';
}

function serve(mockFile) {
  return new Promise(function (resolve) {
    var srv = http.createServer(function (req, res) {
      var url = decodeURIComponent((req.url || '/').split('?')[0]);
      if (url === '/') url = '/index.html';
      var file = path.join(ROOT, url.replace(/^\//, ''));
      if (url === '/index.html') {
        var html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        html = html.replace('<script src="js/shell.js"></script>',
          '<script src="' + mockFile + '"></script>\n  <script src="js/shell.js"></script>');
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

async function shot(page, name) {
  try { fs.mkdirSync(ART, { recursive: true }); } catch (e) {}
  var dest = path.join(ART, name);
  await page.screenshot({ path: dest, fullPage: true });
  return dest;
}

(async function () {
  fs.mkdirSync(ART, { recursive: true });

  console.log('Moderator office view at 1440x900');
  var srv = await serve('test/mock-office.js');
  var browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--window-size=1440,900']
  });
  var page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto('http://127.0.0.1:' + PORT + '/index.html#home', { waitUntil: 'domcontentloaded' });
  await page.evaluate(function () { return navigator.serviceWorker.ready; }).catch(function () {});
  await page.waitForSelector('#officeDispatch', { timeout: 10000 });
  await page.waitForSelector('#officeMonth .office-day', { timeout: 10000 });
  await page.waitForFunction(function () {
    return document.querySelectorAll('#officeMonth .office-day').length === 42 &&
      /Harbor View Cottage/.test((document.getElementById('officeDayPanel') || {}).textContent || '');
  }, { timeout: 10000 });
  var officeOn = await page.evaluate(function () { return document.body.classList.contains('office'); });
  assert(officeOn, 'moderator on a wide screen gets the office view');
  assert(await page.$('#officeSide'), 'office view has a left sidebar');
  var tabsHidden = await page.$eval('#tabs', function (el) { return el.classList.contains('hidden') || getComputedStyle(el).display === 'none'; });
  assert(tabsHidden, 'phone tab bar is hidden in the office view');
  assert(await page.$('#officeGlance'), 'dispatch shows the at-a-glance summary');
  assert(!(await page.$('#officeTodayJobs')), 'dispatch no longer shows a separate today\'s jobs list');
  assert(!/Crew time today/.test(await page.$eval('#officeDispatch', function (el) { return el.textContent; })),
    'dispatch no longer shows the crew time card');
  assert(await page.$('#officeDayPanel'), 'dispatch shows the selected-day panel');
  var monthDays = await page.evaluate(function () { return document.querySelectorAll('#officeMonth .office-day').length; });
  assert(monthDays === 42, 'dispatch shows a full month calendar');
  var todayJob = await page.$eval('#officeDayPanel', function (el) { return el.textContent; });
  assert(/Harbor View Cottage/.test(todayJob), 'the selected-day panel includes today\'s mock work order');
  var dispatchText = await page.$eval('#officeDispatch', function (el) { return el.textContent; });
  assert(/Scheduled/.test(dispatchText) && /Billed/.test(dispatchText), 'office status labels use Scheduled and Billed');
  assert(!/\bBasil\b/.test(dispatchText) && !/\bBanana\b/.test(dispatchText) && !/\bTomato\b/.test(dispatchText),
    'office view does not show raw calendar color names');
  assert(!/\+ New Work Order/.test(dispatchText), 'calendar page does not repeat the sidebar New Work Order button');
  var overflow = await page.evaluate(function () {
    var spills = [];
    Array.prototype.forEach.call(document.querySelectorAll('.office-day'), function (day) {
      var box = day.getBoundingClientRect();
      Array.prototype.forEach.call(day.querySelectorAll('.office-ev'), function (ev) {
        var r = ev.getBoundingClientRect();
        if (r.left < box.left - 1 || r.right > box.right + 1) spills.push(ev.textContent);
      });
    });
    return spills;
  });
  assert(overflow.length === 0, 'calendar events stay inside their day cells');
  var sideOk = await page.evaluate(function () {
    var side = document.getElementById('officeSide');
    var pageH = Math.max(document.body.scrollHeight, document.documentElement.scrollHeight);
    var sideH = side.getBoundingClientRect().height;
    return sideH + 2 >= pageH - 56;
  });
  assert(sideOk, 'sidebar background runs the full page height');
  await page.setViewport({ width: 1100, height: 900 });
  await page.waitForSelector('#officeMonth .office-day', { timeout: 4000 });
  var overflowNarrow = await page.evaluate(function () {
    var spills = [];
    Array.prototype.forEach.call(document.querySelectorAll('.office-day'), function (day) {
      var box = day.getBoundingClientRect();
      Array.prototype.forEach.call(day.querySelectorAll('.office-ev'), function (ev) {
        var r = ev.getBoundingClientRect();
        if (r.left < box.left - 1 || r.right > box.right + 1) spills.push(ev.textContent);
      });
    });
    return spills;
  });
  assert(overflowNarrow.length === 0, 'calendar events stay inside their day cells at a narrower desktop width');
  await page.setViewport({ width: 1440, height: 900 });
  await shot(page, 'office_dispatch.png');

  await page.click('.office-openjob');
  await page.waitForSelector('#modalTitle', { timeout: 4000 });
  var modal = await page.$eval('#modalTitle', function (el) { return el.textContent; });
  assert(/Harbor View|White Mountain|Job/.test(modal) || modal.length > 0, 'job details open from the office dispatch view');
  await page.click('#modalX');

  await page.click('#officeNewWo');
  await page.waitForSelector('#woForm', { timeout: 5000 });
  assert(await page.$('#woCustomer'), 'creating a work order uses the existing work order form');
  assert(/Job Name/.test(await page.$eval('#woForm', function (el) { return el.textContent; })), 'the work order form starts with Job Name');
  await page.type('#woCustomer', 'Harbor');
  await page.waitForSelector('#woJobSuggest .suggest-item', { timeout: 4000 });
  await shot(page, 'work_order_suggest.png');
  await page.click('#woJobSuggest .suggest-item');
  var filled = await page.evaluate(function () {
    return { name: document.getElementById('woCustomer').value, address: document.getElementById('woAddress').value,
             contact: document.getElementById('woContactName').value, phone: document.getElementById('woContactPhone').value };
  });
  assert(/Harbor View Cottage/.test(filled.name) && /Pine/.test(filled.address) && filled.phone, 'picking a suggestion fills address, contact and phone');
  await shot(page, 'office_work_order_form.png');

  await page.goto('http://127.0.0.1:' + PORT + '/index.html#office/slips', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#officeSlipsNeeded', { timeout: 8000 });
  var slipsText = await page.$eval('#officeSlips', function (el) { return el.textContent; });
  assert(/Slips Needed/.test(slipsText), 'slips section shows Slips Needed');
  assert(/Completed slips/.test(slipsText), 'slips section shows completed slips from existing calendar data');
  assert(/Slip needed/.test(slipsText) && /Slip Complete/.test(slipsText), 'slips section uses the office status labels');
  assert(!/existing format|Tomato jobs|billed \/ unbilled|SLIP9|2026-12-/.test(slipsText),
    'slips section uses plain wording and friendly dates');
  await shot(page, 'office_slips.png');

  await page.goto('http://127.0.0.1:' + PORT + '/index.html#office/time', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#officeTime', { timeout: 8000 });
  await page.waitForFunction(function () {
    return /Jake Miller/.test((document.getElementById('officeTimeBody') || {}).textContent || '');
  }, { timeout: 5000 });
  assert(true, 'time cards section shows everyone\'s time');
  await page.click('a[href="#office/time/requests"]');
  await page.waitForSelector('#officeToffPending', { timeout: 5000 });
  var reqText = await page.$eval('#officeToffPending', function (el) { return el.textContent; });
  assert(/Jake/.test(reqText) && /Approve/.test(reqText), 'time-off approvals are available');
  var timePage = await page.$eval('#officeTime', function (el) { return el.textContent; });
  assert(!/same time-off actions|phone moderator|2026-12-/.test(timePage),
    'time-off section uses plain wording and friendly dates');
  await shot(page, 'office_time.png');

  await page.goto('http://127.0.0.1:' + PORT + '/index.html#tool/odds', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(function () {
    return /Odds and Ends/.test((document.getElementById('app') || {}).textContent || '');
  }, { timeout: 8000 });
  assert(await page.$('#newOdd'), 'Odds and Ends keeps its existing add action');
  var oddsList = await page.$eval('#app', function (el) { return el.textContent; });
  assert(/Shop lights any time/.test(oddsList), 'Odds and Ends lists unscheduled jobs');
  await shot(page, 'office_odds.png');

  await page.goto('http://127.0.0.1:' + PORT + '/index.html#office/crew', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#officeCrewUsers', { timeout: 8000 });
  var crewText = await page.$eval('#officeCrew', function (el) { return el.textContent; });
  assert(/Doug Walker/.test(crewText) && /Jake Miller/.test(crewText), 'crew section lists users');
  assert(/Moderators/.test(crewText) && /Only you can change who is a moderator/.test(crewText),
    'crew section keeps the owner-only moderator rule');
  assert(await page.$('a[href="#mod-settings"]'), 'crew section links to settings and reminders');
  assert(await page.$('a[href="#mod-points"]') && await page.$('a[href="#mod-rewards"]'),
    'crew section links to points and rewards');
  await shot(page, 'office_crew.png');

  await page.click('#officePhoneBtn');
  await page.waitForFunction(function () { return !document.body.classList.contains('office'); }, { timeout: 4000 });
  await page.waitForSelector('#hello, #homePunch, nav#tabs a[data-tab="home"]', { timeout: 4000 });
  var phoneAfter = await page.evaluate(function () {
    return { office: document.body.classList.contains('office'), tabs: !document.getElementById('tabs').classList.contains('hidden') };
  });
  assert(!phoneAfter.office && phoneAfter.tabs, 'Phone layout switch returns the moderator to the regular phone layout');
  await page.goto('http://127.0.0.1:' + PORT + '/index.html#more', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#officeSwitchBtn', { timeout: 8000 });
  await page.evaluate(function () { document.getElementById('officeSwitchBtn').click(); });
  await page.waitForSelector('#officeDispatch', { timeout: 10000 });
  assert(await page.evaluate(function () { return document.body.classList.contains('office'); }),
    'moderators can switch back to the office view');

  await browser.close();
  srv.close();

  console.log('Tech at 1440x900 does not get the office view');
  srv = await serve('test/mock-boot.js');
  browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--window-size=1440,900']
  });
  page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto('http://127.0.0.1:' + PORT + '/index.html#home', { waitUntil: 'domcontentloaded' });
  await page.evaluate(function () { return navigator.serviceWorker.ready; }).catch(function () {});
  await page.waitForSelector('#hello', { timeout: 8000 });
  var techOffice = await page.evaluate(function () {
    return {
      office: document.body.classList.contains('office'),
      side: !!document.getElementById('officeSide') && getComputedStyle(document.getElementById('officeSide')).display !== 'none',
      hello: (document.getElementById('hello') || {}).textContent || ''
    };
  });
  assert(!techOffice.office && !techOffice.side, 'a tech at desktop size does not get the office view');
  assert(/Good /.test(techOffice.hello), 'a tech at desktop size still sees the regular Home screen');

  await page.goto('http://127.0.0.1:' + PORT + '/index.html#office', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#hello', { timeout: 5000 });
  assert(!(await page.$('#officeDispatch')), 'a tech cannot open the office route');
  await browser.close();
  srv.close();

  console.log('Pixel 7 phone layout: Tools swap only');
  srv = await serve('test/mock-boot.js');
  browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: 'new',
    args: ['--no-sandbox', '--disable-gpu', '--window-size=412,915']
  });
  page = await browser.newPage();
  await page.setViewport({ width: 412, height: 915, isMobile: true, hasTouch: true });
  await page.goto('http://127.0.0.1:' + PORT + '/index.html#tools', { waitUntil: 'domcontentloaded' });
  await page.evaluate(function () { return navigator.serviceWorker.ready; }).catch(function () {});
  await page.waitForSelector('#toolGrid .tile.pin[data-tool="workorders"]', { timeout: 8000 });
  var phone = await page.evaluate(function () {
    var featured = Array.prototype.map.call(document.querySelectorAll('#toolGrid .tile.pin'), function (e) {
      var r = e.getBoundingClientRect();
      return { id: e.getAttribute('data-tool'), w: Math.round(r.width), h: Math.round(r.height) };
    });
    return {
      office: document.body.classList.contains('office'),
      featured: featured,
      top: Array.prototype.map.call(document.querySelectorAll('#toolGrid .tile'), function (e) { return e.getAttribute('data-tool'); }),
      tabs: !!document.querySelector('nav#tabs a[data-tab="tools"]')
    };
  });
  assert(!phone.office, 'Pixel 7 size keeps the phone layout');
  assert(phone.featured.length === 3 && phone.featured[2].id === 'workorders' && phone.featured[2].w > 300,
    'Work order generator is a large full-width featured Tools button on the phone');
  assert(phone.top.indexOf('odds') < 0, 'Odds and Ends is not on the main Tools grid');
  await page.click('#moreTools summary');
  assert(await page.$('#moreToolGrid .tile[data-tool="odds"]'), 'Odds and Ends is in More tools on the phone');
  await page.click('#moreToolGrid .tile[data-tool="odds"]');
  await page.waitForSelector('#newOdd', { timeout: 5000 });
  assert(true, 'Odds and Ends still opens from More tools');
  await page.goto('http://127.0.0.1:' + PORT + '/index.html#tools', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#toolGrid', { timeout: 5000 });
  await shot(page, 'phone_tools.png');
  await page.click('#toolGrid .tile[data-tool="workorders"]');
  await page.waitForSelector('#woUpcoming, #newWo', { timeout: 5000 });
  assert(true, 'the upcoming / recent work order list stays reachable');
  await page.click('#newWo');
  await page.waitForSelector('#woCustomer', { timeout: 5000 });
  await page.type('#woCustomer', 'Oak');
  await page.waitForSelector('#woJobSuggest .suggest-item', { timeout: 4000 });
  assert(true, 'Pixel 7 work order form shows job-name suggestions');

  await page.evaluate(function () {
    window.WES_ENGINE.recordUsage('tool', 'odds');
    window.WES_ENGINE.recordUsage('tool', 'odds');
    window.WES_ENGINE.recordUsage('tool', 'odds');
  });
  await page.goto('http://127.0.0.1:' + PORT + '/index.html#tools', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#toolGrid', { timeout: 5000 });
  var after = await page.$$eval('#toolGrid .tile', function (els) { return els.map(function (e) { return e.getAttribute('data-tool'); }); });
  assert(after.indexOf('odds') < 0, 'Odds and Ends stays in More tools after many opens');
  assert(after.indexOf('workorders') >= 0, 'a server toolsOrder that lists Odds first cannot unseat the featured work order tool');

  await browser.close();
  srv.close();
  console.log('\noffice and tools checks passed');
})().catch(function (e) {
  console.error(e);
  process.exit(1);
});
