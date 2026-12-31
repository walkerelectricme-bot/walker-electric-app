/* Browser harness: seed a stale phone cache and a delayed Apps Script mock. */
(function () {
  'use strict';
  var KEY = 'testharnesskey_abcdefghijklmnop';
  try { localStorage.setItem('wes1.key', KEY); } catch (e) {}

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function todayDs() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  var TODAY = todayDs();
  var STALE = Date.now() - 10 * 60 * 1000;
  window.WES_HARNESS_DELAY_MS = 700;
  window.WES_HARNESS_LOG = [];

  function jobs(title) {
    return {
      ok: true, date: TODAY, dateLabel: 'Today',
      events: [{ id: 'job1', title: title, timeLabel: '8:00 AM – 10:00 AM', location: 'Fryeburg',
        color: { key: 'basil', name: 'Basil', label: 'Scheduled' }, isSlip: false }]
    };
  }
  function boot() {
    return {
      user: { email: 'doug@example.com', name: 'Doug Walker', role: 'tech', isModerator: false, tier: 'A' },
      today: TODAY, nowHm: '08:00',
      generatorMode: 'inapp', vehiclesMode: 'on', customersMode: 'off', materialsPicker: 'off',
      genEditMode: 'off', isOwner: true, timeOffMode: 'on', timeOffPending: 0,
      slipsNeededMode: 'on', receiptsMode: 'on', toolsOrder: ['odds', 'receipt', 'customers', 'generators'],
      usageMode: 'on', gameScoresMode: 'off',
      app: { name: 'Walker Electric', version: 'server', generatorAppUrl: '#' },
      dayTypes: ['Work', 'Sick', 'Vacation', 'Holiday']
    };
  }
  function time() {
    return {
      email: 'doug@example.com', year: Number(TODAY.slice(0, 4)), from: TODAY.slice(0, 4) + '-01-01',
      offDayHours: 8,
      allotment: { sick: { total: 5, source: 't' }, vacation: { total: 10, source: 't' }, holiday: { total: 8, source: 't' } },
      entries: []
    };
  }
  function gen(ver, name) {
    return {
      version: ver, today: TODAY,
      customers: {
        c1: { id: 'c1', name: name, active: true, town: 'Fryeburg' },
        c2: { id: 'c2', name: 'Oak Hill Farm', active: true, town: 'Lovell' }
      },
      generators: {
        g1: { id: 'g1', cid: 'c1', address: '1 Main St', serial: 'SN-77881' },
        g2: { id: 'g2', cid: 'c2', address: '9 Oak St', serial: 'SN-22001' }
      },
      loops: [{ id: 'L1', name: 'Friday loop', active: true, stops: [{ key: 's1', gid: 'g1' }, { key: 's2', gid: 'g2' }] }],
      history: {}, done: {}
    };
  }

  var mem = { kv: {}, outbox: {}, problems: {}, slips: {}, receipts: {} };
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  mem.kv.meta = { deviceId: 'harness', seq: 0, lastSync: STALE, lastFull: STALE, owner: '' };
  mem.kv.boot = boot();
  mem.kv.time = time();
  mem.kv.jobs = { at: STALE, from: TODAY, to: TODAY, days: {} };
  mem.kv.jobs.days[TODAY] = jobs('Cached morning job');
  mem.kv.slipsNeeded = { at: STALE, data: { ok: true, enabled: true, events: [{ id: 's1', title: 'Cached slip job', date: TODAY, color: { key: 'tomato', name: 'Tomato' } }], count: 1 } };
  mem.kv.gen = { at: STALE, data: gen('v1', 'Cached generator customer') };
  mem.kv.points = { at: STALE, data: { enabled: false } };

  window.WES_TEST_STORE = {
    open: function () { return Promise.resolve(this); },
    get: function (store, key) { return Promise.resolve(clone(mem[store][key])); },
    put: function (store, value, key) {
      var k = key === undefined ? value.cid : key;
      mem[store][k] = clone(value);
      return Promise.resolve(k);
    },
    del: function (store, key) { delete mem[store][key]; return Promise.resolve(); },
    all: function (store) {
      var d = mem[store], vals = Object.keys(d).map(function (k) { return clone(d[k]); });
      return Promise.resolve(vals);
    },
    clear: function (store) { mem[store] = {}; return Promise.resolve(); }
  };

  function later(v) {
    var ms = window.WES_HARNESS_DELAY_MS;
    return new Promise(function (resolve) { setTimeout(function () { resolve(v); }, ms); });
  }

  window.WES_TEST_REMOTE = {
    call: function (fn, args) {
      window.WES_HARNESS_LOG.push({ fn: fn, t: Date.now() });
      if (fn === 'apiJobs') return later(jobs('Fresh afternoon job'));
      if (fn === 'apiSlipsNeeded') return later({ ok: true, enabled: true, events: [{ id: 's2', title: 'Fresh slip job', date: TODAY, color: { key: 'tomato', name: 'Tomato' } }], count: 1 });
      if (fn === 'apiWeekStrip') {
        return later({
          label: 'This week', start: TODAY, prev: TODAY, next: TODAY, isCurrent: true, calendarOk: true,
          days: [0, 1, 2, 3, 4, 5, 6].map(function (i) {
            return { date: TODAY, dow: 'Day', dayNum: i + 1, label: TODAY, isToday: i === 0, isFuture: false, hours: 0, dayType: '', open: false, jobCount: i === 0 ? 1 : 0 };
          })
        });
      }
      if (fn === 'apiGenSnapshot') return later(gen('v2', 'Fresh generator customer'));
      if (fn === 'apiSync') return later({ results: [], time: time() });
      if (fn === 'apiOfflineSnapshot') return later({ boot: boot(), time: time(), jobs: mem.kv.jobs, slipsNeeded: mem.kv.slipsNeeded.data, gen: gen('v2', 'Fresh generator customer') });
      if (fn === 'apiPoints') return later({ enabled: false });
      if (fn === 'apiTimeOffMine') return later({ mode: 'on', year: Number(TODAY.slice(0, 4)), used: { sick: 0, vacation: 0 }, requests: [] });
      if (fn === 'apiBootstrap') return later(boot());
      if (fn === 'apiOddsList') return later({ open: [{ id: 'odd1', title: 'Shop lights', status: 'Open', description: 'Replace shop lights', addedLabel: TODAY, priority: 'Any time' }], verify: [], done: [], techs: [] });
      if (fn === 'apiWorkOrders') return later({ upcoming: [], recent: [], techs: [] });
      if (fn === 'apiWorkOrderSuggest') return later({ jobs: [{ name: 'Oak Hill Farm', address: '9 Oak St, Lovell ME', contactName: 'Oak Hill Farm', phone: '207-555-0199' }] });
      return later({ ok: true });
    }
  };
})();
