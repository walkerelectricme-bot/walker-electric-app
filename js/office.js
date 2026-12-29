/**
 * office.js (v1.9.8): moderator office view for a wide desktop screen.
 * Same Walker Electric data, sign-in and backend as the phone app. Techs never get this layout.
 * Phone layout stays available with one switch. No GPS, no billing, no extra backend APIs.
 */
(function () {
  'use strict';

  var PREF = 'wes1.officeLayout';
  var WIDE = 960;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
  var state = {
    month: '',
    day: '',
    jobsByDay: {},
    workOrders: [],
    slips: null,
    odds: null,
    users: null,
    time: null,
    requests: null
  };

  function P() { return window.WES_PAGE; }
  function S() { var p = P(); return p ? p.state() : null; }
  function boot() { var s = S(); return s && s.boot; }
  function isMod() { var b = boot(); return !!(b && b.user && b.user.isModerator); }
  function wide() { return (window.innerWidth || 0) >= WIDE; }
  function pref() { try { return localStorage.getItem(PREF) || ''; } catch (e) { return ''; } }
  function setPref(v) { try { if (v) localStorage.setItem(PREF, v); else localStorage.removeItem(PREF); } catch (e) {} }
  function officeOn() {
    if (!isMod() || !wide()) return false;
    return pref() !== 'phone';
  }
  function canOfferSwitch() { return isMod() && wide() && !officeOn(); }
  function today() { var b = boot(); return (b && b.today) || dsOf(new Date()); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dsOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDs(ds) { var p = String(ds || '').split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
  function addDays(ds, n) { var d = parseDs(ds); d.setDate(d.getDate() + n); return dsOf(d); }
  function monthStart(ym) { return ym + '-01'; }
  function addMonths(ym, n) {
    var p = ym.split('-'), d = new Date(+p[0], +p[1] - 1 + n, 1);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1);
  }
  function esc(s) { return P().esc(s); }
  function call() { return P().call.apply(P(), arguments); }
  function toast(m, ms) { P().toast(m, ms); }
  function fail(err) { P().fail(err); }
  function go(h) { P().go(h); }
  function app() { return P().appEl(); }
  function chip(color) { return P().chip(color || { key: 'scheduled', name: 'Scheduled', label: 'Scheduled' }); }
  function longDate(ds) { return P().longDate(ds); }
  function greet() {
    var hr = new Date().getHours();
    return hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  }
  function shopName() {
    var b = boot();
    return (b && b.app && b.app.name) || 'Walker Electrical Services';
  }

  function sectionOf(page, parts) {
    page = page || 'home';
    parts = parts || [];
    if (page === 'home' || page === 'office' && (!parts[1] || parts[1] === 'dispatch')) return 'dispatch';
    if (page === 'office' && parts[1] === 'slips') return 'slips';
    if (page === 'office' && parts[1] === 'time') return 'time';
    if (page === 'office' && parts[1] === 'odds') return 'odds';
    if (page === 'office' && parts[1] === 'crew') return 'crew';
    if (page === 'tool' && parts[1] === 'odds') return 'odds';
    if (page === 'tool' && parts[1] === 'workorders') return 'dispatch';
    if (page === 'mod-time' || page === 'mod-timeoff' || page === 'mod-requests' || page === 'week' || page === 'log' || page === 'blk') return 'time';
    if (page.indexOf('mod-') === 0) return 'crew';
    return '';
  }

  function ensureChrome() {
    var top = document.getElementById('topbar');
    if (top && !document.getElementById('officeTopSwitch')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'officeTopSwitch';
      btn.textContent = 'Phone layout';
      btn.onclick = function () { setLayout('phone'); };
      var who = top.querySelector('.who');
      top.insertBefore(btn, who);
    }
    if (!document.getElementById('officeSide')) {
      var side = document.createElement('aside');
      side.id = 'officeSide';
      side.setAttribute('aria-label', 'Office');
      document.body.appendChild(side);
    }
  }

  function drawChrome(section) {
    ensureChrome();
    var side = document.getElementById('officeSide');
    if (!side) return;
    var slipsN = state.slips && state.slips.count ? state.slips.count : '';
    var oddsN = state.odds && state.odds.open ? state.odds.open.length : '';
    var reqN = (boot() && boot().timeOffPending) || (state.requests && state.requests.pendingCount) || '';
    function item(id, href, label, badge) {
      return '<a class="office-nav' + (section === id ? ' active' : '') + '" href="' + href + '" data-office="' + id + '">' +
        '<span>' + label + '</span>' + (badge ? '<span class="office-badge">' + esc(badge) + '</span>' : '') + '</a>';
    }
    side.innerHTML = '<div class="office-brand">Office</div>' +
      '<a id="officeNewWo" href="#tool/workorders/new">+ New Work Order</a>' +
      '<nav>' +
        item('dispatch', '#office', 'Work orders & calendar', '') +
        item('time', '#office/time', 'Time cards & time off', reqN) +
        item('slips', '#office/slips', 'Slips', slipsN) +
        item('odds', '#tool/odds', 'Odds and Ends', oddsN) +
        item('crew', '#office/crew', 'Crew & settings', '') +
      '</nav>' +
      '<div class="office-foot"><button type="button" id="officePhoneBtn">Phone layout</button></div>';
    var pb = document.getElementById('officePhoneBtn');
    if (pb) pb.onclick = function () { setLayout('phone'); };
  }

  function applyBody() {
    var on = officeOn();
    document.body.classList.toggle('office', on);
    var tabs = document.getElementById('tabs');
    if (tabs && boot()) tabs.classList.toggle('hidden', on);
    var side = document.getElementById('officeSide');
    if (side) side.style.display = on ? 'flex' : 'none';
    var topBtn = document.getElementById('officeTopSwitch');
    if (topBtn) topBtn.style.display = on ? 'inline-flex' : 'none';
    if (on) ensureChrome();
  }

  function setLayout(mode) {
    if (!isMod()) return;
    setPref(mode === 'phone' ? 'phone' : 'office');
    applyBody();
    if (mode === 'phone') go('#home');
    else go('#office');
  }

  var resizeBound = false;
  function onBoot() {
    applyBody();
    if (!resizeBound) {
      resizeBound = true;
      window.addEventListener('resize', onResize);
    }
  }
  var resizeT = null;
  function onResize() {
    clearTimeout(resizeT);
    resizeT = setTimeout(function () {
      var was = document.body.classList.contains('office');
      applyBody();
      var now = document.body.classList.contains('office');
      if (was !== now && P() && boot()) P().route();
    }, 80);
  }

  function handleRoute(page, parts) {
    applyBody();
    if (!officeOn()) return false;
    var section = sectionOf(page, parts);
    drawChrome(section || 'dispatch');
    if (page === 'home') {
      go('#office');
      return true;
    }
    if (page === 'office' && (!parts[1] || parts[1] === 'dispatch')) {
      renderDispatch();
      return true;
    }
    if (page === 'office' && parts[1] === 'slips') { renderSlips(); return true; }
    if (page === 'office' && parts[1] === 'time') { renderTimeHub(parts[2]); return true; }
    if (page === 'office' && parts[1] === 'odds') { go('#tool/odds'); return true; }
    if (page === 'office' && parts[1] === 'crew') { renderCrew(); return true; }
    return false;
  }

  function jobEvents(j) {
    return (j && j.ok && j.events) ? j.events : [];
  }

  function loadMonthJobs(ym) {
    var first = monthStart(ym);
    var start = addDays(first, -parseDs(first).getDay());
    var days = [];
    for (var i = 0; i < 42; i++) days.push(addDays(start, i));
    return Promise.all(days.map(function (ds) {
      if (state.jobsByDay[ds]) return Promise.resolve();
      return call('apiJobs', ds).then(function (j) { state.jobsByDay[ds] = j; }).catch(function () {
        state.jobsByDay[ds] = { ok: false, events: [], date: ds };
      });
    }));
  }

  function woInputFrom(w, date) {
    return {
      customer: w.customer, address: w.address, contactName: w.contactName, contactPhone: w.contactPhone,
      description: w.description, date: date, start: w.start, end: w.end, notes: w.notes, techs: w.techs || []
    };
  }

  function rescheduleWorkOrder(woId, date) {
    return call('apiWorkOrder', woId).then(function (r) {
      var w = r.workOrder;
      if (!w) throw new Error('Work order not found.');
      return call('apiUpdateWorkOrder', w.id, woInputFrom(w, date));
    });
  }

  function findWorkOrderForEvent(eventId) {
    var hit = null;
    (state.workOrders || []).forEach(function (w) {
      if (w.eventId && w.eventId === eventId) hit = w;
    });
    if (hit) return Promise.resolve(hit);
    return call('apiJobDetail', eventId, state.day || today()).then(function (d) {
      return d && d.workOrder ? d.workOrder : null;
    });
  }

  function renderDispatch() {
    var b = boot();
    if (!state.month) state.month = today().slice(0, 7);
    if (!state.day) state.day = today();
    app().innerHTML = '<div id="officeDispatch"><div class="loading">Loading office view&#x2026;</div></div>';
    Promise.all([
      call('apiJobs', today()).catch(function () { return { ok: false, events: [] }; }),
      call('apiSlipsNeeded').catch(function () { return { ok: false, events: [], count: 0 }; }),
      call('apiOddsList').catch(function () { return { open: [], verify: [], done: [] }; }),
      call('apiWorkOrders').catch(function () { return { upcoming: [], recent: [], techs: [] }; }),
      call('apiModUsers').catch(function () { return { users: [] }; }),
      call('apiModTimeOverview', '').catch(function () { return { people: [], week: { dates: [] } }; }),
      call('apiTimeOffList').catch(function () { return { pending: [], pendingCount: 0 }; })
    ]).then(function (res) {
      state.jobsByDay[today()] = res[0];
      state.slips = res[1];
      state.odds = res[2];
      state.workOrders = [].concat(res[3].upcoming || [], res[3].recent || []);
      state.users = res[4];
      state.time = res[5];
      state.requests = res[6];
      drawChrome('dispatch');
      return loadMonthJobs(state.month).then(function () { drawDispatch(); });
    }).catch(fail);
  }

  function crewTodayHtml() {
    var people = (state.time && state.time.people) || [];
    var todayDs = today();
    if (!people.length) return '<p class="muted">Crew hours show here once Everyone\'s time loads.</p>';
    return people.map(function (p) {
      var day = (p.days || []).filter(function (d) { return d.date === todayDs; })[0] || {};
      var hrs = day.dayType === 'Work' ? (Number(day.hours) || 0).toFixed(2) + ' hrs' : (day.dayType || 'No time yet');
      return '<div class="office-crewrow"><div><b>' + esc(p.name) + '</b><div class="muted small">' +
        esc(day.dayType ? (day.dayType === 'Work' ? 'Logged today' : day.dayType) : 'Nothing logged today') +
        '</div></div><div><b>' + esc(hrs) + '</b></div></div>';
    }).join('');
  }

  function glanceHtml() {
    var todayJobs = jobEvents(state.jobsByDay[today()]).filter(function (e) { return !e.isSlip; });
    var slips = state.slips && state.slips.ok ? (state.slips.count || (state.slips.events || []).length) : 0;
    var odds = state.odds && state.odds.open ? state.odds.open.length : 0;
    var crew = ((state.users && state.users.users) || []).filter(function (u) { return u.active; }).length;
    var pending = (state.requests && (state.requests.pendingCount || (state.requests.pending || []).length)) || 0;
    return '<div class="office-glance" id="officeGlance">' +
      '<div class="g"><span>Today\'s jobs</span><b>' + todayJobs.length + '</b></div>' +
      '<div class="g"><span>Slips needed</span><b>' + slips + '</b></div>' +
      '<div class="g"><span>Odds and Ends open</span><b>' + odds + '</b></div>' +
      '<div class="g"><span>Active crew</span><b>' + crew + '</b></div>' +
      '<div class="g"><span>Time-off waiting</span><b>' + pending + '</b></div>' +
      '</div>';
  }

  function todayJobsHtml() {
    var jobs = jobEvents(state.jobsByDay[today()]);
    if (!jobs.length) return '<p class="muted">No WES jobs on the calendar today.</p>';
    return jobs.map(function (e, i) {
      return jobCard(e, today(), 'today-' + i);
    }).join('');
  }

  function jobCard(e, ds, key) {
    var color = e.color || { key: 'scheduled', name: 'Scheduled', label: 'Scheduled' };
    return '<div class="office-job" data-job="' + esc(e.id) + '" data-date="' + esc(ds) + '">' +
      '<div class="spread"><h3>' + esc(e.title) + '</h3>' + chip(color) + '</div>' +
      '<p class="muted small">' + esc(e.timeLabel || '') + (e.location ? ' &#183; ' + esc(e.location) : '') +
        (e.isSlip ? ' &#183; completed slip' : e.slipDone ? ' &#183; slip on file' : '') + '</p>' +
      '<div class="row">' +
        (e.navUrl ? '<a class="btn small" target="_blank" rel="noopener" href="' + esc(e.navUrl) + '">Navigate</a>' : '') +
        '<button type="button" class="btn small office-openjob" data-id="' + esc(e.id) + '" data-date="' + esc(ds) + '">View details</button>' +
      '</div></div>';
  }

  function monthGridHtml() {
    var ym = state.month;
    var first = monthStart(ym);
    var start = addDays(first, -parseDs(first).getDay());
    var html = DOW.map(function (d) { return '<div class="dow">' + d + '</div>'; }).join('');
    for (var i = 0; i < 42; i++) {
      var ds = addDays(start, i);
      var inMonth = ds.slice(0, 7) === ym;
      var jobs = jobEvents(state.jobsByDay[ds]);
      html += '<button type="button" class="office-day' + (inMonth ? '' : ' out') + (ds === today() ? ' today' : '') +
        (ds === state.day ? ' sel' : '') + '" data-date="' + ds + '">' +
        '<div class="dn">' + (+ds.slice(8)) + (jobs.length ? ' <span class="muted small">' + jobs.length + '</span>' : '') + '</div>' +
        jobs.slice(0, 3).map(function (e) {
          var key = (e.color && e.color.key) || 'scheduled';
          return '<span class="office-ev c-' + esc(key) + (e.isSlip ? ' slip' : '') + '" draggable="' + (!e.isSlip ? 'true' : 'false') +
            '" data-id="' + esc(e.id) + '" data-date="' + esc(ds) + '" title="' + esc(e.title) + '">' + esc(e.title) + '</span>';
        }).join('') +
        (jobs.length > 3 ? '<div class="muted small">+' + (jobs.length - 3) + ' more</div>' : '') +
        '</button>';
    }
    return html;
  }

  function dayPanelHtml() {
    var ds = state.day;
    var jobs = jobEvents(state.jobsByDay[ds]);
    return '<div class="card office-daypanel" id="officeDayPanel">' +
      '<div class="spread"><div><div class="muted small">SELECTED DAY</div><h2>' + esc(longDate(ds)) + '</h2></div>' +
      '<span class="chip">' + jobs.length + (jobs.length === 1 ? ' job' : ' jobs') + '</span></div>' +
      '<p><a class="btn primary" id="officeSchedDay" href="#tool/workorders/new">+ Schedule on this day</a></p>' +
      (jobs.length ? jobs.map(function (e, i) { return jobCard(e, ds, 'day-' + i); }).join('') : '<p class="muted">No WES jobs on this day.</p>') +
      '<p class="office-note">Drag a work-order job to another day to reschedule it. Only jobs this app created as work orders can move. Other calendar events stay put.</p>' +
      '</div>';
  }

  function drawDispatch() {
    var b = boot();
    var ym = state.month, p = ym.split('-');
    app().innerHTML = '<div id="officeDispatch">' +
      '<div class="office-greet"><div><h1>' + esc(greet()) + ', ' + esc(shopName()) + '</h1>' +
      '<p class="sub">' + esc(longDate(today())) + ' &#183; Work orders and calendar</p></div>' +
      '<a class="btn primary" href="#tool/workorders/new">+ New Work Order</a></div>' +
      '<div class="office-grid2">' +
        '<div class="card"><div class="card-head"><h3>Crew time today</h3><a class="btn small" href="#office/time">Time cards</a></div>' +
          crewTodayHtml() + '</div>' +
        '<div class="card"><div class="card-head"><h3>Shop at a glance</h3></div>' + glanceHtml() + '</div>' +
      '</div>' +
      '<div class="card"><div class="card-head"><h3>Today\'s jobs</h3><a href="#tool/workorders">Work order list</a></div>' +
        '<div id="officeTodayJobs">' + todayJobsHtml() + '</div></div>' +
      '<div class="card" id="officeCalCard">' +
        '<div class="office-calhead"><button type="button" class="btn small" id="officePrevMon">&#8249; Prev</button>' +
        '<h2 id="officeMonthLabel">' + esc(MONTHS[+p[1] - 1] + ' ' + p[0]) + '</h2>' +
        '<button type="button" class="btn small" id="officeNextMon">Next &#8250;</button>' +
        '<button type="button" class="btn small" id="officeThisMon">Today</button></div>' +
        '<div class="office-legend">' + chip({ key: 'scheduled', name: 'Scheduled', label: 'Scheduled' }) +
          chip({ key: 'tomato', name: 'Tomato', label: 'Slip needed' }) +
          chip({ key: 'basil', name: 'Basil', label: 'Basil' }) +
          chip({ key: 'grape', name: 'Grape', label: 'Return visit' }) +
          chip({ key: 'peacock', name: 'Peacock', label: 'Time off' }) + '</div>' +
        '<div class="office-month" id="officeMonth">' + monthGridHtml() + '</div>' +
      '</div>' +
      dayPanelHtml() +
      '</div>';
    wireDispatch();
  }

  function wireDispatch() {
    var prev = document.getElementById('officePrevMon');
    var next = document.getElementById('officeNextMon');
    var tod = document.getElementById('officeThisMon');
    if (prev) prev.onclick = function () { state.month = addMonths(state.month, -1); loadMonthJobs(state.month).then(drawDispatch); };
    if (next) next.onclick = function () { state.month = addMonths(state.month, 1); loadMonthJobs(state.month).then(drawDispatch); };
    if (tod) tod.onclick = function () { state.month = today().slice(0, 7); state.day = today(); loadMonthJobs(state.month).then(drawDispatch); };
    Array.prototype.forEach.call(document.querySelectorAll('.office-day'), function (btn) {
      btn.onclick = function (ev) {
        if (ev.target && ev.target.classList && ev.target.classList.contains('office-ev')) return;
        state.day = btn.getAttribute('data-date');
        drawDispatch();
      };
      btn.ondragover = function (ev) { ev.preventDefault(); btn.classList.add('drop'); };
      btn.ondragleave = function () { btn.classList.remove('drop'); };
      btn.ondrop = function (ev) {
        ev.preventDefault();
        btn.classList.remove('drop');
        var id = ev.dataTransfer.getData('text/plain');
        var from = ev.dataTransfer.getData('text/date');
        var to = btn.getAttribute('data-date');
        if (!id || !to || to === from) return;
        dropReschedule(id, from, to);
      };
    });
    Array.prototype.forEach.call(document.querySelectorAll('.office-ev'), function (el) {
      el.onclick = function (ev) {
        ev.stopPropagation();
        P().openJobRef(el.getAttribute('data-id'), el.getAttribute('data-date'));
      };
      el.ondragstart = function (ev) {
        ev.dataTransfer.setData('text/plain', el.getAttribute('data-id'));
        ev.dataTransfer.setData('text/date', el.getAttribute('data-date'));
      };
    });
    Array.prototype.forEach.call(document.querySelectorAll('.office-openjob'), function (b) {
      b.onclick = function () { P().openJobRef(b.getAttribute('data-id'), b.getAttribute('data-date')); };
    });
    var sched = document.getElementById('officeSchedDay');
    if (sched) sched.onclick = function (ev) {
      ev.preventDefault();
      go('#tool/workorders/new');
      setTimeout(function () {
        var d = document.getElementById('woDate');
        if (d && state.day) d.value = state.day;
      }, 50);
    };
  }

  function dropReschedule(eventId, from, to) {
    call('apiJobDetail', eventId, from).then(function (d) {
      if (!d || !d.workOrder || !d.workOrder.id) {
        toast('Only work orders this app created can be dragged to another day.', 4000);
        return;
      }
      if (!window.confirm('Move this work order to ' + longDate(to) + '?')) return;
      return rescheduleWorkOrder(d.workOrder.id, to).then(function () {
        toast('Work order moved. Calendar updated.', 4000);
        state.jobsByDay = {};
        state.day = to;
        state.month = to.slice(0, 7);
        renderDispatch();
      });
    }).catch(fail);
  }

  function renderSlips() {
    app().innerHTML = '<div id="officeSlips"><div class="loading">Loading slips&#x2026;</div></div>';
    var days = [];
    for (var i = 0; i < 14; i++) days.push(addDays(today(), -i));
    Promise.all([
      call('apiSlipsNeeded').catch(function (e) { return { ok: false, message: P().errMsg(e), events: [] }; }),
      call('apiOddsList').catch(function () { return { done: [] }; })
    ]).then(function (res) {
      state.slips = res[0];
      var oddsDone = (res[1].done || []).filter(function (o) { return o.slipId; });
      var chain = Promise.resolve([]);
      days.forEach(function (ds) {
        chain = chain.then(function (acc) {
          return call('apiJobs', ds).then(function (j) {
            jobEvents(j).forEach(function (e) {
              if (e.isSlip || e.slipDone) acc.push({ event: e, date: ds });
            });
            return acc;
          }).catch(function () { return acc; });
        });
      });
      return chain.then(function (doneJobs) {
        drawSlips(res[0], doneJobs, oddsDone);
      });
    }).catch(fail);
  }

  function drawSlips(needed, doneJobs, oddsDone) {
    var events = (needed && needed.ok && needed.events) || [];
    app().innerHTML = '<div id="officeSlips">' +
      '<h1>Slips</h1><p class="sub">Slips needed and completed slips already on the WES calendar. Slip text stays in the existing format.</p>' +
      '<div class="card" id="officeSlipsNeeded"><div class="card-head"><h3>Slips Needed</h3><span class="muted small">' +
        (needed && needed.ok ? (events.length + (events.length === 1 ? ' slip' : ' slips')) : '') + '</span></div>' +
        (!needed || !needed.ok ? '<p class="muted">' + esc((needed && needed.message) || 'Slips needed could not be loaded.') + '</p>'
          : !events.length ? '<p class="muted" id="officeSlipsEmpty">All caught up</p>'
          : events.map(function (e) {
            var sent = !!(e.slipDone || e.slipSent);
            return '<div class="line job' + (sent ? ' slipsent' : '') + '" role="button" tabindex="0" data-id="' + esc(e.id) + '" data-date="' + esc(e.date || '') + '">' +
              '<div class="l"><span class="t">' + esc(e.title) + '</span><span class="s">' + esc(e.date ? longDate(e.date) : '') +
              (sent ? ' &#183; Slip sent' : '') + '</span></div><span class="r">' + chip(e.calendarColor || e.color) + '</span></div>';
          }).join('')) +
        '<p class="muted small">Tomato jobs from the Slips Needed window. Open one to view it and make a slip with the existing form.</p></div>' +
      '<div class="card" id="officeSlipsDone"><div class="card-head"><h3>Completed slips</h3></div>' +
        (doneJobs.length ? doneJobs.map(function (x) {
          var e = x.event;
          return '<div class="line job" role="button" tabindex="0" data-id="' + esc(e.id) + '" data-date="' + esc(x.date) + '">' +
            '<div class="l"><span class="t">' + esc(e.title) + '</span><span class="s">' + esc(longDate(x.date)) +
            (e.isSlip ? ' &#183; completed slip' : ' &#183; slip on file') + '</span></div><span class="r">' + chip(e.color) + '</span></div>';
        }).join('') : '<p class="muted">No completed slips in the last 14 days of calendar jobs.</p>') +
        (oddsDone.length ? '<h3>Odds and Ends slips</h3>' + oddsDone.map(function (o) {
          return '<a class="line" href="#tool/odds/' + esc(o.id) + '"><div class="l"><span class="t">' + esc(o.title) + '</span>' +
            '<span class="s">Slip ' + esc(o.slipId) + (o.doneLabel ? ' &#183; ' + esc(o.doneLabel) : '') + '</span></div></a>';
        }).join('') : '') +
        '<p class="muted small">This app has no billed / unbilled slip flag, so completed slips are listed from the calendar and Odds and Ends.</p></div>' +
      '</div>';
    Array.prototype.forEach.call(document.querySelectorAll('#officeSlips .line.job'), function (row) {
      row.onclick = function () { P().openJobRef(row.getAttribute('data-id'), row.getAttribute('data-date')); };
    });
  }

  function renderTimeHub(sub) {
    sub = sub || 'cards';
    app().innerHTML = '<div id="officeTime"><h1>Time cards &amp; time off</h1>' +
      '<div class="office-subnav">' +
        '<a href="#office/time" class="' + (sub === 'cards' ? 'on' : '') + '">Everyone\'s time</a>' +
        '<a href="#office/time/requests" class="' + (sub === 'requests' ? 'on' : '') + '">Time-off requests</a>' +
        '<a href="#office/time/allot" class="' + (sub === 'allot' ? 'on' : '') + '">Time-off allotments</a>' +
      '</div><div id="officeTimeBody"><div class="loading">Loading&#x2026;</div></div></div>';
    if (sub === 'requests') return drawTimeRequests();
    if (sub === 'allot') { go('#mod-timeoff'); return; }
    call('apiModTimeOverview', '').then(function (d) {
      state.time = d;
      var w = d.week;
      var head = '<tr><th>Name</th>' + w.dates.map(function (x) { return '<th>' + esc(x.dow.charAt(0)) + '<br>' + x.dayNum + '</th>'; }).join('') + '<th>Total</th></tr>';
      var rows = d.people.map(function (p) {
        return '<tr><td><a href="#week/' + esc(w.start) + '/' + encodeURIComponent(p.email) + '">' + esc(p.name) + '</a></td>' +
          p.days.map(function (x) {
            if (!x.dayType) return '<td class="muted">-</td>';
            var v = x.dayType === 'Work' ? String(x.hours) : x.dayType.charAt(0);
            return '<td><a href="#log/' + esc(x.date) + '/' + encodeURIComponent(p.email) + '">' + esc(v) + '</a></td>';
          }).join('') + '<td><b>' + p.totalHours + '</b></td></tr>';
      }).join('');
      document.getElementById('officeTimeBody').innerHTML =
        '<div class="card"><div class="card-head"><a class="btn small" href="#mod-time/' + esc(w.prev) + '">&#8249;</a><h3>' + esc(w.label) + '</h3>' +
        '<a class="btn small" href="#mod-time/' + esc(w.next) + '">&#8250;</a></div><div class="scroll"><table class="grid">' + head + rows + '</table></div>' +
        '<p class="muted small">Hours per day. S / V / H = Sick, Vacation, Holiday. Tap a person to open or fix their time with the existing screens.</p></div>' +
        '<p><a class="btn" href="#mod-time">Open the full Everyone\'s time screen</a></p>';
    }).catch(fail);
  }

  function drawTimeRequests() {
    call('apiTimeOffList').then(function (d) {
      state.requests = d;
      if (boot()) boot().timeOffPending = d.pendingCount || 0;
      drawChrome('time');
      var pending = d.pending || [], recent = d.recent || [];
      var html = '<div class="card" id="officeToffPending"><div class="card-head"><h3>Time off requests</h3><span class="muted small">' +
        (pending.length ? pending.length : 'None pending') + '</span></div>';
      if (!pending.length) html += '<p class="muted">No requests waiting.</p>';
      else html += pending.map(function (r) {
        return '<div class="card" data-toff-req="' + esc(r.id) + '"><div class="line"><div class="l"><span class="t">' +
          esc(r.first || r.name) + ' – ' + esc(r.type) + '</span><span class="s">' + esc(r.datesLabel) +
          (r.note ? ' · ' + esc(r.note) : '') + '</span></div></div>' +
          '<label class="field">Note (optional)</label><input type="text" id="officeToffNote-' + esc(r.id) + '" maxlength="300">' +
          '<div class="row" style="margin-top:8px"><button class="btn primary" data-toff-act="approve" data-toff-id="' + esc(r.id) + '">Approve</button>' +
          '<button class="btn" data-toff-act="deny" data-toff-id="' + esc(r.id) + '">Deny</button></div></div>';
      }).join('');
      html += '</div><div class="card"><h3>Recent decisions</h3>' +
        (recent.length ? recent.map(function (r) {
          return '<div class="line"><div class="l"><span class="t">' + esc(r.first || r.name) + ' – ' + esc(r.type) + '</span>' +
            '<span class="s">' + esc(r.datesLabel) + '</span></div><span class="r"><span class="chip">' + esc(r.status) + '</span></span></div>';
        }).join('') : '<p class="muted">None yet.</p>') +
        '<p class="muted small">Approving and denying uses the same time-off actions as the phone moderator screen.</p></div>';
      document.getElementById('officeTimeBody').innerHTML = html;
      Array.prototype.forEach.call(document.querySelectorAll('[data-toff-act]'), function (b) {
        b.onclick = function () {
          var id = b.getAttribute('data-toff-id'), act = b.getAttribute('data-toff-act');
          var noteEl = document.getElementById('officeToffNote-' + id);
          var note = noteEl ? noteEl.value : '';
          if (!window.confirm((act === 'approve' ? 'Approve' : 'Deny') + ' this request?')) return;
          b.disabled = true;
          call('apiTimeOffDecide', id, act, note).then(function () {
            toast(act === 'approve' ? 'Approved.' : 'Denied.');
            drawTimeRequests();
          }).catch(function (err) { b.disabled = false; fail(err); });
        };
      });
    }).catch(fail);
  }

  function renderCrew() {
    app().innerHTML = '<div id="officeCrew"><div class="loading">Loading crew&#x2026;</div></div>';
    Promise.all([
      call('apiModUsers').catch(function () { return { users: [] }; }),
      call('apiModModerators').catch(function () { return { moderators: [], canEdit: false }; })
    ]).then(function (res) {
      var users = res[0].users || [];
      var mods = res[1];
      app().innerHTML = '<div id="officeCrew"><h1>Crew &amp; settings</h1>' +
        '<p class="sub">Users, invites, moderators, reminders, points and rewards. Same permission rules as the phone app.</p>' +
        '<div class="office-subnav">' +
          '<a href="#mod-users">Users and invites</a>' +
          '<a href="#mod-mods">Moderators</a>' +
          '<a href="#mod-settings">Settings and reminders</a>' +
          '<a href="#mod-points">Points</a>' +
          '<a href="#mod-rewards">Rewards and point rules</a>' +
        '</div>' +
        '<div class="card" id="officeCrewUsers"><div class="card-head"><h3>Crew</h3><a class="btn small" href="#mod-users">Invite / edit</a></div>' +
          users.map(function (u) {
            return '<a class="line" href="#mod-user/' + encodeURIComponent(u.email) + '"><div class="l"><span class="t">' + esc(u.name) +
              (u.isModerator ? ' <span class="muted small">(moderator)</span>' : '') + '</span><span class="s">' + esc(u.email) +
              '</span></div><span class="r"><span class="chip' + (u.active ? ' solid' : '') + '">' + (u.active ? 'Active' : 'Off') + '</span></span></a>';
          }).join('') + '</div>' +
        '<div class="card" id="officeCrewMods"><h3>Moderators</h3>' +
          (mods.moderators || []).map(function (m) {
            return '<div class="line"><div class="l"><span class="t">' + esc(m.name) + '</span><span class="s">' + esc(m.email) + '</span></div>' +
              '<span class="r">' + (m.owner ? '<span class="chip solid">Owner</span>' : '<span class="chip">Moderator</span>') + '</span></div>';
          }).join('') +
          '<p class="muted small">' + (mods.canEdit ? 'Only you can change who is a moderator.' : 'Only Doug can change who is a moderator.') +
          ' Open Moderators to add or remove someone.</p>' +
          '<a class="btn" href="#mod-mods">Open Moderators</a></div>' +
        '</div>';
    }).catch(fail);
  }

  window.WES_OFFICE = {
    onBoot: onBoot,
    handleRoute: handleRoute,
    officeOn: officeOn,
    canOfferSwitch: canOfferSwitch,
    setLayout: setLayout,
    WIDE: WIDE
  };
})();
