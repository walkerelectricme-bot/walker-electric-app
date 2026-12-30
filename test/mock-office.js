/* Browser harness: moderator office view with mock Walker Electric data. No real customer data. */
(function () {
  'use strict';
  var KEY = 'testharnesskey_abcdefghijklmnop';
  try { localStorage.setItem('wes1.key', KEY); } catch (e) {}

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dsOf(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function todayDs() { return dsOf(new Date()); }
  function addDays(ds, n) {
    var p = ds.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
    d.setDate(d.getDate() + n);
    return dsOf(d);
  }
  var TODAY = todayDs();
  var TOMORROW = addDays(TODAY, 1);
  window.WES_HARNESS_LOG = [];
  window.WES_OFFICE_DATA = { workOrders: {} };

  var techs = [
    { email: 'doug@example.com', name: 'Doug Walker' },
    { email: 'jake@example.com', name: 'Jake Miller' },
    { email: 'sam@example.com', name: 'Sam Cole' }
  ];

  function wo(id, date, customer, eventId) {
    return {
      id: id, customer: customer, address: '10 Pine Rd, Fryeburg ME', contactName: customer, contactPhone: '207-555-0100',
      description: 'Replace a breaker and test the circuit.', notes: '', date: date, start: '08:30', end: '10:30',
      techs: ['jake@example.com'], techNames: ['Jake Miller'], createdBy: 'doug@example.com', createdAt: date,
      eventId: eventId, dateLabel: date, timeLabel: '8:30 AM', navUrl: ''
    };
  }
  window.WES_OFFICE_DATA.workOrders.WO1 = wo('WO1', TODAY, 'Harbor View Cottage', 'job-today-1');
  window.WES_OFFICE_DATA.workOrders.WO2 = wo('WO2', TOMORROW, 'White Mountain Hardware', 'job-tom-1');

  function jobsFor(ds) {
    var events = [];
    if (ds === TODAY) {
      events.push({
        id: 'job-today-1', title: 'Harbor View Cottage — 20A GFCI', timeLabel: '8:30 AM', location: 'Fryeburg',
        color: { key: 'scheduled', name: 'Scheduled', label: 'Scheduled' }, isSlip: false, date: ds, navUrl: ''
      });
      events.push({
        id: 'job-today-2', title: 'White Mountain Hardware', timeLabel: 'All day', location: 'Fryeburg',
        color: { key: 'basil', name: 'Basil', label: 'Billed' }, isSlip: false, date: ds
      });
    }
    if (ds === TOMORROW) {
      events.push({
        id: 'job-tom-1', title: 'White Mountain Hardware — loading bay lighting and circuit check', timeLabel: '7:30 AM', location: 'Fryeburg',
        color: { key: 'scheduled', name: 'Scheduled', label: 'Scheduled' }, isSlip: false, date: ds
      });
    }
    if (ds === addDays(TODAY, -1)) {
      events.push({
        id: 'slip-1', title: 'SLIP: B. & K. Morrison', timeLabel: 'All day', location: 'Fryeburg',
        color: { key: 'banana', name: 'Banana', label: 'Slip Complete' }, isSlip: true, slipDone: true, date: ds
      });
    }
    return { ok: true, date: ds, dateLabel: ds, events: events };
  }

  function boot() {
    return {
      user: { email: 'doug@example.com', name: 'Doug Walker', role: 'mod', isModerator: true, tier: 'Master' },
      today: TODAY, nowHm: '08:00',
      generatorMode: 'inapp', vehiclesMode: 'on', customersMode: 'off', materialsPicker: 'off',
      genEditMode: 'off', isOwner: true, timeOffMode: 'on', timeOffPending: 1,
      slipsNeededMode: 'on', receiptsMode: 'on', toolsOrder: ['odds', 'receipt', 'workorders', 'generators'],
      usageMode: 'on', gameScoresMode: 'off',
      app: { name: 'Walker Electrical Services', version: 'server', generatorAppUrl: '#' },
      dayTypes: ['Work', 'Sick', 'Vacation', 'Holiday'],
      tiers: ['Helper', 'Licensed', 'Master'],
      timeCard: {
        today: TODAY, todayHours: 0, todayDayType: '', todayBlocks: [], openBlock: null,
        week: { start: TODAY, days: [] }
      }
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

  var mem = { kv: {}, outbox: {}, problems: {}, slips: {}, receipts: {} };
  function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
  mem.kv.meta = { deviceId: 'office-harness', seq: 0, lastSync: Date.now(), lastFull: Date.now(), owner: '' };
  mem.kv.boot = boot();
  mem.kv.time = time();
  mem.kv.jobs = { at: Date.now(), from: addDays(TODAY, -7), to: addDays(TODAY, 14), days: {} };
  mem.kv.jobs.days[TODAY] = jobsFor(TODAY);
  mem.kv.slipsNeeded = { at: Date.now(), data: { ok: true, enabled: true, events: [{ id: 'need-1', title: 'Morrison garage slip needed', date: addDays(TODAY, -1), color: { key: 'tomato', name: 'Tomato', label: 'Slip needed' } }], count: 1 } };
  mem.kv.points = { at: Date.now(), data: { enabled: false } };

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

  function later(v) { return Promise.resolve(v); }

  window.WES_TEST_REMOTE = {
    call: function (fn, args) {
      window.WES_HARNESS_LOG.push({ fn: fn, args: args, t: Date.now() });
      if (fn === 'apiBootstrap') return later(boot());
      if (fn === 'apiJobs') return later(jobsFor(args[0] || TODAY));
      if (fn === 'apiSlipsNeeded') return later(mem.kv.slipsNeeded.data);
      if (fn === 'apiWeekStrip') {
        return later({
          label: 'This week', start: TODAY, prev: TODAY, next: TODAY, isCurrent: true, calendarOk: true,
          days: [0, 1, 2, 3, 4, 5, 6].map(function (i) {
            var ds = addDays(TODAY, i);
            return { date: ds, dow: 'Day', dayNum: +ds.slice(8), label: ds, isToday: i === 0, isFuture: i > 0, hours: 0, dayType: '', open: false, jobCount: jobsFor(ds).events.length };
          })
        });
      }
      if (fn === 'apiOddsList') {
        return later({
          open: [{ id: 'odd-1', title: 'Shop lights any time', status: 'Open', description: 'Replace shop fluorescents', address: '', addedLabel: TODAY, priority: 'Any time' }],
          verify: [], done: [{ id: 'odd-done', title: 'Old porch light', status: 'Done', slipId: 'SLIP9', doneLabel: TODAY }],
          techs: techs
        });
      }
      if (fn === 'apiOdd') {
        return later({ odd: { id: args[0], title: 'Shop lights any time', status: 'Open', description: 'Replace shop fluorescents', canEdit: true, priority: 'Any time', addedLabel: TODAY }, techs: techs });
      }
      if (fn === 'apiWorkOrderSuggest') {
        return later({ jobs: [
          { name: 'Harbor View Cottage', address: '10 Pine Rd, Fryeburg ME', contactName: 'Harbor View Cottage', phone: '207-555-0100', source: 'workorder' },
          { name: 'White Mountain Hardware', address: '22 Main St, Fryeburg ME', contactName: 'Pat Lee', phone: '207-555-0142', source: 'customer' }
        ] });
      }
      if (fn === 'apiWorkOrders') {
        var all = Object.keys(window.WES_OFFICE_DATA.workOrders).map(function (k) { return window.WES_OFFICE_DATA.workOrders[k]; });
        return later({ upcoming: all.filter(function (w) { return w.date >= TODAY; }), recent: all.filter(function (w) { return w.date < TODAY; }), techs: techs });
      }
      if (fn === 'apiWorkOrder') {
        var w = window.WES_OFFICE_DATA.workOrders[args[0]];
        return later({ workOrder: w, techs: techs });
      }
      if (fn === 'apiUpdateWorkOrder') {
        var cur = window.WES_OFFICE_DATA.workOrders[args[0]];
        var input = args[1] || {};
        if (cur) {
          cur.date = input.date || cur.date;
          cur.customer = input.customer || cur.customer;
        }
        return later({ workOrder: cur });
      }
      if (fn === 'apiCreateWorkOrder') {
        var created = wo('WO3', (args[0] && args[0].date) || TODAY, (args[0] && args[0].customer) || 'New customer', 'job-new');
        window.WES_OFFICE_DATA.workOrders.WO3 = created;
        return later({ workOrder: created });
      }
      if (fn === 'apiJobDetail') {
        var id = args[0], date = args[1] || TODAY;
        var found = null;
        Object.keys(window.WES_OFFICE_DATA.workOrders).forEach(function (k) {
          if (window.WES_OFFICE_DATA.workOrders[k].eventId === id) found = window.WES_OFFICE_DATA.workOrders[k];
        });
        var ev = (jobsFor(date).events.filter(function (e) { return e.id === id; })[0]) || { id: id, title: 'Job', date: date, timeLabel: '', color: { key: 'scheduled', name: 'Scheduled', label: 'Scheduled' } };
        return later({
          event: ev, description: found ? found.description : 'Calendar job', isSlip: !!ev.isSlip,
          slipOnFile: ev.isSlip ? 'Work performed: replaced GFCI.\nMaterials: 20A GFCI.' : '',
          workOrder: found ? { id: found.id, techNames: found.techNames } : null,
          finish: { linked: [], suggested: [], customerGuess: ev.title }, photos: []
        });
      }
      if (fn === 'apiModUsers') {
        return later({
          appUrlSet: true,
          users: [
            { email: 'doug@example.com', name: 'Doug Walker', active: true, isModerator: true, tier: 'Master', status: 'Active', loggedToday: true },
            { email: 'jake@example.com', name: 'Jake Miller', active: true, isModerator: false, tier: 'Licensed', status: 'Active', loggedToday: true },
            { email: 'sam@example.com', name: 'Sam Cole', active: true, isModerator: false, tier: 'Helper', status: 'Active', loggedToday: false }
          ]
        });
      }
      if (fn === 'apiModTimeOverview') {
        return later({
          week: {
            label: 'This week', start: TODAY, prev: addDays(TODAY, -7), next: addDays(TODAY, 7),
            dates: [0, 1, 2, 3, 4, 5, 6].map(function (i) { var ds = addDays(TODAY, i); return { date: ds, dow: 'Day', dayNum: +ds.slice(8), isToday: i === 0 }; })
          },
          people: [
            { email: 'doug@example.com', name: 'Doug Walker', totalHours: 0, days: [{ date: TODAY, dayType: '', hours: 0 }] },
            { email: 'jake@example.com', name: 'Jake Miller', totalHours: 8, days: [{ date: TODAY, dayType: 'Work', hours: 8 }] },
            { email: 'sam@example.com', name: 'Sam Cole', totalHours: 0, days: [{ date: TODAY, dayType: '', hours: 0 }] }
          ],
          flagged: []
        });
      }
      if (fn === 'apiTimeOffList') {
        return later({
          mode: 'on', year: Number(TODAY.slice(0, 4)), pendingCount: 1,
          pending: [{ id: 'toff1', name: 'Jake Miller', first: 'Jake', type: 'Vacation', datesLabel: TOMORROW, note: 'Family day' }],
          recent: [], used: { people: [] }
        });
      }
      if (fn === 'apiTimeOffDecide') return later({ ok: true });
      if (fn === 'apiModModerators') {
        return later({
          canEdit: true, source: 'settings',
          moderators: [{ name: 'Doug Walker', email: 'doug@example.com', owner: true }],
          candidates: [], log: []
        });
      }
      if (fn === 'apiModSettings') return later({ settings: [{ key: 'REMINDER_ENABLED', value: 'Yes', note: 'Reminders' }], reminderTrigger: true });
      if (fn === 'apiModPoints') return later({ enabled: true, people: [{ name: 'Jake Miller', email: 'jake@example.com', balance: 4, lifetime: 10, streak: 2 }] });
      if (fn === 'apiModRewards') return later({ tiers: [], redemptions: [] });
      if (fn === 'apiSync') return later({ results: [], time: time() });
      if (fn === 'apiOfflineSnapshot') return later({ boot: boot(), time: time(), jobs: mem.kv.jobs, slipsNeeded: mem.kv.slipsNeeded.data });
      if (fn === 'apiPoints') return later({ enabled: false });
      if (fn === 'apiTimeCard') return later(boot().timeCard);
      if (fn === 'apiTimeOffMine') return later({ mode: 'on', year: Number(TODAY.slice(0, 4)), used: { sick: 0, vacation: 0 }, requests: [] });
      return later({ ok: true });
    }
  };
})();
