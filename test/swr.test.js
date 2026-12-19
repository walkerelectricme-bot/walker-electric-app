/**
 * v1.9.6 stale-while-revalidate: a cached Home / Generators read returns at once;
 * a delayed server refresh updates the copy; offline / errors keep the copy.
 * Run: node test/swr.test.js
 */
'use strict';

var WesStore = require('../js/store.js');
var WesEngine = require('../js/engine.js');

var KEY = 'testkey_abcdefghijklmnopqrstuvwx';
var passed = 0, failed = 0;

function assert(cond, msg) {
  if (cond) { passed++; console.log('  ok  ' + msg); }
  else { failed++; console.log('  FAIL  ' + msg); }
}

function delay(ms, v) {
  return new Promise(function (resolve) { setTimeout(function () { resolve(v); }, ms); });
}

function todayDs(d) {
  d = d || new Date();
  function p(n) { return (n < 10 ? '0' : '') + n; }
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

function jobsPayload(title) {
  var ds = todayDs();
  return {
    ok: true, date: ds, dateLabel: 'Today',
    events: [{ id: 'e1', title: title, timeLabel: '8:00 AM', location: 'Fryeburg', color: { key: 'basil', name: 'Basil' } }]
  };
}

function timePayload() {
  var ds = todayDs();
  return {
    email: 'doug@example.com', year: Number(ds.slice(0, 4)), from: ds.slice(0, 4) + '-01-01',
    offDayHours: 8,
    allotment: { sick: { total: 5, source: 't' }, vacation: { total: 10, source: 't' }, holiday: { total: 8, source: 't' } },
    entries: []
  };
}

function bootPayload() {
  return {
    user: { email: 'doug@example.com', name: 'Doug Walker', role: 'tech', isModerator: false, tier: '' },
    today: todayDs(),
    generatorMode: 'inapp',
    vehiclesMode: 'off', customersMode: 'off', materialsPicker: 'off', genEditMode: 'off',
    isOwner: false, timeOffMode: 'on', timeOffPending: 0, slipsNeededMode: 'on', receiptsMode: 'off',
    toolsOrder: [], usageMode: 'on',
    app: { name: 'WES', version: 'server' },
    dayTypes: ['Work', 'Sick', 'Vacation', 'Holiday']
  };
}

function genPayload(version, name) {
  return {
    version: version, today: todayDs(),
    customers: { c1: { id: 'c1', name: name, active: true } },
    generators: { g1: { id: 'g1', cid: 'c1', address: '1 Main' } },
    loops: [{ id: 'L1', name: 'Loop', active: true, stops: [{ key: 's1', gid: 'g1' }] }],
    history: {}, done: {}
  };
}

function makeRemote(script) {
  var calls = [];
  return {
    calls: calls,
    call: function (fn, args) {
      calls.push({ fn: fn, args: args, at: Date.now() });
      var h = script[fn];
      if (!h) return Promise.reject(Object.assign(new Error('no handler ' + fn), { code: 'ERROR' }));
      return Promise.resolve().then(function () { return h(args, calls); });
    }
  };
}

function seedStore(store, extra) {
  extra = extra || {};
  var now = extra.now || Date.now();
  var staleAt = now - 10 * 60 * 1000;
  var ds = todayDs();
  return store.open().then(function () {
    return Promise.all([
      store.put('kv', { deviceId: 'dev1', seq: 0, lastSync: staleAt, lastFull: staleAt, owner: WesEngine.hash(KEY) }, 'meta'),
      store.put('kv', bootPayload(), 'boot'),
      store.put('kv', timePayload(), 'time'),
      store.put('kv', { at: staleAt, from: ds, to: ds, days: (function () { var d = {}; d[ds] = jobsPayload('Cached job'); return d; })() }, 'jobs'),
      store.put('kv', { at: staleAt, data: { ok: true, enabled: true, events: [], count: 0 } }, 'slipsNeeded'),
      store.put('kv', { at: staleAt, data: genPayload('v1', 'Cached customer') }, 'gen')
    ]);
  });
}

function makeEngine(store, remote, online) {
  return new WesEngine.Engine({
    store: store,
    remote: remote,
    version: 'v1.9.7',
    isOnline: function () { return online !== false; }
  });
}

async function run() {
  console.log('SWR jobs: cached copy returns before the delayed server');
  {
    var store = new WesStore.MemoryStore();
    await seedStore(store);
    var remote = makeRemote({
      apiJobs: function () { return delay(250, jobsPayload('Fresh job')); },
      apiSync: function () { return { results: [], time: timePayload() }; },
      apiOfflineSnapshot: function () { return {}; }
    });
    var eng = makeEngine(store, remote, true);
    await eng.init();
    await eng.setKey(KEY);
    var freshP = new Promise(function (resolve) {
      var t = setTimeout(function () { resolve(null); }, 800);
      eng.onFresh(function (ev) {
        if (ev.fn === 'apiJobs' && ev.data && !ev.refreshing) { clearTimeout(t); resolve(ev); }
      });
    });
    var t0 = Date.now();
    var first = await eng.handle('apiJobs', [KEY, todayDs()]);
    var elapsed = Date.now() - t0;
    assert(first.events[0].title === 'Cached job', 'first paint is the cached job');
    assert(elapsed < 120, 'cached jobs returned in ' + elapsed + ' ms (not waiting on the 250 ms server)');
    var fresh = await freshP;
    assert(fresh && fresh.data.events[0].title === 'Fresh job', 'background refresh delivered the fresh job');
    var again = await eng.handle('apiJobs', [KEY, todayDs()]);
    assert(again.events[0].title === 'Fresh job', 'later read uses the refreshed copy');
  }

  console.log('SWR jobs: offline keeps the cached copy and does not call the server');
  {
    var store2 = new WesStore.MemoryStore();
    await seedStore(store2);
    var remote2 = makeRemote({
      apiJobs: function () { throw new Error('should not call'); }
    });
    var eng2 = makeEngine(store2, remote2, false);
    await eng2.init();
    await eng2.setKey(KEY);
    var off = await eng2.handle('apiJobs', [KEY, todayDs()]);
    assert(off.events[0].title === 'Cached job', 'offline read is the cached job');
    assert(remote2.calls.length === 0, 'offline read made no server call');
  }

  console.log('SWR jobs: a failed refresh keeps the cached copy');
  {
    var store3 = new WesStore.MemoryStore();
    await seedStore(store3);
    var remote3 = makeRemote({
      apiJobs: function () { return Promise.reject(Object.assign(new Error('No signal.'), { code: 'OFFLINE' })); }
    });
    var eng3 = makeEngine(store3, remote3, true);
    await eng3.init();
    await eng3.setKey(KEY);
    var kept = await eng3.handle('apiJobs', [KEY, todayDs()]);
    assert(kept.events[0].title === 'Cached job', 'failed refresh still returned the cache');
    await delay(50);
    var still = await eng3.handle('apiJobs', [KEY, todayDs()]);
    assert(still.events[0].title === 'Cached job', 'cache was not wiped after the failed refresh');
  }

  console.log('SWR jobs: no cache waits for the server');
  {
    var store4 = new WesStore.MemoryStore();
    await store4.open();
    await store4.put('kv', { deviceId: 'dev1', seq: 0, lastSync: 0, lastFull: 0, owner: '' }, 'meta');
    var remote4 = makeRemote({
      apiJobs: function () { return delay(80, jobsPayload('Only from server')); }
    });
    var eng4 = makeEngine(store4, remote4, true);
    await eng4.init();
    await eng4.setKey(KEY);
    var t1 = Date.now();
    var live = await eng4.handle('apiJobs', [KEY, todayDs()]);
    assert(live.events[0].title === 'Only from server', 'no-cache read waited for the server');
    assert(Date.now() - t1 >= 70, 'no-cache read actually waited');
  }

  console.log('SWR generators: cached copy returns before the delayed server');
  {
    var store5 = new WesStore.MemoryStore();
    await seedStore(store5);
    var remote5 = makeRemote({
      apiGenSnapshot: function () { return delay(250, genPayload('v2', 'Fresh customer')); }
    });
    var eng5 = makeEngine(store5, remote5, true);
    await eng5.init();
    await eng5.setKey(KEY);
    var gfreshP = new Promise(function (resolve) {
      var t = setTimeout(function () { resolve(null); }, 800);
      eng5.onFresh(function (ev) {
        if (ev.fn === 'apiGenSnapshot' && ev.data && !ev.refreshing) { clearTimeout(t); resolve(ev); }
      });
    });
    var t2 = Date.now();
    var g1 = await eng5.handle('apiGenSnapshot', [KEY, '']);
    assert(g1.customers.c1.name === 'Cached customer', 'generators first paint is the cached copy');
    assert(Date.now() - t2 < 120, 'cached generators returned without waiting on the server');
    var gfresh = await gfreshP;
    assert(gfresh && gfresh.data.customers.c1.name === 'Fresh customer', 'generator background refresh delivered the new copy');
  }

  console.log('SWR generators: offline keeps the cached copy');
  {
    var store6 = new WesStore.MemoryStore();
    await seedStore(store6);
    var remote6 = makeRemote({
      apiGenSnapshot: function () { throw new Error('should not call'); }
    });
    var eng6 = makeEngine(store6, remote6, false);
    await eng6.init();
    await eng6.setKey(KEY);
    var g2 = await eng6.handle('apiGenSnapshot', [KEY, '']);
    assert(g2.customers.c1.name === 'Cached customer', 'offline generators are the cached copy');
    assert(remote6.calls.length === 0, 'offline generators made no server call');
  }

  console.log('Time card: own card is built on the phone with no server wait');
  {
    var store7 = new WesStore.MemoryStore();
    await seedStore(store7);
    var remote7 = makeRemote({
      apiTimeCard: function () { return delay(300, { slow: true }); }
    });
    var eng7 = makeEngine(store7, remote7, true);
    await eng7.init();
    await eng7.setKey(KEY);
    var t3 = Date.now();
    var tc = await eng7.handle('apiTimeCard', [KEY, todayDs(), '']);
    assert(tc && tc.today === todayDs(), 'local time card returned');
    assert(Date.now() - t3 < 80, 'time card did not wait on the server');
    assert(remote7.calls.filter(function (c) { return c.fn === 'apiTimeCard'; }).length === 0, 'own time card made no apiTimeCard call');
  }

  console.log('Week strip: local cache paints without waiting on apiWeekStrip');
  {
    var store8 = new WesStore.MemoryStore();
    await seedStore(store8);
    var remote8 = makeRemote({
      apiWeekStrip: function () { return delay(250, { label: 'server week', days: [], isCurrent: true, calendarOk: true }); }
    });
    var eng8 = makeEngine(store8, remote8, true);
    await eng8.init();
    await eng8.setKey(KEY);
    var t4 = Date.now();
    var w = await eng8.handle('apiWeekStrip', [KEY, todayDs()]);
    assert(w && w.days && w.days.length === 7, 'local week strip has 7 days');
    assert(Date.now() - t4 < 120, 'week strip returned without waiting on the 250 ms server');
  }

  console.log('\n' + passed + ' passed, ' + failed + ' failed');
  if (failed) process.exit(1);
}

run().catch(function (e) {
  console.error(e);
  process.exit(1);
});
