/* Gavel & Lot — demo auction marketplace. Vanilla JS, hash routing, localStorage ("gl:"). */
(function () {
  'use strict';
  var G = window.GL_DATA;
  var NS = 'gl:';
  var MIN = 60000, HOUR = 3600000, DAY = 86400000;

  /* ---------- storage ---------- */
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(NS + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(NS + k, JSON.stringify(v)); } catch (e) { /* quota / private mode */ } },
    del: function (k) { try { localStorage.removeItem(NS + k); } catch (e) {} },
    clearAll: function () { try { Object.keys(localStorage).filter(function (k) { return k.indexOf(NS) === 0; }).forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {} }
  };

  // The catalogue is anchored to an epoch so timers survive reloads; it refreshes after 2h.
  var epoch = store.get('epoch', 0);
  if (!epoch || Date.now() - epoch > 2 * HOUR || Date.now() < epoch) {
    var hadEpoch = !!epoch;
    epoch = Date.now(); store.set('epoch', epoch); store.del('lots'); store.del('live');
    if (hadEpoch) {
      // lot state is gone, so drop each user's active bids (accounts, won lots, watches and registrations stay)
      Object.keys(store.get('users', {})).forEach(function (email) { var u = store.get('u:' + email, null); if (u) { u.bids = []; store.set('u:' + email, u); } });
      var refreshedNotice = true;
    }
  }
  var D = G.build(epoch);
  var houseById = {}, aucById = {}, lotById = {}, catBySlug = {};
  D.houses.forEach(function (h) { houseById[h.id] = h; });
  D.auctions.forEach(function (a) { aucById[a.id] = a; });
  D.lots.forEach(function (l) { lotById[l.id] = l; });
  D.categories.forEach(function (c) { catBySlug[c.slug] = c; });
  function lotsOf(a) { return a.lotIds.map(function (id) { return lotById[id]; }); }
  function auc(lot) { return aucById[lot.auctionId]; }
  function house(a) { return houseById[a.house]; }

  /* ---------- utils ---------- */
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(v) { return '\u00a3' + Math.round(v).toLocaleString('en-GB'); }
  function moneyP(v) { return '\u00a3' + (Math.round(v * 100) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtDate(t, opts) { return new Date(t).toLocaleDateString('en-GB', opts || { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); }
  function fmtTime(t) { return new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); }
  function fmtDT(t) { return fmtDate(t) + ', ' + fmtTime(t); }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function countdown(ms) {
    if (ms <= 0) return 'Closed';
    var s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    if (d > 0) return d + 'd ' + h + 'h ' + m + 'm';
    if (h > 0) return h + 'h ' + pad(m) + 'm ' + pad(sec) + 's';
    return m + 'm ' + pad(sec) + 's';
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function qs(obj) {
    var p = new URLSearchParams();
    Object.keys(obj).forEach(function (k) { if (obj[k] !== '' && obj[k] != null && obj[k] !== false) p.set(k, obj[k]); });
    var s = p.toString(); return s ? '?' + s : '';
  }
  function hashSum(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; }
  var simRand = Math.random;

  /* ---------- leader tab ---------- */
  // Only one open tab runs the simulation (competitor bids, closing lots, live room).
  var TAB_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);
  function isLeader() { var l = store.get('leader', null); return !!l && l.id === TAB_ID; }
  function heartbeat() {
    var l = store.get('leader', null), now = Date.now();
    if (!l || l.id === TAB_ID || now - l.ts > 5000) store.set('leader', { id: TAB_ID, ts: now });
  }
  heartbeat();
  setInterval(heartbeat, 2000);
  window.addEventListener('pagehide', function () { if (isLeader()) store.del('leader'); });

  /* ---------- users ---------- */
  var users = store.get('users', {});
  var session = store.get('session', null);
  var udCache = {}, seenNotifs = {};
  function markSeen() { var u = ud(); if (u) u.notifs.forEach(function (x) { seenNotifs[x.id] = 1; }); }
  markSeen();
  function me() { return session && users[session] ? users[session] : null; }
  // fresh=true re-reads storage first; use it before any mutation so other tabs' changes are not overwritten
  function ud(email, fresh) {
    email = email || session; if (!email) return null;
    if (fresh) delete udCache[email];
    if (!udCache[email]) udCache[email] = Object.assign({ watch: [], regs: {}, bids: [], won: [], notifs: [], searches: [], consigns: [] }, store.get('u:' + email, {}));
    return udCache[email];
  }
  function saveUd(email) { email = email || session; if (email && udCache[email]) store.set('u:' + email, udCache[email]); }
  function isUser(who) { return who && who.indexOf('c:') !== 0 && !!users[who]; }
  function bidderLabel(who) {
    if (!who) return '\u2014';
    if (who === session) return 'You';
    if (isUser(who)) return 'Bidder ' + (hashSum(who) % 9000 + 1000);
    return who.replace(/^c:/, '');
  }

  /* ---------- lot state ---------- */
  var LS = store.get('lots', {});
  function ls(lot) {
    var s = LS[lot.id];
    if (!s) s = LS[lot.id] = { cur: lot.baseCur, count: lot.baseCount, leader: lot.baseLeader, endsAt: lot.endsAt || null, closed: false, result: null, umax: {}, hist: [] };
    return s;
  }
  function saveLots() { store.set('lots', LS); }
  var LIVE = store.get('live', {});
  function live(a) {
    if (!LIVE[a.id]) LIVE[a.id] = { idx: a.liveStartIdx || 0, phase: 'open', cur: 0, asking: 0, leader: null, count: 0, feed: [] };
    return LIVE[a.id];
  }
  function saveLive() { store.set('live', LIVE); }

  function lastEnd(a) {
    var m = 0; lotsOf(a).forEach(function (l) { var s = LS[l.id]; m = Math.max(m, s ? s.endsAt : l.endsAt); }); return m;
  }
  function aStatus(a) {
    if (a.kind === 'past') return 'past';
    if (a.format === 'timed') return Date.now() > lastEnd(a) ? 'past' : 'open';
    if (a.kind === 'live') return live(a).idx >= a.lotIds.length ? 'past' : 'live';
    return 'upcoming';
  }
  // phase: open | live (being offered now) | closed
  function lotPhase(lot) {
    var a = auc(lot), st = aStatus(a);
    if (a.kind === 'past') return 'closed';
    if (a.format === 'timed') {
      var s = ls(lot);
      if (s.closed) return 'closed';
      if (Date.now() >= s.endsAt) { if (isLeader()) finalize(lot); return 'closed'; }
      return 'open';
    }
    if (a.kind === 'live') {
      var L = live(a);
      if (lot.index < L.idx || st === 'past') return 'closed';
      if (lot.index === L.idx) return 'live';
      return 'open';
    }
    return 'open';
  }
  function result(lot) {
    var s = LS[lot.id];
    if (s && s.result) return s.result;
    if (s && auc(lot).format === 'timed' && auc(lot).kind !== 'past') { // closed but not yet finalised by the leader tab
      var ok = s.count > 0 && s.cur >= lot.reserve;
      return { sold: ok, hammer: ok ? s.cur : 0, high: s.cur, bids: s.count, winner: s.leader };
    }
    return { sold: lot.sold, hammer: lot.sold ? lot.hammer : 0, bids: lot.pastBids, winner: null, base: true };
  }
  function closedAt(lot) {
    var a = auc(lot), s = LS[lot.id];
    if (s && s.result && s.result.at) return s.result.at;
    if (a.format === 'timed') return s ? s.endsAt : (lot.endsAt || a.startsAt + lot.index * MIN);
    return a.startsAt + lot.index * 2 * MIN;
  }
  function minNext(lot) { var s = ls(lot); return s.count === 0 ? lot.start : s.cur + G.inc(s.cur); }
  function premiumOf(lot) { return auc(lot).premium; }
  function invoice(hammer, bp) { var prem = Math.round(hammer * bp) / 100; var vat = Math.round(prem * 20) / 100; return { hammer: hammer, prem: prem, vat: vat, total: Math.round((hammer + prem + vat) * 100) / 100 }; }

  /* ---------- notifications & toasts ---------- */
  function toast(msg, opts) {
    opts = opts || {};
    var t = document.createElement('div');
    t.className = 'toast ' + (opts.kind || '');
    t.setAttribute('role', opts.kind === 'bad' ? 'alert' : 'status');
    t.innerHTML = '<span>' + esc(msg) + '</span>' + (opts.link ? ' <a href="' + esc(opts.link) + '">View</a>' : '') + '<button class="toast-x" aria-label="Dismiss">\u00d7</button>';
    var box = $('#toasts'); box.appendChild(t);
    while (box.children.length > 3) box.removeChild(box.firstChild);
    t.querySelector('.toast-x').onclick = function () { t.remove(); };
    setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 400); }, opts.ms || 5000);
  }
  function notify(email, msg, link, kind) {
    var u = ud(email, true); if (!u) return;
    u.notifs.unshift({ id: uid(), t: Date.now(), msg: msg, link: link || '', read: false, kind: kind || '' });
    u.notifs = u.notifs.slice(0, 60);
    saveUd(email);
    seenNotifs[u.notifs[0].id] = 1;
    if (email === session) { toast(msg, { link: link, kind: kind }); renderBell(); }
  }

  /* ---------- bidding engine ---------- */
  function trackBid(email, lot) { var u = ud(email, true); if (u.bids.indexOf(lot.id) < 0) { u.bids.unshift(lot.id); saveUd(email); } }

  function applyBid(lot, who, amt, note) {
    var s = ls(lot), prev = s.leader, a = auc(lot);
    s.cur = amt; s.leader = who; s.count++;
    s.hist.unshift({ t: Date.now(), who: who, amt: amt, note: note || '' });
    // proxy defence: the strongest other max bid that covers this amount (ties go to the earlier max)
    var best = null;
    Object.keys(s.umax).forEach(function (e) { if (e !== who && s.umax[e] >= amt && (!best || s.umax[e] > best[1])) best = [e, s.umax[e]]; });
    if (best) {
      var whoMax = isUser(who) ? Math.max(s.umax[who] || 0, amt) : amt;
      if (best[1] >= whoMax) {
        var price = best[1] === whoMax ? whoMax : Math.min(best[1], whoMax + G.inc(whoMax));
        s.cur = Math.max(s.cur, price); s.leader = best[0]; s.count++;
        s.hist.unshift({ t: Date.now(), who: best[0], amt: s.cur, note: 'max bid' });
        if (isUser(who)) notify(who, 'You\u2019ve been outbid on lot ' + lot.lotNo + ' by an existing maximum bid.', '#/lot/' + lot.id, 'bad');
        if (best[0] !== prev) notify(best[0], 'Your maximum bid is leading on lot ' + lot.lotNo + ' at ' + money(s.cur) + '.', '#/lot/' + lot.id);
        else if (best[0] === session) notify(best[0], 'Your maximum bid was used on lot ' + lot.lotNo + ': now ' + money(s.cur) + '.', '#/lot/' + lot.id);
      } else {
        var p2 = Math.min(whoMax, best[1] + G.inc(best[1]));
        if (p2 > s.cur) { s.cur = p2; s.count++; s.hist.unshift({ t: Date.now(), who: who, amt: p2, note: 'max bid' }); }
      }
    }
    if (prev && prev !== s.leader && prev !== who && isUser(prev)) {
      notify(prev, 'You\u2019ve been outbid on lot ' + lot.lotNo + ': ' + lot.title.slice(0, 48) + '\u2026 now ' + money(s.cur) + '.', '#/lot/' + lot.id, 'bad');
    }
    if (isUser(who)) s.lastUser = Date.now();
    // a maximum bid at or above the reserve takes the bid straight to the reserve
    if (isUser(s.leader) && lot.reserve > s.cur && (s.umax[s.leader] || 0) >= lot.reserve) {
      var rv = G.floorLadder(lot.reserve); if (rv < lot.reserve) rv += G.inc(rv);
      s.cur = Math.min(rv, s.umax[s.leader]);
      s.hist.unshift({ t: Date.now(), who: s.leader, amt: s.cur, note: 'max bid to reserve' });
    }
    s.hist = s.hist.slice(0, 40);
    // anti-sniping
    if (a.format === 'timed' && s.endsAt - Date.now() < 2 * MIN) {
      s.endsAt += 2 * MIN;
      s.hist.unshift({ t: Date.now(), who: '', amt: 0, note: 'Extended by 2 minutes (late bid)' });
    }
    saveLots();
  }

  function validateAmount(lot, amt) {
    if (!isFinite(amt) || amt <= 0) return 'Enter a bid amount in whole pounds.';
    var m = minNext(lot);
    if (amt < m) return 'The minimum bid is ' + money(m) + '.';
    if (amt % G.inc(amt) !== 0) {
      var lo = G.floorLadder(amt), hi = lo + G.inc(lo);
      return money(amt) + ' is not on the increment ladder. Try ' + (lo >= m ? money(lo) + ' or ' : '') + money(hi) + '.';
    }
    return null;
  }
  function bidGate(lot) {
    var a = auc(lot), ph = lotPhase(lot);
    if (ph === 'closed') return { ok: false, reason: 'closed', msg: 'Bidding on this lot has closed.' };
    if (ph === 'live') return { ok: false, reason: 'live', msg: 'This lot is being offered now: bid in the live room.' };
    if (!me()) return { ok: false, reason: 'login', msg: 'Log in to bid.' };
    if (!ud().regs[a.id]) return { ok: false, reason: 'register', msg: 'Register for this auction to bid.' };
    return { ok: true };
  }
  function syncLots() { LS = store.get('lots', {}); }
  function userBid(lot, amt, asMax) {
    syncLots();
    var g = bidGate(lot); if (!g.ok) return g;
    var s = ls(lot), email = session;
    if (s.leader === email) {
      var curMax = s.umax[email] || s.cur;
      if (amt <= curMax) return { ok: false, msg: 'You are already the highest bidder' + (s.umax[email] ? ' with a maximum of ' + money(curMax) : '') + '. Enter a higher amount to raise your maximum.' };
      if (amt % G.inc(amt) !== 0) return { ok: false, msg: validateAmount(lot, amt) || 'Invalid amount.' };
      s.umax[email] = amt; saveLots(); trackBid(email, lot);
      return { ok: true, msg: 'Your maximum bid is now ' + money(amt) + '. We\u2019ll bid for you up to this amount.' };
    }
    var err = validateAmount(lot, amt); if (err) return { ok: false, msg: err };
    s.umax[email] = Math.max(s.umax[email] || 0, amt);
    trackBid(email, lot);
    applyBid(lot, email, asMax ? minNext(lot) : amt, asMax ? 'max bid' : '');
    if (s.leader === email) return { ok: true, msg: 'You are the highest bidder at ' + money(s.cur) + (asMax ? ' (maximum ' + money(amt) + ')' : '') + '.' };
    return { ok: false, msg: 'Outbid immediately by an existing maximum bid. Current bid ' + money(s.cur) + '.' };
  }

  function finalize(lot) {
    var s = ls(lot); if (s.closed) return;
    s.closed = true;
    var sold = s.count > 0 && s.cur >= lot.reserve;
    s.result = { sold: sold, hammer: sold ? s.cur : 0, high: s.cur, bids: s.count, winner: s.leader, at: Math.min(Date.now(), s.endsAt || Date.now()) };
    var bidders = Object.keys(s.umax);
    if (s.leader && isUser(s.leader) && bidders.indexOf(s.leader) < 0) bidders.push(s.leader);
    bidders.forEach(function (e) {
      if (!users[e]) return;
      if (e === s.leader && sold) { addWon(e, lot, s.cur); notify(e, 'Congratulations, you won lot ' + lot.lotNo + ' for ' + money(s.cur) + '.', '#/account?tab=won', 'good'); }
      else if (e === s.leader) notify(e, 'Lot ' + lot.lotNo + ' closed unsold: the reserve was not met.', '#/lot/' + lot.id);
      else notify(e, 'Lot ' + lot.lotNo + ' has closed. You were not the winning bidder.', '#/lot/' + lot.id);
    });
    saveLots();
  }
  function addWon(email, lot, hammer) {
    var u = ud(email, true);
    if (u.won.some(function (w) { return w.lotId === lot.id; })) return;
    u.won.unshift({ lotId: lot.id, title: lot.title, hammer: hammer, bp: premiumOf(lot), at: Date.now(), auction: auc(lot).title, house: house(auc(lot)).name });
    saveUd(email);
  }

  var COMP_NAMES = function () { return 'Bidder ' + (1000 + Math.floor(simRand() * 9000)); };
  function competitorTick() {
    var now = Date.now(), changed = false, viewing = route.name === 'lot' ? route.id : null;
    D.auctions.forEach(function (a) {
      if (a.format !== 'timed' || a.kind === 'past') return;
      lotsOf(a).forEach(function (lot) {
        var s = LS[lot.id], ends = s ? s.endsAt : lot.endsAt;
        if (s && s.closed) return;
        if (now >= ends) { finalize(lot); changed = true; return; }
        var p = 0, left = ends - now;
        if (s && s.lastUser && now - s.lastUser < 5000) return; // give the user a moment before any counter-bid
        if (s && s.leader && isUser(s.leader)) p = 1 / 45;
        else if (left < 10 * MIN) p = 1 / 40;
        if (viewing === lot.id) p = Math.max(p, 1 / 40);
        if (!p || simRand() >= p) return;
        s = ls(lot);
        var nb = minNext(lot);
        if (nb > lot.ceiling && !(left < 5 * MIN && simRand() < 0.3)) return;
        applyBid(lot, 'c:' + COMP_NAMES(), nb);
        changed = true;
      });
    });
    return changed;
  }

  /* ---------- live auction engine ---------- */
  var liveTimer = null;
  function feed(L, text, kind) { L.feed.unshift({ t: Date.now(), text: text, kind: kind || '' }); L.feed = L.feed.slice(0, 80); }
  function liveLot(a) { var L = live(a); return lotById[a.lotIds[L.idx]]; }
  function liveCompBid(a, L, lot) {
    var src = simRand();
    var who = src < 0.45 ? 'Floor' : src < 0.85 ? 'Online \u00b7 Bidder ' + (1000 + Math.floor(simRand() * 9000)) : 'Telephone';
    L.cur = L.asking; L.leader = 'c:' + who; L.count++;
    feed(L, money(L.cur) + ' \u2014 ' + who, 'bid');
    L.asking = L.cur + G.inc(L.cur);
  }
  function liveUserBid(a, L, email, how) {
    L.cur = L.asking; L.leader = email; L.count++;
    feed(L, money(L.cur) + ' \u2014 ' + (email === session ? 'You (' + how + ')' : 'Online bidder'), 'you');
    L.asking = L.cur + G.inc(L.cur);
  }
  function liveStep(a) {
    var L = live(a);
    if (L.idx >= a.lotIds.length) return;
    var lot = liveLot(a), s = ls(lot);
    var comMax = 0, comWho = null;
    Object.keys(s.umax).forEach(function (e) { if (s.umax[e] > comMax) { comMax = s.umax[e]; comWho = e; } });
    var userWants = comWho && comWho !== L.leader && comMax >= L.asking;
    var compWants = L.asking <= lot.liveTarget && !(L.leader && L.leader.indexOf('c:') === 0 && simRand() < 0.15);
    switch (L.phase) {
      case 'open':
        L.cur = 0; L.leader = null; L.count = 0;
        L.asking = s.count > 0 ? s.cur : lot.start;
        feed(L, 'Lot ' + lot.lotNo + ': ' + lot.title + '. Estimate ' + money(lot.low) + '\u2013' + money(lot.high) + '.', 'lot');
        if (s.count > 0) {
          L.cur = s.cur; L.leader = s.leader; L.count = 1; L.asking = s.cur + G.inc(s.cur);
          feed(L, 'I have ' + money(s.cur) + ' on the book (commission bid).', 'bid');
        } else feed(L, 'Who\u2019ll start me at ' + money(L.asking) + '?', 'auctioneer');
        L.phase = 'bidding';
        break;
      case 'bidding':
      case 'fair':
        if (userWants) { liveUserBid(a, L, comWho, 'commission'); L.phase = 'bidding'; }
        else if (compWants && simRand() < (L.phase === 'bidding' ? 0.8 : 0.3)) { liveCompBid(a, L, lot); L.phase = 'bidding'; }
        else if (L.phase === 'bidding') {
          if (!L.leader) { feed(L, 'No interest at ' + money(L.asking) + '? Last call\u2026', 'auctioneer'); L.phase = 'fair'; }
          else { feed(L, 'Fair warning \u2014 at ' + money(L.cur) + ', ' + (L.leader === session ? 'with you' : bidderLabel(L.leader)) + '.', 'warn'); L.phase = 'fair'; }
        } else { if (L.leader) feed(L, 'Selling at ' + money(L.cur) + '\u2026', 'warn'); L.phase = 'selling'; }
        break;
      case 'selling':
        var sold = L.leader && L.cur >= lot.reserve;
        s.closed = true;
        s.result = { sold: !!sold, hammer: sold ? L.cur : 0, high: L.cur, bids: L.count, winner: L.leader, at: Date.now() };
        s.cur = L.cur; s.count = Math.max(s.count, L.count); s.leader = L.leader;
        if (sold) feed(L, 'SOLD for ' + money(L.cur) + ' \u2014 ' + (L.leader === session ? 'to you!' : bidderLabel(L.leader)), 'sold');
        else feed(L, L.leader ? 'Passed at ' + money(L.cur) + ' \u2014 reserve not met.' : 'Passed \u2014 no bids.', 'passed');
        if (sold && isUser(L.leader)) { addWon(L.leader, lot, L.cur); notify(L.leader, 'You won lot ' + lot.lotNo + ' in the live room for ' + money(L.cur) + '.', '#/account?tab=won', 'good'); }
        Object.keys(s.umax).forEach(function (e) { if (e !== L.leader && users[e]) notify(e, 'Lot ' + lot.lotNo + ' sold to another bidder.', '#/lot/' + lot.id); });
        saveLots();
        L.phase = 'gap';
        break;
      case 'gap':
        L.idx++; L.phase = 'open';
        if (L.idx >= a.lotIds.length) feed(L, 'That concludes today\u2019s sale. Thank you for bidding.', 'lot');
        break;
    }
    saveLive();
  }
  function liveBidNow(a) {
    syncLots(); LIVE = store.get('live', {});
    var L = live(a), lot = liveLot(a);
    if (!me()) { go('#/login' + qs({ next: location.hash })); return; }
    if (!ud().regs[a.id]) { openRegister(a); return; }
    if (!lot || L.phase === 'open' || L.phase === 'gap') { toast('Wait for the next lot to open.'); return; }
    if (L.leader === session) { toast('You are already the highest bidder.'); return; }
    var s = ls(lot); s.umax[session] = Math.max(s.umax[session] || 0, L.asking); trackBid(session, lot);
    liveUserBid(a, L, session, 'online');
    L.phase = 'bidding';
    saveLive(); saveLots();
    renderLiveDynamic(a);
  }

  setInterval(function () {
    if (!isLeader()) return;
    D.auctions.forEach(function (a) {
      if (a.kind === 'live' && Date.now() - store.get('liveview:' + a.id, 0) < 5000) { liveStep(a); if (route.name === 'live' && route.id === a.id) renderLiveDynamic(a); }
    });
  }, 1600);

  /* ---------- placeholder artwork (deterministic SVG) ---------- */
  var GLYPH = {
    'fine-art': '<rect x="22" y="24" width="56" height="44" rx="2" fill="none" stroke="#fff" stroke-width="4"/><rect x="28" y="30" width="44" height="32" fill="#fff" opacity=".15"/><path d="M29 60 L42 44 L50 53 L58 41 L71 60Z" fill="#fff" opacity=".8"/><circle cx="62" cy="37" r="4" fill="#fff" opacity=".9"/>',
    'jewellery-watches': '<circle cx="50" cy="58" r="17" fill="none" stroke="#fff" stroke-width="4.5"/><path d="M40 38 L50 26 L60 38 L50 46Z" fill="#fff" opacity=".9"/><path d="M40 38 H60 M50 26 V46" stroke="#000" stroke-opacity=".15" stroke-width="1.2"/>',
    'antiques-furniture': '<rect x="28" y="28" width="44" height="40" rx="2" fill="#fff" opacity=".85"/><path d="M28 41 H72 M28 54 H72" stroke="#000" stroke-opacity=".18" stroke-width="1.5"/><circle cx="50" cy="35" r="1.8" fill="#000" opacity=".3"/><circle cx="50" cy="48" r="1.8" fill="#000" opacity=".3"/><circle cx="50" cy="61" r="1.8" fill="#000" opacity=".3"/><path d="M31 68 V75 M69 68 V75" stroke="#fff" stroke-width="3.5" stroke-linecap="round"/>',
    'collectables': '<rect x="30" y="26" width="40" height="48" fill="#fff" opacity=".9" stroke="#fff" stroke-width="5" stroke-dasharray="3 3"/><rect x="36" y="32" width="28" height="30" fill="#000" opacity=".12"/><circle cx="50" cy="44" r="7" fill="#fff" opacity=".9"/>',
    'coins-medals': '<circle cx="50" cy="50" r="24" fill="#fff" opacity=".88"/><circle cx="50" cy="50" r="19" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="1.5" stroke-dasharray="1.5 2.5"/><path d="M44 58 C44 46 48 40 54 40 C58 42 58 48 54 50 C58 52 57 58 52 58Z" fill="#000" opacity=".2"/>',
    'wine-spirits': '<path d="M44 22 H52 V36 C58 40 60 44 60 52 V76 H36 V52 C36 44 38 40 44 36Z" fill="#fff" opacity=".88"/><rect x="38" y="54" width="20" height="12" fill="#000" opacity=".15"/><path d="M66 50 h12 c0 9-3 13-6 13 c-3 0-6-4-6-13z M72 63 v10 M67 74 h10" fill="none" stroke="#fff" stroke-width="2.5"/>',
    'classic-cars': '<path d="M16 60 C16 54 20 52 26 51 L36 41 C38 39 41 38 44 38 H60 C64 38 67 40 70 43 L76 50 C82 51 86 53 86 58 V62 H16Z" fill="#fff" opacity=".9"/><circle cx="31" cy="63" r="7" fill="#fff" stroke="#000" stroke-opacity=".25" stroke-width="3"/><circle cx="71" cy="63" r="7" fill="#fff" stroke="#000" stroke-opacity=".25" stroke-width="3"/><path d="M40 49 L46 42 H58 L64 49Z" fill="#000" opacity=".15"/>',
    'asian-art': '<path d="M42 24 H58 V30 C68 34 72 44 70 56 C68 68 60 76 50 76 C40 76 32 68 30 56 C28 44 32 34 42 30Z" fill="#fff" opacity=".9"/><path d="M36 48 C44 44 56 52 64 48 M34 58 C44 54 56 62 66 58" stroke="#000" stroke-opacity=".2" stroke-width="1.6" fill="none"/>',
    'militaria': '<path d="M40 20 H60 L56 44 H44Z" fill="#fff" opacity=".7"/><path d="M50 44 L54.7 53.5 L65 55 L57.5 62.3 L59.3 72.6 L50 67.7 L40.7 72.6 L42.5 62.3 L35 55 L45.3 53.5Z" fill="#fff" opacity=".92"/>',
    'books-manuscripts': '<path d="M50 34 C42 28 30 28 22 31 V70 C30 67 42 67 50 73 C58 67 70 67 78 70 V31 C70 28 58 28 50 34Z" fill="#fff" opacity=".9"/><path d="M50 34 V73" stroke="#000" stroke-opacity=".2" stroke-width="1.5"/><path d="M28 40 H44 M28 46 H44 M28 52 H42 M56 40 H72 M56 46 H72 M56 52 H70" stroke="#000" stroke-opacity=".15" stroke-width="1.4"/>'
  };
  var svgN = 0;
  function art(lotOrCat, variant, label) {
    var cat = typeof lotOrCat === 'string' ? lotOrCat : lotOrCat.cat;
    var seed = typeof lotOrCat === 'string' ? hashSum(lotOrCat) : lotOrCat.seed;
    var r = G.rng(seed + (variant || 0) * 101);
    var h = catBySlug[cat].hue + Math.floor(r() * 30 - 15);
    var c1 = 'hsl(' + h + ',' + (28 + Math.floor(r() * 18)) + '%,' + (34 + Math.floor(r() * 14)) + '%)';
    var c2 = 'hsl(' + (h + 25) + ',' + (22 + Math.floor(r() * 18)) + '%,' + (18 + Math.floor(r() * 12)) + '%)';
    var id = 'gl' + (++svgN);
    var rot = Math.floor(r() * 24 - 12) * (variant ? 1 : 0.3), sc = variant ? 0.8 + r() * 0.45 : 1;
    var tx = variant ? Math.floor(r() * 20 - 10) : 0;
    return '<svg class="art" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" role="img" aria-label="' + esc(label || ('Illustration: ' + catBySlug[cat].name)) + '">' +
      '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/></linearGradient>' +
      '<radialGradient id="' + id + 'r" cx=".3" cy=".25" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>' +
      '<rect width="100" height="100" fill="url(#' + id + ')"/><rect width="100" height="100" fill="url(#' + id + 'r)"/>' +
      '<ellipse cx="50" cy="84" rx="30" ry="3.5" fill="#000" opacity=".18"/>' +
      '<g transform="translate(' + tx + ' 0) rotate(' + rot + ' 50 50) translate(50 50) scale(' + sc.toFixed(2) + ') translate(-50 -50)">' + GLYPH[cat] + '</g></svg>';
  }

  /* ---------- rendering helpers ---------- */
  function statusBadge(a) {
    var st = aStatus(a);
    if (st === 'live') return '<span class="badge live"><span class="dot"></span>Live now</span>';
    if (st === 'past') return '<span class="badge muted-b">Closed</span>';
    if (a.format === 'timed') return '<span class="badge timed">Timed \u00b7 bidding open</span>';
    return '<span class="badge">Live auction</span>';
  }
  function aucWhen(a) {
    var st = aStatus(a);
    if (a.format === 'timed' && st === 'open') return 'Lots begin closing ' + fmtDT(a.endsAt) + ' \u00b7 <span data-ends="' + a.endsAt + '"></span>';
    if (st === 'live') return 'Started ' + fmtTime(a.startsAt) + ' today';
    if (st === 'past') return fmtDate(a.format === 'timed' ? a.endsAt : a.startsAt);
    return fmtDT(a.startsAt);
  }
  function auctionCard(a) {
    var h = house(a), st = aStatus(a), first = lotById[a.lotIds[0]];
    return '<article class="card auc-card">' +
      '<a class="auc-art" href="#/auction/' + a.id + '" tabindex="-1" aria-hidden="true">' + art(first, 2) + '</a>' +
      '<div class="card-body">' + statusBadge(a) +
      '<h3 class="card-title"><a href="#/auction/' + a.id + '">' + esc(a.title) + '</a></h3>' +
      '<p class="card-meta"><a href="#/house/' + h.id + '">' + esc(h.name) + '</a> \u00b7 ' + esc(h.city) + ', ' + esc(h.country) + '</p>' +
      '<p class="card-when">' + aucWhen(a) + '</p>' +
      '<p class="card-meta">' + plural(a.lotIds.length, 'lot') + ' \u00b7 ' + a.cats.map(function (c) { return esc(catBySlug[c].name); }).join(', ') + '</p>' +
      (st === 'live' ? '<a class="btn btn-accent btn-sm" href="#/live/' + a.id + '">Enter live room</a>' : '') +
      '</div></article>';
  }
  function lotPriceLine(lot) {
    var ph = lotPhase(lot), s = ls(lot);
    if (ph === 'closed') {
      var r = result(lot);
      return r.sold ? '<span class="price sold">Sold ' + money(r.hammer) + '</span>' : '<span class="price unsold">Unsold</span>';
    }
    if (ph === 'live') return '<span class="price"><span class="badge live sm"><span class="dot"></span>On the block</span></span>';
    return s.count ? '<span class="price">Current bid <strong data-lotcur="' + lot.id + '">' + money(s.cur) + '</strong></span>' :
      '<span class="price">Opening bid <strong data-lotcur="' + lot.id + '">' + money(lot.start) + '</strong></span>';
  }
  function watchBtn(lot, big) {
    var on = me() && ud().watch.indexOf(lot.id) >= 0;
    return '<button type="button" class="watch-btn' + (big ? ' big' : '') + (on ? ' on' : '') + '" data-watch="' + lot.id + '" aria-pressed="' + on + '" aria-label="' + (on ? 'Unwatch' : 'Watch') + ' lot ' + lot.lotNo + '">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.5-9.2C1.2 8.4 3.4 5 6.8 5c2 0 3.6 1.1 5.2 3 1.6-1.9 3.2-3 5.2-3 3.4 0 5.6 3.4 4.3 6.8C19.5 16.4 12 21 12 21z"/></svg>' +
      (big ? '<span>' + (on ? 'Watching' : 'Watch') + '</span>' : '') + '</button>';
  }
  function lotCard(lot, opts) {
    opts = opts || {};
    var a = auc(lot), ph = lotPhase(lot), s = ls(lot);
    var timer = (a.format === 'timed' && ph === 'open') ? '<span class="timer" data-lotend="' + lot.id + '" data-ends="' + s.endsAt + '"></span>' : '';
    var mine = '';
    if (me() && ud().bids.indexOf(lot.id) >= 0 && ph !== 'closed') mine = s.leader === session ? '<span class="pill good">Winning</span>' : '<span class="pill bad">Outbid</span>';
    return '<article class="card lot-card">' +
      '<a class="lot-art" href="#/lot/' + lot.id + '" tabindex="-1" aria-hidden="true">' + art(lot, 0) + '</a>' + watchBtn(lot) +
      '<div class="card-body"><p class="lot-no">Lot ' + lot.lotNo + (opts.showHouse ? ' \u00b7 ' + esc(house(a).name) : '') + '</p>' +
      '<h3 class="card-title sm"><a href="#/lot/' + lot.id + '">' + esc(lot.title) + '</a></h3>' +
      '<p class="est">Estimate ' + money(lot.low) + '\u2013' + money(lot.high) + '</p>' +
      '<div class="lot-foot">' + lotPriceLine(lot) + timer + mine + '</div></div></article>';
  }
  function catOptions(sel) { return '<option value="">All categories</option>' + D.categories.map(function (c) { return '<option value="' + c.slug + '"' + (sel === c.slug ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join(''); }
  function empty(msg, cta) { return '<div class="empty"><p>' + msg + '</p>' + (cta || '') + '</div>'; }
  function pager(total, page, per, base) {
    var pages = Math.ceil(total / per); if (pages <= 1) return '';
    var out = '<nav class="pager" aria-label="Pages">';
    for (var i = 1; i <= pages; i++) out += '<a href="' + base(i) + '"' + (i === page ? ' aria-current="page" class="on"' : '') + '>' + i + '</a>';
    return out + '</nav>';
  }

  /* ---------- router ---------- */
  var route = { name: '', id: null, params: new URLSearchParams() };
  var viewCleanup = null, viewRefresh = null;
  function go(h) { if (location.hash === h) render(); else location.hash = h; }
  function parseHash() {
    var h = location.hash.indexOf('#/') === 0 ? location.hash.slice(1) : '/';
    var qi = h.indexOf('?'), path = qi >= 0 ? h.slice(0, qi) : h, query = qi >= 0 ? h.slice(qi + 1) : '';
    var parts = path.split('/').filter(Boolean);
    return { name: parts[0] || 'home', id: parts[1] ? decodeURIComponent(parts[1]) : null, params: new URLSearchParams(query) };
  }
  var VIEWS = {};
  function render(keepScroll) {
    var prevName = route.name, prevId = route.id;
    route = parseHash();
    if (viewCleanup) { viewCleanup(); viewCleanup = null; }
    viewRefresh = null;
    var view = VIEWS[route.name] || VIEWS.notfound;
    var focusId = document.activeElement && document.activeElement.id;
    var out = view(route) || {};
    var main = $('#main');
    main.innerHTML = out.html || '';
    document.title = (out.title ? out.title + ' \u2014 ' : '') + 'Gavel & Lot';
    if (out.mount) out.mount(main);
    viewRefresh = out.refresh || null;
    viewCleanup = out.cleanup || null;
    $$('.primary-nav a').forEach(function (a) { a.removeAttribute('aria-current'); });
    var navKey = route.name === 'auctions' && route.params.get('when') === 'live' ? 'live' : route.name;
    var cur = $('.primary-nav a[data-nav="' + navKey + '"]'); if (cur) cur.setAttribute('aria-current', 'page');
    closeNav();
    renderAuth(); renderBell(); tickTimers();
    var same = prevName === route.name && prevId === route.id;
    if (same && focusId && document.getElementById(focusId)) document.getElementById(focusId).focus();
    else if (!same && !keepScroll) { window.scrollTo(0, 0); if (prevName) main.focus({ preventScroll: true }); }
  }

  /* ---------- header: auth + bell ---------- */
  function renderAuth() {
    var slot = $('#authSlot'), u = me();
    slot.innerHTML = u ? '<a class="btn btn-ghost btn-sm" href="#/account">My account</a>' :
      '<a class="btn btn-ghost btn-sm" href="#/login' + qs({ next: location.hash || '#/' }) + '">Log in</a>';
  }
  var bellOpen = false;
  function renderBell() {
    var w = $('#bellWrap');
    if (!me()) { w.innerHTML = ''; return; }
    var n = ud().notifs, unread = n.filter(function (x) { return !x.read; }).length;
    w.innerHTML = '<button class="icon-btn bell" id="bellBtn" aria-haspopup="true" aria-expanded="' + bellOpen + '" aria-controls="bellPanel" aria-label="Notifications' + (unread ? ', ' + unread + ' unread' : '') + '">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z M10 20a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>' +
      (unread ? '<span class="bell-count">' + (unread > 9 ? '9+' : unread) + '</span>' : '') + '</button>' +
      '<div class="bell-panel" id="bellPanel" ' + (bellOpen ? '' : 'hidden') + '><div class="bell-head"><strong>Notifications</strong><button class="linkish" id="markRead">Mark all read</button></div>' +
      (n.length ? '<ul>' + n.slice(0, 12).map(function (x) { return '<li class="' + (x.read ? '' : 'unread') + '"><a href="' + esc(x.link || '#/account?tab=notifications') + '">' + esc(x.msg) + '</a><time>' + fmtTime(x.t) + ' \u00b7 ' + fmtDate(x.t, { day: 'numeric', month: 'short' }) + '</time></li>'; }).join('') + '</ul>' : '<p class="muted pad">No notifications yet.</p>') +
      '<a class="bell-all" href="#/account?tab=notifications">View all</a></div>';
    $('#bellBtn').onclick = function (e) { e.stopPropagation(); bellOpen = !bellOpen; renderBell(); if (bellOpen) { var f = $('#bellPanel a, #bellPanel button'); if (f) f.focus(); } };
    $('#markRead').onclick = function (e) { e.stopPropagation(); ud(null, true).notifs.forEach(function (x) { x.read = true; }); saveUd(); renderBell(); };
  }
  document.addEventListener('click', function (e) { if (bellOpen && !e.target.closest('#bellWrap')) { bellOpen = false; renderBell(); } });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if ($('.modal-backdrop')) closeModal();
      else if (bellOpen) { bellOpen = false; renderBell(); $('#bellBtn').focus(); }
    }
  });

  function closeNav() { $('#primaryNav').classList.remove('open'); $('#navToggle').setAttribute('aria-expanded', 'false'); }
  $('#navToggle').onclick = function () { var o = $('#primaryNav').classList.toggle('open'); this.setAttribute('aria-expanded', String(o)); };
  $('#headerSearch').onsubmit = function (e) { e.preventDefault(); go('#/search' + qs({ q: $('#hq').value.trim() })); };
  $('#resetDemo').onclick = function () { if (confirm('Reset all demo data (accounts, bids, watch list)?')) { store.clearAll(); location.hash = '#/'; location.reload(); } };

  /* ---------- global delegated actions ---------- */
  document.addEventListener('click', function (e) {
    var w = e.target.closest('[data-watch]');
    if (w) {
      e.preventDefault();
      if (!me()) { toast('Log in to watch lots.', { link: '#/login' + qs({ next: location.hash }) }); return; }
      var id = w.getAttribute('data-watch'), list = ud(null, true).watch, i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1); else list.unshift(id);
      saveUd();
      var on = i < 0;
      $$('[data-watch="' + id + '"]').forEach(function (b) {
        b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-label', (on ? 'Unwatch' : 'Watch') + ' lot ' + lotById[id].lotNo);
        var sp = b.querySelector('span'); if (sp) sp.textContent = on ? 'Watching' : 'Watch';
      });
      toast(on ? 'Added to your watch list.' : 'Removed from your watch list.', { ms: 2500 });
    }
  });

  /* ---------- modal ---------- */
  var lastFocus = null;
  function openModal(html, onMount) {
    lastFocus = document.activeElement;
    $('#modalRoot').innerHTML = '<div class="modal-backdrop"><div class="modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle">' + html + '<button class="modal-x icon-btn" aria-label="Close">\u00d7</button></div></div>';
    var m = $('.modal');
    $('.modal-x').onclick = closeModal;
    $('.modal-backdrop').addEventListener('mousedown', function (e) { if (e.target.classList.contains('modal-backdrop')) closeModal(); });
    m.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var f = $$('a,button,input,select,textarea', m).filter(function (x) { return !x.disabled; });
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
    if (onMount) onMount(m);
    var first = $('input,select,button', m); if (first) first.focus();
  }
  function closeModal() { $('#modalRoot').innerHTML = ''; if (lastFocus && document.contains(lastFocus)) lastFocus.focus(); }

  function openRegister(a, after) {
    if (!me()) { go('#/login' + qs({ next: location.hash })); return; }
    var h = house(a);
    openModal('<h2 id="modalTitle" class="h2">Register to bid</h2><p class="muted">' + esc(a.title) + ' \u00b7 ' + esc(h.name) + '</p>' +
      '<form id="regForm" class="form" novalidate>' +
      '<div class="field"><label for="regName">Full name</label><input id="regName" required value="' + esc(me().name) + '" autocomplete="name"></div>' +
      '<div class="field"><label for="regLimit">Spending limit (optional)</label><select id="regLimit"><option>No limit</option><option>Up to \u00a31,000</option><option>Up to \u00a35,000</option><option>Up to \u00a325,000</option></select></div>' +
      '<div class="field check"><input type="checkbox" id="regTerms" required><label for="regTerms">I accept ' + esc(h.name) + '\u2019s terms and conditions, including a buyer\u2019s premium of ' + a.premium + '% plus VAT.</label></div>' +
      '<p class="form-err" id="regErr" role="alert"></p>' +
      '<div class="form-actions"><button class="btn btn-accent" type="submit">Register</button><button class="btn btn-ghost" type="button" id="regCancel">Cancel</button></div>' +
      '<p class="small muted">Demo: approval is instant. No card details are taken.</p></form>', function (m) {
      $('#regCancel', m).onclick = closeModal;
      $('#regForm', m).onsubmit = function (e) {
        e.preventDefault();
        if (!$('#regName', m).value.trim()) { $('#regErr', m).textContent = 'Please enter your name.'; $('#regName', m).focus(); return; }
        if (!$('#regTerms', m).checked) { $('#regErr', m).textContent = 'Please accept the terms to register.'; $('#regTerms', m).focus(); return; }
        ud(null, true).regs[a.id] = { at: Date.now(), limit: $('#regLimit', m).value };
        saveUd();
        closeModal();
        notify(session, 'You\u2019re approved to bid in \u201c' + a.title + '\u201d.', '#/auction/' + a.id, 'good');
        if (after) after(); else render(true);
      };
    });
  }

  function downloadIcs(a) {
    var h = house(a);
    var start = a.format === 'timed' ? a.endsAt : a.startsAt, end = start + 2 * HOUR;
    var f = function (t) { return new Date(t).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); };
    var e = function (s) { return String(s).replace(/([,;\\])/g, '\\$1'); };
    var ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Gavel & Lot//Demo//EN', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
      'UID:' + a.id + '-' + epoch + '@gavel-and-lot.demo', 'DTSTAMP:' + f(Date.now()), 'DTSTART:' + f(start), 'DTEND:' + f(end),
      'SUMMARY:' + e((a.format === 'timed' ? 'Lots closing: ' : '') + a.title + ' (' + h.name + ')'),
      'LOCATION:' + e(h.address), 'DESCRIPTION:' + e('Gavel & Lot demo auction. ' + a.lotIds.length + ' lots. Buyer\'s premium ' + a.premium + '%.'),
      'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    var url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    var link = document.createElement('a'); link.href = url; link.download = a.id + '-' + h.id + '.ics';
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    toast('Calendar file downloaded.', { ms: 2500 });
  }

  /* ---------- views ---------- */
  function sortedAuctions() { return D.auctions.slice().sort(function (x, y) { return keyDate(x) - keyDate(y); }); }
  function keyDate(a) { return a.format === 'timed' ? a.endsAt : a.startsAt; }

  VIEWS.home = function () {
    var liveA = D.auctions.filter(function (a) { return aStatus(a) === 'live'; });
    var soon = D.lots.filter(function (l) { return auc(l).format === 'timed' && lotPhase(l) === 'open'; })
      .sort(function (x, y) { return ls(x).endsAt - ls(y).endsAt; }).slice(0, 10);
    var upcoming = sortedAuctions().filter(function (a) { var s = aStatus(a); return s === 'upcoming' || s === 'open'; }).slice(0, 6);
    var html =
      '<section class="hero"><div class="wrap hero-inner"><p class="eyebrow">' + D.houses.length + ' independent salerooms \u00b7 ' + D.lots.length + ' lots</p>' +
      '<h1 class="display">Bid on remarkable things, from salerooms near and far.</h1>' +
      '<p class="lede">Join live auctions as they happen, or bid in timed sales at your own pace.</p>' +
      '<form class="hero-search" id="heroSearch" role="search"><label for="heroQ" class="sr-only">Keywords</label><input id="heroQ" type="search" placeholder="Try \u201csovereign\u201d, \u201cwatercolour\u201d or \u201cmahogany\u201d">' +
      '<label for="heroCat" class="sr-only">Category</label><select id="heroCat">' + catOptions('') + '</select><button class="btn btn-accent">Search</button></form></div></section>' +
      '<div class="wrap">' +
      (liveA.length ? '<section class="section"><div class="section-head"><h2 class="h2"><span class="badge live"><span class="dot"></span>Live now</span> Happening in the saleroom</h2><a href="#/auctions?when=live">All live auctions</a></div>' +
        '<div class="live-strip">' + liveA.map(function (a) {
          var lot = liveLot(a), h = house(a);
          return '<article class="live-card">' + (lot ? art(lot, 1) : '') + '<div class="live-card-body"><p class="small">' + esc(h.name) + '</p><h3 class="card-title"><a href="#/auction/' + a.id + '">' + esc(a.title) + '</a></h3>' +
            '<p class="small">' + (lot ? 'Now offering lot ' + lot.lotNo + ' of ' + a.lotIds.length : 'Sale concluded') + '</p><a class="btn btn-light btn-sm" href="#/live/' + a.id + '">Enter live room</a></div></article>';
        }).join('') + '</div></section>' : '') +
      (soon.length ? '<section class="section"><div class="section-head"><h2 class="h2">Closing soon</h2><a href="#/search?closing=1">See all</a></div><div class="row-scroll">' + soon.map(function (l) { return lotCard(l, { showHouse: true }); }).join('') + '</div></section>' : '') +
      '<section class="section"><div class="section-head"><h2 class="h2">Upcoming auctions</h2><a href="#/auctions">Auction calendar</a></div><div class="grid g3">' + upcoming.map(auctionCard).join('') + '</div></section>' +
      '<section class="section"><div class="section-head"><h2 class="h2">Browse by category</h2></div><div class="grid g5 cats">' +
      D.categories.map(function (c) { return '<a class="cat-tile" href="#/search' + qs({ cat: c.slug }) + '">' + art(c.slug, 3, c.name) + '<span>' + esc(c.name) + '</span></a>'; }).join('') + '</div></section>' +
      '<section class="section split"><div class="sell-cta"><p class="eyebrow">Selling?</p><h2 class="h2">Find out what it\u2019s worth</h2><p>Send a few details and a specialist from one of our auction houses will reply with a free auction estimate.</p><a class="btn btn-accent" href="#/sell">Request a valuation</a></div>' +
      '<div class="houses-teaser"><h2 class="h2">Our auction houses</h2><ul class="house-list">' + D.houses.slice(0, 6).map(function (h) { return '<li><a href="#/house/' + h.id + '">' + esc(h.name) + '</a><span class="muted">' + esc(h.city) + '</span></li>'; }).join('') + '</ul><a href="#/houses">View all ' + D.houses.length + '</a></div></section>' +
      '</div>';
    return {
      html: html, title: 'Online auctions',
      mount: function () {
        $('#heroSearch').onsubmit = function (e) { e.preventDefault(); go('#/search' + qs({ q: $('#heroQ').value.trim(), cat: $('#heroCat').value })); };
      },
      refresh: updateLotBindings
    };
  };

  VIEWS.auctions = function (r) {
    var p = r.params, f = { cat: p.get('cat') || '', house: p.get('house') || '', from: p.get('from') || '', to: p.get('to') || '', format: p.get('format') || '', country: p.get('country') || '', when: p.get('when') || 'upcoming', sort: p.get('sort') || 'asc' };
    var activeFilters = ['cat', 'house', 'from', 'to', 'format', 'country'].filter(function (k) { return f[k]; }).length + (f.when !== 'upcoming' ? 1 : 0);
    var countries = D.houses.map(function (h) { return h.country; }).filter(function (c, i, arr) { return arr.indexOf(c) === i; }).sort();
    var list = D.auctions.filter(function (a) {
      var st = aStatus(a), h = house(a);
      if (f.when === 'upcoming' && st === 'past') return false;
      if (f.when === 'live' && st !== 'live') return false;
      if (f.when === 'past' && st !== 'past') return false;
      if (f.cat && a.cats.indexOf(f.cat) < 0) return false;
      if (f.house && a.house !== f.house) return false;
      if (f.format && a.format !== f.format) return false;
      if (f.country && h.country !== f.country) return false;
      var t = keyDate(a);
      if (f.from && t < new Date(f.from + 'T00:00').getTime()) return false;
      if (f.to && t > new Date(f.to + 'T23:59:59').getTime()) return false;
      return true;
    }).sort(function (x, y) { return f.sort === 'desc' ? keyDate(y) - keyDate(x) : keyDate(x) - keyDate(y); });
    function sel(id, label, opts, val) { return '<div class="field"><label for="' + id + '">' + label + '</label><select id="' + id + '" name="' + id.replace('f_', '') + '">' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (o[0] === val ? ' selected' : '') + '>' + esc(o[1]) + '</option>'; }).join('') + '</select></div>'; }
    var html = '<div class="wrap page"><header class="page-head"><h1 class="h1">Auction calendar</h1><p class="muted">' + plural(list.length, 'auction') + ' found</p></header><div class="layout-side">' +
      '<details class="filter-details" id="filterDetails"' + (filtersOpen || !isMobile() ? ' open' : '') + '><summary class="btn btn-ghost">Filters' + (activeFilters ? ' (' + activeFilters + ')' : '') + '</summary>' +
      '<form class="filters" id="aucFilters" aria-label="Filter auctions">' +
      sel('f_when', 'Show', [['upcoming', 'Upcoming & live'], ['live', 'Live now'], ['past', 'Past auctions'], ['all', 'All auctions']], f.when) +
      '<div class="field"><label for="f_cat">Category</label><select id="f_cat" name="cat">' + catOptions(f.cat) + '</select></div>' +
      sel('f_house', 'Auction house', [['', 'All auction houses']].concat(D.houses.map(function (h) { return [h.id, h.name]; })), f.house) +
      sel('f_format', 'Format', [['', 'Live and timed'], ['live', 'Live'], ['timed', 'Timed']], f.format) +
      sel('f_country', 'Country', [['', 'All countries']].concat(countries.map(function (c) { return [c, c]; })), f.country) +
      '<div class="field"><label for="f_from">From</label><input type="date" id="f_from" name="from" value="' + esc(f.from) + '"></div>' +
      '<div class="field"><label for="f_to">To</label><input type="date" id="f_to" name="to" value="' + esc(f.to) + '"></div>' +
      sel('f_sort', 'Sort by date', [['asc', 'Soonest first'], ['desc', 'Latest first']], f.sort) +
      '<a class="linkish" href="#/auctions">Clear filters</a></form></details>' +
      '<div class="auc-list">' + (list.length ? list.map(function (a) {
        var h = house(a);
        return '<article class="auc-row card">' + '<a class="auc-row-art" href="#/auction/' + a.id + '" tabindex="-1" aria-hidden="true">' + art(lotById[a.lotIds[0]], 2) + '</a>' +
          '<div class="auc-row-body">' + statusBadge(a) + '<h2 class="card-title"><a href="#/auction/' + a.id + '">' + esc(a.title) + '</a></h2>' +
          '<p class="card-meta"><a href="#/house/' + h.id + '">' + esc(h.name) + '</a> \u00b7 ' + esc(h.city) + ', ' + esc(h.country) + ' \u00b7 ' + (a.format === 'timed' ? 'Timed online' : 'Live online & in room') + '</p>' +
          '<p class="card-when">' + aucWhen(a) + '</p></div><div class="auc-row-cta">' +
          (aStatus(a) === 'live' ? '<a class="btn btn-accent btn-sm" href="#/live/' + a.id + '">Live room</a>' : '') +
          '<a class="btn btn-ghost btn-sm" href="#/auction/' + a.id + '">View ' + a.lotIds.length + ' lots</a></div></article>';
      }).join('') : empty('No auctions match these filters.', '<a class="btn btn-ghost" href="#/auctions">Clear filters</a>')) + '</div></div></div>';
    return {
      html: html, title: 'Auction calendar',
      mount: function () {
        var form = $('#aucFilters'), fd = $('#filterDetails');
        fd.addEventListener('toggle', function () { if (isMobile()) filtersOpen = fd.open; else if (!fd.open) fd.open = true; });
        form.addEventListener('change', function () {
          var o = {}; $$('select,input', form).forEach(function (el) { o[el.name] = el.value; });
          if (o.when === 'upcoming') o.when = ''; if (o.sort === 'asc') o.sort = '';
          history.replaceState(null, '', '#/auctions' + qs(o)); render();
        });
        form.onsubmit = function (e) { e.preventDefault(); };
      }
    };
  };

  var filtersOpen = false;
  function isMobile() { return window.matchMedia('(max-width: 640px)').matches; }
  VIEWS.auction = function (r) {
    var a = aucById[r.id]; if (!a) return VIEWS.notfound();
    var h = house(a), st = aStatus(a), p = r.params, per = 12;
    var q = (p.get('q') || '').toLowerCase(), cat = p.get('cat') || '', sort = p.get('sort') || 'lot', page = Math.max(1, +p.get('page') || 1);
    var lots = lotsOf(a).filter(function (l) { return (!cat || l.cat === cat) && (!q || (l.title + ' ' + l.desc).toLowerCase().indexOf(q) >= 0); });
    if (sort === 'low') lots.sort(function (x, y) { return x.low - y.low; });
    if (sort === 'high') lots.sort(function (x, y) { return y.low - x.low; });
    var total = lots.length; lots = lots.slice((page - 1) * per, page * per);
    var reg = me() && ud().regs[a.id];
    var base = function (pg) { return '#/auction/' + a.id + qs({ q: p.get('q') || '', cat: cat, sort: sort === 'lot' ? '' : sort, page: pg > 1 ? pg : '' }); };
    var html = '<div class="wrap page"><nav class="crumbs" aria-label="Breadcrumb"><a href="#/auctions">Auctions</a> / <a href="#/house/' + h.id + '">' + esc(h.name) + '</a></nav>' +
      '<header class="sale-head"><div>' + statusBadge(a) + '<h1 class="h1">' + esc(a.title) + '</h1>' +
      '<dl class="facts"><div><dt>Auction house</dt><dd><a href="#/house/' + h.id + '">' + esc(h.name) + '</a></dd></div>' +
      '<div><dt>' + (a.format === 'timed' ? 'Lots close from' : 'Date & time') + '</dt><dd>' + fmtDT(keyDate(a)) + (a.format === 'timed' && st === 'open' ? ' \u00b7 <span data-ends="' + a.endsAt + '"></span>' : '') + '</dd></div>' +
      '<div><dt>Location</dt><dd>' + esc(h.address) + ', ' + esc(h.country) + '</dd></div>' +
      '<div><dt>Format</dt><dd>' + (a.format === 'timed' ? 'Timed online auction' : 'Live auction with online bidding') + '</dd></div>' +
      '<div><dt>Buyer\u2019s premium</dt><dd>' + a.premium + '% + VAT</dd></div></dl></div>' +
      '<div class="sale-actions">' +
      (st === 'past' ? '<p class="muted">This auction has finished. <a href="#/results' + qs({ auction: a.id }) + '">See results</a></p>' :
        (reg ? '<p class="pill good big-pill">\u2713 Registered: approved to bid</p>' : '<button class="btn btn-accent" id="regBtn">Register to bid</button>') +
        (st === 'live' ? '<a class="btn btn-dark" href="#/live/' + a.id + '">Enter live room</a>' : '') +
        '<button class="btn btn-ghost" id="icsBtn">Add to calendar</button>') + '</div></header>' +
      '<div class="layout-side reverse"><section aria-labelledby="catH"><div class="section-head"><h2 class="h2" id="catH">Catalogue</h2><span class="muted">' + plural(total, 'lot') + '</span></div>' +
      '<form class="inline-filters" id="catFilters" role="search"><div class="field"><label for="c_q">Search this sale</label><input id="c_q" name="q" type="search" value="' + esc(p.get('q') || '') + '"></div>' +
      (a.cats.length > 1 ? '<div class="field"><label for="c_cat">Category</label><select id="c_cat" name="cat"><option value="">All</option>' + a.cats.map(function (c) { return '<option value="' + c + '"' + (c === cat ? ' selected' : '') + '>' + esc(catBySlug[c].name) + '</option>'; }).join('') + '</select></div>' : '') +
      '<div class="field"><label for="c_sort">Sort</label><select id="c_sort" name="sort"><option value="lot">Lot number</option><option value="low"' + (sort === 'low' ? ' selected' : '') + '>Estimate: low to high</option><option value="high"' + (sort === 'high' ? ' selected' : '') + '>Estimate: high to low</option></select></div><button class="btn btn-ghost btn-sm">Apply</button></form>' +
      (lots.length ? '<div class="grid g3 lots">' + lots.map(function (l) { return lotCard(l); }).join('') + '</div>' : empty('No lots match.')) +
      pager(total, page, per, base) + '</section>' +
      '<aside class="info-box"><h2 class="h3">Sale information</h2><p>' + esc(a.terms) + '</p><h3 class="h4">Viewing</h3><p>By appointment at ' + esc(h.address) + ' in the three days before the sale.</p><h3 class="h4">Contact</h3><p>' + esc(h.name) + '<br>' + esc(h.phone) + '</p></aside></div></div>';
    return {
      html: html, title: a.title,
      mount: function () {
        var rb = $('#regBtn'); if (rb) rb.onclick = function () { openRegister(a); };
        var ib = $('#icsBtn'); if (ib) ib.onclick = function () { downloadIcs(a); };
        var cf = $('#catFilters');
        var apply = function () { var o = {}; $$('input,select', cf).forEach(function (el) { o[el.name] = el.value; }); if (o.sort === 'lot') o.sort = ''; history.replaceState(null, '', '#/auction/' + a.id + qs(o)); render(); };
        cf.onsubmit = function (e) { e.preventDefault(); apply(); };
        $$('select', cf).forEach(function (s) { s.onchange = apply; });
      },
      refresh: updateLotBindings
    };
  };

  function updateLotBindings() {
    $$('[data-lotcur]').forEach(function (el) { var l = lotById[el.getAttribute('data-lotcur')], s = ls(l); el.textContent = money(s.count ? s.cur : l.start); });
    $$('[data-lotend]').forEach(function (el) { var s = ls(lotById[el.getAttribute('data-lotend')]); if (s.endsAt) el.setAttribute('data-ends', s.endsAt); });
    tickTimers();
  }

  VIEWS.lot = function (r) {
    var lot = lotById[r.id]; if (!lot) return VIEWS.notfound();
    var a = auc(lot), h = house(a), idx = lot.index, prev = a.lotIds[idx - 1], next = a.lotIds[idx + 1];
    var rows = '', lo = 0;
    G.LADDER.forEach(function (x) { rows += '<tr><td>' + money(lo) + (x[0] === Infinity ? '+' : ' \u2013 ' + money(x[0] - 1)) + '</td><td>' + money(x[1]) + '</td></tr>'; lo = x[0]; });
    var exInv = invoice(lot.low, a.premium);
    var html = '<div class="wrap page"><nav class="crumbs" aria-label="Breadcrumb"><a href="#/auctions">Auctions</a> / <a href="#/auction/' + a.id + '">' + esc(a.title) + '</a> / Lot ' + lot.lotNo + '</nav>' +
      '<div class="lot-layout"><div class="gallery"><div class="gallery-main" id="galMain">' + art(lot, 0, 'Lot ' + lot.lotNo + ' image 1 of 4') + '</div>' +
      '<div class="thumbs" role="group" aria-label="Images">' + [0, 1, 2, 3].map(function (v) { return '<button type="button" class="thumb' + (v === 0 ? ' on' : '') + '" data-v="' + v + '" aria-label="Show image ' + (v + 1) + '" aria-pressed="' + (v === 0) + '">' + art(lot, v) + '</button>'; }).join('') + '</div>' +
      '<p class="small muted">Illustrative placeholder images (demo).</p></div>' +
      '<div class="lot-main"><p class="lot-no">Lot ' + lot.lotNo + ' \u00b7 <a href="#/search' + qs({ cat: lot.cat }) + '">' + esc(catBySlug[lot.cat].name) + '</a></p>' +
      '<h1 class="h1 lot-title">' + esc(lot.title) + '</h1>' +
      '<p class="est big">Estimate ' + money(lot.low) + ' \u2013 ' + money(lot.high) + '</p>' +
      '<div class="bid-panel" id="bidPanel"></div>' +
      '<div class="bid-forms" id="bidForms"></div>' +
      '<div class="lot-tools">' + watchBtn(lot, true) + '<nav class="lot-nav" aria-label="Lot navigation">' + (prev ? '<a href="#/lot/' + prev + '">\u2190 Lot ' + idx + '</a>' : '') + (next ? '<a href="#/lot/' + next + '">Lot ' + (idx + 2) + ' \u2192</a>' : '') + '</nav></div>' +
      '<div class="sale-mini"><p><strong><a href="#/auction/' + a.id + '">' + esc(a.title) + '</a></strong></p><p class="muted small">' + esc(h.name) + ' \u00b7 ' + esc(h.city) + ' \u00b7 ' + (a.format === 'timed' ? 'Timed auction' : 'Live auction ' + fmtDT(a.startsAt)) + '</p></div>' +
      '</div></div>' +
      '<div class="lot-details"><section><h2 class="h3">Description</h2><p>' + esc(lot.desc) + '</p></section>' +
      '<section><h2 class="h3">Condition report</h2><p>' + esc(lot.condition) + '</p></section>' +
      '<section><h2 class="h3">Buyer\u2019s premium</h2><p>' + a.premium + '% of the hammer price, plus VAT at 20% on the premium.</p>' +
      '<table class="tbl"><caption class="sr-only">Example cost at low estimate</caption><tbody><tr><td>Hammer (low estimate)</td><td>' + moneyP(exInv.hammer) + '</td></tr><tr><td>Premium ' + a.premium + '%</td><td>' + moneyP(exInv.prem) + '</td></tr><tr><td>VAT on premium</td><td>' + moneyP(exInv.vat) + '</td></tr><tr class="tot"><td>Total</td><td>' + moneyP(exInv.total) + '</td></tr></tbody></table></section>' +
      '<section><h2 class="h3">Bid increments</h2><table class="tbl"><thead><tr><th scope="col">Current bid</th><th scope="col">Increment</th></tr></thead><tbody>' + rows + '</tbody></table></section>' +
      '<section><h2 class="h3">Bid history</h2><div id="bidHist"></div></section></div></div>';

    function panel() {
      var ph = lotPhase(lot), s = ls(lot), out = '';
      var mineState = '';
      if (me() && (ud().bids.indexOf(lot.id) >= 0)) {
        if (ph === 'closed') { var rr = result(lot); mineState = rr.sold && rr.winner === session ? '<p class="pill good">You won this lot</p>' : '<p class="pill">Not won</p>'; }
        else mineState = s.leader === session ? '<p class="pill good">You\u2019re winning' + (s.umax[session] > s.cur ? ' \u00b7 max ' + money(s.umax[session]) : '') + '</p>' : '<p class="pill bad">You\u2019ve been outbid</p>';
      }
      if (ph === 'closed') {
        var res = result(lot);
        out = '<div class="bp-row"><div><span class="bp-label">Result</span><span class="bp-val">' + (res.sold ? 'Sold ' + money(res.hammer) : 'Unsold') + '</span></div><div><span class="bp-label">Bids</span><span class="bp-val sm">' + (res.bids || 0) + '</span></div></div>' +
          '<p class="muted small">' + (res.sold ? 'Hammer price; excludes buyer\u2019s premium.' : 'Reserve not met.') + ' Closed ' + fmtDT(closedAt(lot)) + '.</p>';
      } else if (ph === 'live') {
        out = '<p><span class="badge live"><span class="dot"></span>Being offered now</span></p><a class="btn btn-accent btn-block" href="#/live/' + a.id + '">Bid in the live room</a>';
      } else {
        out = '<div class="bp-row"><div><span class="bp-label">' + (s.count ? 'Current bid' : 'Opening bid') + '</span><span class="bp-val">' + money(s.count ? s.cur : lot.start) + '</span></div>' +
          '<div><span class="bp-label">Bids</span><span class="bp-val sm">' + s.count + '</span></div>' +
          (a.format === 'timed' ? '<div><span class="bp-label">Time left</span><span class="bp-val sm timer" data-ends="' + s.endsAt + '"></span></div>' : '<div><span class="bp-label">Auction</span><span class="bp-val sm">' + fmtDate(a.startsAt, { day: 'numeric', month: 'short' }) + '</span></div>') + '</div>' +
          (a.format === 'timed' ? '<p class="small muted">Closes ' + fmtDT(s.endsAt) + '. Late bids extend the close by 2 minutes.</p>' : '<p class="small muted">Pre-bids and maximum bids are executed by the auctioneer when this lot is offered.</p>') +
          (lot.reserve ? '' : '<p class="small"><strong>No reserve</strong></p>');
      }
      return mineState + out;
    }
    function forms() {
      var ph = lotPhase(lot);
      if (ph !== 'open') return '';
      var g = bidGate(lot), nb = minNext(lot);
      if (!g.ok && g.reason === 'login') return '<div class="gate"><p>Log in or create an account to bid on this lot.</p><a class="btn btn-accent" href="#/login' + qs({ next: location.hash }) + '">Log in to bid</a> <a class="btn btn-ghost" href="#/signup' + qs({ next: location.hash }) + '">Sign up</a></div>';
      if (!g.ok && g.reason === 'register') return '<div class="gate"><p>You need to register for this auction before bidding.</p><button class="btn btn-accent" id="regLot">Register to bid</button></div>';
      return '<form class="bid-form" id="bidForm" novalidate><label for="bidAmt">Your bid (\u00a3)</label><div class="bid-input"><input id="bidAmt" type="number" inputmode="numeric" min="' + nb + '" step="1" value="' + nb + '" aria-describedby="bidHint"><button class="btn btn-accent" type="submit">Place bid</button></div>' +
        '<p class="small muted" id="bidHint">Minimum ' + money(nb) + ' \u00b7 next increment ' + money(G.inc(nb)) + ' \u00b7 + ' + a.premium + '% premium + VAT</p></form>' +
        '<form class="bid-form" id="maxForm" novalidate><label for="maxAmt">Maximum bid (commission)</label><div class="bid-input"><input id="maxAmt" type="number" inputmode="numeric" min="' + nb + '" step="1" placeholder="e.g. ' + G.floorLadder(Math.max(nb, lot.high)) + '" aria-describedby="maxHint"><button class="btn btn-dark" type="submit">Set max bid</button></div>' +
        '<p class="small muted" id="maxHint">We bid on your behalf, one increment at a time, up to your maximum.</p></form><p class="form-msg" id="bidMsg" role="status" aria-live="polite"></p>';
    }
    function hist() {
      var s = LS[lot.id];
      if (lotPhase(lot) === 'closed' && (!s || !s.hist.length)) return '<p class="muted">' + result(lot).bids + ' bids were placed on this lot.</p>';
      if (!s || !s.hist.length) return '<p class="muted">' + (s && s.count ? plural(s.count, 'bid') + ' placed before you arrived.' : 'No bids yet.') + '</p>';
      return '<ol class="hist">' + s.hist.slice(0, 12).map(function (x) { return '<li>' + (x.amt ? '<strong>' + money(x.amt) + '</strong> ' + esc(bidderLabel(x.who)) : '') + (x.note ? ' <span class="muted">(' + esc(x.note) + ')</span>' : '') + '<time>' + fmtTime(x.t) + '</time></li>'; }).join('') + '</ol>';
    }
    var lastSig = '';
    function sig() { var s = ls(lot); return [lotPhase(lot), s.cur, s.count, s.leader, s.endsAt, s.umax[session] || 0, me() ? !!ud().regs[a.id] : 'x'].join('|'); }
    function paint(full) {
      var ns = sig(); if (!full && ns === lastSig) return;
      var formsChanged = full || ns.split('|')[0] !== lastSig.split('|')[0] || ns.split('|')[6] !== lastSig.split('|')[6];
      lastSig = ns;
      $('#bidPanel').innerHTML = panel(); $('#bidHist').innerHTML = hist();
      if (formsChanged) { $('#bidForms').innerHTML = forms(); bindForms(); }
      else { var nb = minNext(lot), inp = $('#bidAmt'); if (inp) { inp.min = nb; if (document.activeElement !== inp && +inp.value < nb) inp.value = nb; $('#bidHint').innerHTML = 'Minimum ' + money(nb) + ' \u00b7 next increment ' + money(G.inc(nb)) + ' \u00b7 + ' + a.premium + '% premium + VAT'; } }
      tickTimers();
    }
    function showMsg(res) { var m = $('#bidMsg'); if (!m) return; m.textContent = res.msg; m.className = 'form-msg ' + (res.ok ? 'ok' : 'err'); }
    function bindForms() {
      var rl = $('#regLot'); if (rl) rl.onclick = function () { openRegister(a, function () { paint(true); }); };
      var bf = $('#bidForm'), mf = $('#maxForm');
      if (bf) bf.onsubmit = function (e) { e.preventDefault(); var res = userBid(lot, Math.round(+$('#bidAmt').value), false); paint(true); showMsg(res); if (res.ok) toast(res.msg, { kind: 'good', ms: 3000 }); };
      if (mf) mf.onsubmit = function (e) { e.preventDefault(); var v = Math.round(+$('#maxAmt').value); var res = userBid(lot, v, true); paint(true); showMsg(res); if (res.ok) toast(res.msg, { kind: 'good', ms: 3000 }); };
    }
    return {
      html: html, title: 'Lot ' + lot.lotNo + ': ' + lot.title,
      mount: function () {
        paint(true);
        $$('.thumb').forEach(function (b) {
          b.onclick = function () {
            var v = +b.getAttribute('data-v');
            $('#galMain').innerHTML = art(lot, v, 'Lot ' + lot.lotNo + ' image ' + (v + 1) + ' of 4');
            $$('.thumb').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); });
          };
        });
      },
      refresh: function () { paint(false); }
    };
  };

  /* live room */
  function renderLiveDynamic(a) {
    var L = live(a), lot = liveLot(a), el = $('#liveDyn'); if (!el) return;
    var reg = me() && ud().regs[a.id];
    if (!lot) {
      el.innerHTML = '<div class="live-current"><h2 class="h2">Sale concluded</h2><p>All ' + a.lotIds.length + ' lots have been offered. <a href="#/results' + qs({ auction: a.id }) + '">See results</a></p></div>';
    } else {
      var leading = L.leader === session;
      el.innerHTML = '<div class="live-current"><div class="live-lot-art">' + art(lot, 0) + '</div><div class="live-lot-info"><p class="lot-no">Lot ' + lot.lotNo + ' of ' + a.lotIds.length + '</p>' +
        '<h2 class="h3"><a href="#/lot/' + lot.id + '">' + esc(lot.title) + '</a></h2><p class="est">Estimate ' + money(lot.low) + '\u2013' + money(lot.high) + '</p>' +
        '<div class="bp-row"><div><span class="bp-label">Current bid</span><span class="bp-val" id="liveCur">' + (L.cur ? money(L.cur) : '\u2014') + '</span></div><div><span class="bp-label">Asking</span><span class="bp-val accent" id="liveAsk">' + money(L.asking || lot.start) + '</span></div></div>' +
        '<p class="live-status ' + (leading ? 'good' : '') + '" id="liveStatus">' + (L.phase === 'fair' ? 'Fair warning\u2026 ' : L.phase === 'selling' ? 'Going\u2026 ' : '') + (L.leader ? (leading ? 'You are the highest bidder' : 'With ' + esc(bidderLabel(L.leader))) : 'Awaiting opening bid') + '</p>' +
        (reg ? '<button class="btn btn-accent btn-xl" id="bidNow"' + (leading ? ' disabled' : '') + '>' + (leading ? 'You\u2019re leading' : 'Bid ' + money(L.asking || lot.start)) + '</button>' :
          (me() ? '<button class="btn btn-accent btn-xl" id="liveReg">Register to bid</button>' : '<a class="btn btn-accent btn-xl" href="#/login' + qs({ next: location.hash }) + '">Log in to bid</a>')) +
        '<p class="small muted">Buyer\u2019s premium ' + a.premium + '% + VAT. Bids are binding (demo).</p></div></div>';
    }
    var f = $('#liveFeed');
    f.innerHTML = L.feed.slice(0, 30).map(function (x) { return '<li class="fe ' + x.kind + '"><time>' + fmtTime(x.t) + '</time><span>' + esc(x.text) + '</span></li>'; }).join('');
    var up = $('#liveUpcoming');
    if (up) up.innerHTML = a.lotIds.slice(L.idx + 1, L.idx + 6).map(function (id) { var l = lotById[id]; return '<li><a href="#/lot/' + id + '">' + art(l, 0) + '<span><strong>Lot ' + l.lotNo + '</strong> ' + esc(l.title.slice(0, 60)) + '</span></a></li>'; }).join('') || '<li class="muted">No further lots.</li>';
    var bn = $('#bidNow'); if (bn) bn.onclick = function () { liveBidNow(a); };
    var lr = $('#liveReg'); if (lr) lr.onclick = function () { openRegister(a, function () { renderLiveDynamic(a); }); };
  }
  VIEWS.live = function (r) {
    var a = aucById[r.id]; if (!a) return VIEWS.notfound();
    if (a.kind !== 'live') return { html: '<div class="wrap page">' + empty('This auction does not have a live room right now.', '<a class="btn btn-ghost" href="#/auction/' + a.id + '">Back to the auction</a>') + '</div>', title: 'Live room' };
    var h = house(a);
    var html = '<div class="live-room"><div class="wrap page"><nav class="crumbs light" aria-label="Breadcrumb"><a href="#/auction/' + a.id + '">' + esc(a.title) + '</a> / Live room</nav>' +
      '<header class="live-head"><div><span class="badge live"><span class="dot"></span>Live</span><h1 class="h1">' + esc(a.title) + '</h1><p>' + esc(h.name) + ' \u00b7 ' + esc(h.city) + '</p></div></header>' +
      '<div class="live-grid"><div class="live-left"><div class="video" role="img" aria-label="Saleroom video stream placeholder"><div class="video-inner"><svg viewBox="0 0 200 120" aria-hidden="true"><rect x="0" y="85" width="200" height="35" fill="#000" opacity=".25"/><rect x="80" y="55" width="40" height="32" rx="2" fill="#000" opacity=".35"/><circle cx="100" cy="38" r="11" fill="#000" opacity=".35"/><path d="M84 60 Q100 46 116 60 V70 H84Z" fill="#000" opacity=".35"/><rect x="113" y="48" width="12" height="4" rx="1" transform="rotate(-30 119 50)" fill="#000" opacity=".4"/></svg>' +
      '<span class="video-tag"><span class="dot"></span>LIVE \u00b7 Auctioneer: ' + esc(['M. Ashby', 'J. Okafor', 'L. Brennan', 'S. Varga'][hashSum(a.id) % 4]) + '</span><span class="video-note">Video placeholder (demo)</span></div></div>' +
      '<div id="liveDyn"></div></div>' +
      '<div class="live-right"><section class="feed-box"><h2 class="h4">Auctioneer feed</h2><ol class="feed" id="liveFeed" aria-live="polite" aria-relevant="additions"></ol></section>' +
      '<section class="feed-box"><h2 class="h4">Coming up</h2><ul class="upcoming" id="liveUpcoming"></ul></section></div></div></div></div>';
    return {
      html: html, title: 'Live room: ' + a.title,
      mount: function () {
        renderLiveDynamic(a);
        clearInterval(liveTimer);
        store.set('liveview:' + a.id, Date.now());
        liveTimer = setInterval(function () { store.set('liveview:' + a.id, Date.now()); renderLiveDynamic(a); }, 800);
      },
      cleanup: function () { clearInterval(liveTimer); liveTimer = null; }
    };
  };

  function searchLots(f) {
    var q = (f.q || '').toLowerCase().split(/\s+/).filter(Boolean), now = Date.now();
    return D.lots.filter(function (l) {
      var ph = lotPhase(l);
      if (!f.past && ph === 'closed') return false;
      if (f.cat && l.cat !== f.cat) return false;
      if (f.min && l.high < +f.min) return false;
      if (f.max && l.low > +f.max) return false;
      if (f.closing && !(auc(l).format === 'timed' && ph === 'open' && ls(l).endsAt - now < DAY)) return false;
      if (q.length) { var hay = (l.title + ' ' + l.desc + ' ' + catBySlug[l.cat].name + ' ' + house(auc(l)).name).toLowerCase(); if (!q.every(function (w) { return hay.indexOf(w) >= 0; })) return false; }
      return true;
    });
  }
  VIEWS.search = function (r) {
    var p = r.params, f = { q: p.get('q') || '', cat: p.get('cat') || '', min: p.get('min') || '', max: p.get('max') || '', closing: p.get('closing') === '1', past: p.get('past') === '1', sort: p.get('sort') || 'relevance' };
    var res = searchLots(f);
    var endKey = function (l) { var a = auc(l); return lotPhase(l) === 'closed' ? Infinity : a.format === 'timed' ? ls(l).endsAt : a.startsAt; };
    if (f.sort === 'ending' || f.closing) res.sort(function (x, y) { return endKey(x) - endKey(y); });
    else if (f.sort === 'low') res.sort(function (x, y) { return x.low - y.low; });
    else if (f.sort === 'high') res.sort(function (x, y) { return y.low - x.low; });
    var page = Math.max(1, +p.get('page') || 1), per = 24, total = res.length;
    var shown = res.slice((page - 1) * per, page * per);
    var base = function (pg) { var o = Object.assign({}, f, { closing: f.closing ? 1 : '', past: f.past ? 1 : '', page: pg > 1 ? pg : '', sort: f.sort === 'relevance' ? '' : f.sort }); return '#/search' + qs(o); };
    var html = '<div class="wrap page"><header class="page-head"><h1 class="h1">Search lots</h1></header>' +
      '<form class="search-form card" id="searchForm" role="search"><div class="field grow"><label for="s_q">Keywords</label><input id="s_q" name="q" type="search" value="' + esc(f.q) + '" placeholder="e.g. gold sovereign"></div>' +
      '<div class="field"><label for="s_cat">Category</label><select id="s_cat" name="cat">' + catOptions(f.cat) + '</select></div>' +
      '<div class="field sm"><label for="s_min">Estimate from (\u00a3)</label><input id="s_min" name="min" type="number" min="0" value="' + esc(f.min) + '"></div>' +
      '<div class="field sm"><label for="s_max">Estimate to (\u00a3)</label><input id="s_max" name="max" type="number" min="0" value="' + esc(f.max) + '"></div>' +
      '<div class="field"><label for="s_sort">Sort</label><select id="s_sort" name="sort"><option value="relevance">Relevance</option><option value="ending"' + (f.sort === 'ending' ? ' selected' : '') + '>Ending soonest</option><option value="low"' + (f.sort === 'low' ? ' selected' : '') + '>Estimate: low to high</option><option value="high"' + (f.sort === 'high' ? ' selected' : '') + '>Estimate: high to low</option></select></div>' +
      '<div class="checks"><div class="field check"><input type="checkbox" id="s_closing" name="closing"' + (f.closing ? ' checked' : '') + '><label for="s_closing">Closing within 24 hours</label></div>' +
      '<div class="field check"><input type="checkbox" id="s_past" name="past"' + (f.past ? ' checked' : '') + '><label for="s_past">Include past results</label></div></div>' +
      '<div class="form-actions"><button class="btn btn-accent">Search</button><button type="button" class="btn btn-ghost" id="saveSearch">Save this search</button></div></form>' +
      '<div class="section-head"><p class="muted" role="status">' + plural(total, 'lot') + ' found</p></div>' +
      (shown.length ? '<div class="grid g4 lots">' + shown.map(function (l) { return lotCard(l, { showHouse: true }); }).join('') + '</div>' : empty('No lots match your search. Try fewer keywords or include past results.')) +
      pager(total, page, per, base) + '</div>';
    return {
      html: html, title: 'Search lots',
      mount: function () {
        var form = $('#searchForm');
        var read = function () { return { q: $('#s_q').value.trim(), cat: $('#s_cat').value, min: $('#s_min').value, max: $('#s_max').value, sort: $('#s_sort').value === 'relevance' ? '' : $('#s_sort').value, closing: $('#s_closing').checked ? 1 : '', past: $('#s_past').checked ? 1 : '' }; };
        form.onsubmit = function (e) { e.preventDefault(); go('#/search' + qs(read())); };
        $('#saveSearch').onclick = function () {
          if (!me()) { toast('Log in to save searches.', { link: '#/login' + qs({ next: location.hash }) }); return; }
          var o = read(), h = '#/search' + qs(o);
          var name = [o.q && '\u201c' + o.q + '\u201d', o.cat && catBySlug[o.cat].name, (o.min || o.max) && (o.min ? money(o.min) : '\u00a30') + '\u2013' + (o.max ? money(o.max) : 'any'), o.closing && 'closing soon', o.past && 'incl. past'].filter(Boolean).join(', ') || 'All lots';
          var list = ud(null, true).searches;
          if (list.some(function (x) { return x.hash === h; })) { toast('This search is already saved.'); return; }
          list.unshift({ id: uid(), name: name, hash: h, at: Date.now() }); saveUd();
          toast('Search saved to your account.', { kind: 'good', link: '#/account?tab=searches' });
        };
      },
      refresh: updateLotBindings
    };
  };

  VIEWS.results = function (r) {
    var p = r.params, q = (p.get('q') || '').toLowerCase(), cat = p.get('cat') || '', aid = p.get('auction') || '', sort = p.get('sort') || 'date';
    var words = q.split(/\s+/).filter(Boolean);
    var res = D.lots.filter(function (l) {
      if (lotPhase(l) !== 'closed') return false;
      if (!result(l).sold) return false;
      if (cat && l.cat !== cat) return false;
      if (aid && l.auctionId !== aid) return false;
      if (words.length) { var hay = (l.title + ' ' + l.desc + ' ' + house(auc(l)).name).toLowerCase(); if (!words.every(function (w) { return hay.indexOf(w) >= 0; })) return false; }
      return true;
    });
    if (sort === 'price') res.sort(function (x, y) { return result(y).hammer - result(x).hammer; });
    else res.sort(function (x, y) { return closedAt(y) - closedAt(x); });
    var page = Math.max(1, +p.get('page') || 1), per = 25, total = res.length;
    var base = function (pg) { return '#/results' + qs({ q: p.get('q') || '', cat: cat, auction: aid, sort: sort === 'date' ? '' : sort, page: pg > 1 ? pg : '' }); };
    var html = '<div class="wrap page"><header class="page-head"><h1 class="h1">Price results</h1><p class="muted">Hammer prices achieved in past sales (excluding buyer\u2019s premium).</p></header>' +
      '<form class="search-form card" id="resForm" role="search"><div class="field grow"><label for="r_q">Keywords</label><input id="r_q" type="search" value="' + esc(p.get('q') || '') + '"></div>' +
      '<div class="field"><label for="r_cat">Category</label><select id="r_cat">' + catOptions(cat) + '</select></div>' +
      '<div class="field"><label for="r_sort">Sort</label><select id="r_sort"><option value="date">Most recent</option><option value="price"' + (sort === 'price' ? ' selected' : '') + '>Highest price</option></select></div>' +
      (aid ? '<input type="hidden" id="r_auc" value="' + esc(aid) + '">' : '') +
      '<div class="form-actions"><button class="btn btn-accent">Search results</button></div></form>' +
      (aid ? '<p>Showing results for <a href="#/auction/' + esc(aid) + '">' + esc(aucById[aid] ? aucById[aid].title : aid) + '</a> \u00b7 <a href="#/results">all results</a></p>' : '') +
      '<p class="muted" role="status">' + plural(total, 'result') + '</p>' +
      (total ? '<div class="tbl-wrap"><table class="tbl results"><thead><tr><th scope="col"><span class="sr-only">Image</span></th><th scope="col">Lot</th><th scope="col">Auction house</th><th scope="col">Date</th><th scope="col">Estimate</th><th scope="col">Hammer</th></tr></thead><tbody>' +
        res.slice((page - 1) * per, page * per).map(function (l) { var a = auc(l); return '<tr><td class="thumb-cell">' + art(l, 0) + '</td><td><a href="#/lot/' + l.id + '">' + esc(l.title) + '</a><div class="small muted">' + esc(catBySlug[l.cat].name) + ' \u00b7 ' + esc(a.title) + '</div></td><td>' + esc(house(a).name) + '</td><td>' + fmtDate(closedAt(l), { day: 'numeric', month: 'short', year: 'numeric' }) + '</td><td>' + money(l.low) + '\u2013' + money(l.high) + '</td><td><strong>' + money(result(l).hammer) + '</strong></td></tr>'; }).join('') +
        '</tbody></table></div>' : empty('No results found.')) + pager(total, page, per, base) + '</div>';
    return {
      html: html, title: 'Price results',
      mount: function () {
        var go2 = function () { go('#/results' + qs({ q: $('#r_q').value.trim(), cat: $('#r_cat').value, sort: $('#r_sort').value === 'date' ? '' : $('#r_sort').value, auction: $('#r_auc') ? $('#r_auc').value : '' })); };
        $('#resForm').onsubmit = function (e) { e.preventDefault(); go2(); };
      }
    };
  };

  VIEWS.houses = function () {
    var html = '<div class="wrap page"><header class="page-head"><h1 class="h1">Auction houses</h1><p class="muted">Independent salerooms selling on Gavel &amp; Lot.</p></header><div class="grid g3">' +
      D.houses.map(function (h) {
        var n = D.auctions.filter(function (a) { return a.house === h.id && aStatus(a) !== 'past'; }).length;
        return '<article class="card house-card"><div class="house-mono" aria-hidden="true">' + esc(h.name.replace(/^(The|Maison)\s/, '').split(/\s|&/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('')) + '</div><div class="card-body"><h2 class="card-title"><a href="#/house/' + h.id + '">' + esc(h.name) + '</a></h2>' +
          '<p class="card-meta">' + esc(h.city) + ', ' + esc(h.country) + ' \u00b7 Est. ' + h.founded + '</p><p class="small">' + h.specialties.map(function (s) { return esc(catBySlug[s].name); }).join(' \u00b7 ') + '</p><p class="small muted">' + plural(n, 'upcoming auction') + '</p></div></article>';
      }).join('') + '</div></div>';
    return { html: html, title: 'Auction houses' };
  };
  VIEWS.house = function (r) {
    var h = houseById[r.id]; if (!h) return VIEWS.notfound();
    var as = sortedAuctions().filter(function (a) { return a.house === h.id; });
    var upcoming = as.filter(function (a) { return aStatus(a) !== 'past'; }), past = as.filter(function (a) { return aStatus(a) === 'past'; });
    var results = D.lots.filter(function (l) { return auc(l).house === h.id && lotPhase(l) === 'closed' && result(l).sold; }).sort(function (x, y) { return result(y).hammer - result(x).hammer; }).slice(0, 4);
    var html = '<div class="wrap page"><nav class="crumbs" aria-label="Breadcrumb"><a href="#/houses">Auction houses</a></nav>' +
      '<header class="house-head"><div class="house-mono big" aria-hidden="true">' + esc(h.name.replace(/^(The|Maison)\s/, '').split(/\s|&/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('')) + '</div><div><h1 class="h1">' + esc(h.name) + '</h1><p class="muted">' + esc(h.address) + ', ' + esc(h.country) + '</p></div></header>' +
      '<div class="layout-side reverse"><div><section class="section"><h2 class="h2">Upcoming auctions</h2>' + (upcoming.length ? '<div class="grid g2">' + upcoming.map(auctionCard).join('') + '</div>' : empty('No upcoming auctions.')) + '</section>' +
      (results.length ? '<section class="section"><div class="section-head"><h2 class="h2">Top recent results</h2><a href="#/results' + qs({ q: h.name.split(' ')[0] }) + '">More results</a></div><div class="grid g4 lots">' + results.map(function (l) { return lotCard(l); }).join('') + '</div></section>' : '') +
      (past.length ? '<section class="section"><h2 class="h2">Past auctions</h2><ul class="plain-list">' + past.map(function (a) { return '<li><a href="#/auction/' + a.id + '">' + esc(a.title) + '</a> <span class="muted">' + fmtDate(keyDate(a)) + '</span></li>'; }).join('') + '</ul></section>' : '') +
      '</div><aside class="info-box"><h2 class="h3">About</h2><p>' + esc(h.about) + '</p><dl class="facts col"><div><dt>Founded</dt><dd>' + h.founded + '</dd></div><div><dt>Buyer\u2019s premium</dt><dd>' + h.bp + '% + VAT</dd></div><div><dt>Telephone</dt><dd>' + esc(h.phone) + '</dd></div><div><dt>Specialities</dt><dd>' + h.specialties.map(function (s) { return esc(catBySlug[s].name); }).join(', ') + '</dd></div></dl>' +
      '<a class="btn btn-ghost btn-block" href="#/sell' + qs({ house: h.id }) + '">Request a valuation</a></aside></div></div>';
    return { html: html, title: h.name, refresh: updateLotBindings };
  };

  VIEWS.sell = function (r) {
    var pre = r.params.get('house') || '';
    var html = '<div class="wrap page narrow"><header class="page-head"><p class="eyebrow">Sell with Gavel &amp; Lot</p><h1 class="h1">Request a free valuation</h1><p class="muted">Tell us about your item. A specialist will reply with an auction estimate (demo: your request is saved to your account).</p></header>' +
      (me() ? '' : '<p class="notice">You\u2019ll need to <a href="#/login' + qs({ next: '#/sell' }) + '">log in</a> to submit a request.</p>') +
      '<form class="form card pad-lg" id="sellForm" novalidate>' +
      '<div class="field"><label for="v_title">What is it? <span class="req">*</span></label><input id="v_title" required maxlength="120" placeholder="e.g. Victorian silver tea service"></div>' +
      '<div class="field"><label for="v_cat">Category <span class="req">*</span></label><select id="v_cat" required>' + catOptions('').replace('All categories', 'Choose a category') + '</select></div>' +
      '<div class="field"><label for="v_desc">Description, marks and provenance <span class="req">*</span></label><textarea id="v_desc" rows="5" required></textarea></div>' +
      '<div class="two"><div class="field"><label for="v_dims">Dimensions</label><input id="v_dims" placeholder="e.g. 40 x 30 cm"></div><div class="field"><label for="v_hope">Your price expectation (\u00a3)</label><input id="v_hope" type="number" min="0"></div></div>' +
      '<div class="field"><label for="v_house">Preferred auction house</label><select id="v_house"><option value="">Let Gavel &amp; Lot choose</option>' + D.houses.map(function (h) { return '<option value="' + h.id + '"' + (pre === h.id ? ' selected' : '') + '>' + esc(h.name) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="v_photos">Photographs</label><input id="v_photos" type="file" accept="image/*" multiple aria-describedby="photoHint"><p class="small muted" id="photoHint">Demo: file names are recorded; images are not uploaded.</p></div>' +
      '<p class="form-err" id="sellErr" role="alert"></p><div class="form-actions"><button class="btn btn-accent">Submit for valuation</button></div></form></div>';
    return {
      html: html, title: 'Sell: request a valuation',
      mount: function () {
        $('#sellForm').onsubmit = function (e) {
          e.preventDefault();
          if (!me()) { go('#/login' + qs({ next: '#/sell' })); return; }
          var t = $('#v_title').value.trim(), c = $('#v_cat').value, d = $('#v_desc').value.trim();
          var bad = !t ? 'v_title' : !c ? 'v_cat' : !d ? 'v_desc' : null;
          if (bad) { $('#sellErr').textContent = 'Please complete the required fields.'; $('#' + bad).focus(); $('#' + bad).setAttribute('aria-invalid', 'true'); return; }
          var files = Array.prototype.map.call($('#v_photos').files || [], function (f) { return f.name; });
          ud(null, true).consigns.unshift({ id: uid(), title: t, cat: c, desc: d, dims: $('#v_dims').value, hope: $('#v_hope').value, house: $('#v_house').value, files: files, at: Date.now(), status: 'Received \u2014 a specialist will reply within 5 working days' });
          saveUd();
          notify(session, 'Valuation request received: \u201c' + t + '\u201d.', '#/account?tab=consign', 'good');
          go('#/account?tab=consign');
        };
      }
    };
  };

  function authView(mode) {
    return function (r) {
      var next = r.params.get('next') || '#/account';
      if (next.indexOf('#/login') === 0 || next.indexOf('#/signup') === 0) next = '#/account';
      if (me()) return { html: '<div class="wrap page narrow">' + empty('You are logged in as ' + esc(me().name) + '.', '<a class="btn btn-accent" href="#/account">My account</a> <button class="btn btn-ghost" id="logout">Log out</button>') + '</div>', title: 'Account', mount: function () { $('#logout').onclick = logout; } };
      var su = mode === 'signup';
      var html = '<div class="wrap page narrow"><div class="auth card pad-lg"><h1 class="h1">' + (su ? 'Create an account' : 'Log in') + '</h1>' +
        '<p class="notice">Demo only: accounts are stored in this browser\u2019s localStorage. Do not use a real password.</p>' +
        '<form class="form" id="authForm" novalidate>' +
        (su ? '<div class="field"><label for="u_name">Full name</label><input id="u_name" autocomplete="name" required></div>' : '') +
        '<div class="field"><label for="u_email">Email</label><input id="u_email" type="email" autocomplete="email" required></div>' +
        '<div class="field"><label for="u_pass">Password' + (su ? ' (6+ characters)' : '') + '</label><input id="u_pass" type="password" autocomplete="' + (su ? 'new-password' : 'current-password') + '" required minlength="6"></div>' +
        (su ? '<div class="field check"><input type="checkbox" id="u_terms"><label for="u_terms">I agree to the Gavel &amp; Lot terms of use (demo).</label></div>' : '') +
        '<p class="form-err" id="authErr" role="alert"></p><div class="form-actions"><button class="btn btn-accent btn-block">' + (su ? 'Create account' : 'Log in') + '</button></div></form>' +
        '<p class="small">' + (su ? 'Already registered? <a href="#/login' + qs({ next: next }) + '">Log in</a>' : 'New to Gavel &amp; Lot? <a href="#/signup' + qs({ next: next }) + '">Create an account</a>') + '</p></div></div>';
      return {
        html: html, title: su ? 'Sign up' : 'Log in',
        mount: function () {
          $('#authForm').onsubmit = function (e) {
            e.preventDefault();
            var err = function (m, id) { $('#authErr').textContent = m; if (id) { $('#' + id).focus(); $('#' + id).setAttribute('aria-invalid', 'true'); } };
            var email = $('#u_email').value.trim().toLowerCase(), pass = $('#u_pass').value;
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return err('Enter a valid email address.', 'u_email');
            if (su) {
              var name = $('#u_name').value.trim();
              if (!name) return err('Enter your name.', 'u_name');
              if (pass.length < 6) return err('Password must be at least 6 characters.', 'u_pass');
              if (!$('#u_terms').checked) return err('Please accept the terms.', 'u_terms');
              if (users[email]) return err('An account with this email already exists. Log in instead.', 'u_email');
              users[email] = { name: name, email: email, pass: pass, created: Date.now() };
              store.set('users', users);
            } else {
              if (!users[email] || users[email].pass !== pass) return err('Email or password not recognised.', 'u_pass');
            }
            session = email; store.set('session', session); markSeen();
            toast(su ? 'Welcome to Gavel & Lot, ' + users[email].name.split(' ')[0] + '.' : 'Welcome back, ' + users[email].name.split(' ')[0] + '.', { kind: 'good', ms: 3000 });
            go(next);
          };
        }
      };
    };
  }
  VIEWS.login = authView('login');
  VIEWS.signup = authView('signup');
  function logout() { session = null; store.del('session'); bellOpen = false; toast('You have logged out.', { ms: 2500 }); go('#/'); }

  VIEWS.account = function (r) {
    if (!me()) return { html: '<div class="wrap page narrow">' + empty('Log in to see your account.', '<a class="btn btn-accent" href="#/login' + qs({ next: '#/account' }) + '">Log in</a> <a class="btn btn-ghost" href="#/signup' + qs({ next: '#/account' }) + '">Sign up</a>') + '</div>', title: 'My account' };
    var u = ud(), tab = r.params.get('tab') || 'overview';
    var active = u.bids.map(function (id) { return lotById[id]; }).filter(function (l) { return l && lotPhase(l) !== 'closed'; });
    var winning = active.filter(function (l) { return ls(l).leader === session; });
    var watch = u.watch.map(function (id) { return lotById[id]; }).filter(Boolean);
    var regs = Object.keys(u.regs).map(function (id) { return aucById[id]; }).filter(Boolean);
    var unread = u.notifs.filter(function (x) { return !x.read; }).length;
    var tabs = [['overview', 'Overview'], ['watching', 'Watching (' + watch.length + ')'], ['bids', 'Bids (' + active.length + ')'], ['won', 'Won (' + u.won.length + ')'], ['auctions', 'Registrations (' + regs.length + ')'], ['searches', 'Saved searches (' + u.searches.length + ')'], ['notifications', 'Notifications' + (unread ? ' (' + unread + ')' : '')], ['consign', 'Valuations (' + u.consigns.length + ')']];
    function bidRow(l) {
      var s = ls(l), a = auc(l), win = s.leader === session;
      return '<tr><td class="thumb-cell">' + art(l, 0) + '</td><td><a href="#/lot/' + l.id + '">Lot ' + l.lotNo + ': ' + esc(l.title) + '</a><div class="small muted">' + esc(a.title) + '</div></td><td>' + money(s.cur) + '</td><td>' + (s.umax[session] ? money(s.umax[session]) : '\u2014') + '</td><td>' + (a.format === 'timed' ? '<span class="timer" data-lotend="' + l.id + '" data-ends="' + s.endsAt + '"></span>' : fmtDate(a.startsAt, { day: 'numeric', month: 'short' })) + '</td><td>' + (win ? '<span class="pill good">Winning</span>' : '<span class="pill bad">Outbid</span>') + '</td></tr>';
    }
    var body = '';
    if (tab === 'overview') {
      body = '<div class="stats">' + [['Watching', watch.length, 'watching'], ['Active bids', active.length, 'bids'], ['Winning', winning.length, 'bids'], ['Won', u.won.length, 'won'], ['Registrations', regs.length, 'auctions'], ['Unread', unread, 'notifications']].map(function (x) { return '<a class="stat card" href="#/account?tab=' + x[2] + '"><span class="stat-n">' + x[1] + '</span><span class="stat-l">' + x[0] + '</span></a>'; }).join('') + '</div>' +
        '<section class="section"><h2 class="h3">Recent notifications</h2>' + (u.notifs.length ? '<ul class="notif-list">' + u.notifs.slice(0, 5).map(notifLi).join('') + '</ul>' : '<p class="muted">Nothing yet. Watch a lot or place a bid to get started.</p>') + '</section>' +
        '<section class="section"><h2 class="h3">Your details</h2><dl class="facts"><div><dt>Name</dt><dd>' + esc(me().name) + '</dd></div><div><dt>Email</dt><dd>' + esc(me().email) + '</dd></div><div><dt>Member since</dt><dd>' + fmtDate(me().created) + '</dd></div></dl><button class="btn btn-ghost" id="logout">Log out</button></section>';
    } else if (tab === 'watching') {
      body = watch.length ? '<div class="grid g4 lots">' + watch.map(function (l) { return lotCard(l, { showHouse: true }); }).join('') + '</div>' : empty('You are not watching any lots.', '<a class="btn btn-ghost" href="#/search">Find lots</a>');
    } else if (tab === 'bids') {
      body = active.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th scope="col"><span class="sr-only">Image</span></th><th scope="col">Lot</th><th scope="col">Current</th><th scope="col">Your max</th><th scope="col">Closes</th><th scope="col">Status</th></tr></thead><tbody>' + active.map(bidRow).join('') + '</tbody></table></div>' : empty('No active bids.');
    } else if (tab === 'won') {
      var gt = 0;
      body = u.won.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th scope="col">Lot</th><th scope="col">Hammer</th><th scope="col">Premium</th><th scope="col">VAT on premium</th><th scope="col">Invoice total</th></tr></thead><tbody>' +
        u.won.map(function (w) { var inv = invoice(w.hammer, w.bp); gt += inv.total; return '<tr><td><a href="#/lot/' + w.lotId + '">' + esc(w.title) + '</a><div class="small muted">' + esc(w.house) + ' \u00b7 ' + esc(w.auction) + ' \u00b7 ' + fmtDate(w.at) + '</div></td><td>' + moneyP(inv.hammer) + '</td><td>' + moneyP(inv.prem) + ' <span class="muted small">(' + w.bp + '%)</span></td><td>' + moneyP(inv.vat) + '</td><td><strong>' + moneyP(inv.total) + '</strong></td></tr>'; }).join('') +
        '</tbody><tfoot><tr class="tot"><td colspan="4">Total due</td><td>' + moneyP(gt) + '</td></tr></tfoot></table></div><p class="small muted">VAT at 20% is charged on the buyer\u2019s premium only. Demo invoices; no payment is taken.</p>' : empty('You haven\u2019t won any lots yet.');
    } else if (tab === 'auctions') {
      body = regs.length ? '<ul class="plain-list">' + regs.map(function (a) { return '<li><a href="#/auction/' + a.id + '">' + esc(a.title) + '</a> <span class="muted">' + esc(house(a).name) + ' \u00b7 ' + aucWhen(a) + '</span> ' + statusBadge(a) + '</li>'; }).join('') + '</ul>' : empty('You haven\u2019t registered for any auctions.', '<a class="btn btn-ghost" href="#/auctions">Browse auctions</a>');
    } else if (tab === 'searches') {
      body = u.searches.length ? '<ul class="plain-list">' + u.searches.map(function (x) { return '<li><a href="' + esc(x.hash) + '">' + esc(x.name) + '</a> <span class="muted small">saved ' + fmtDate(x.at) + '</span> <button class="linkish" data-del-search="' + x.id + '">Remove</button></li>'; }).join('') + '</ul>' : empty('No saved searches.', '<a class="btn btn-ghost" href="#/search">Search lots</a>');
    } else if (tab === 'notifications') {
      body = u.notifs.length ? '<button class="btn btn-ghost btn-sm" id="readAll">Mark all read</button><ul class="notif-list">' + u.notifs.map(notifLi).join('') + '</ul>' : empty('No notifications.');
    } else if (tab === 'consign') {
      body = (u.consigns.length ? '<ul class="consign-list">' + u.consigns.map(function (c) { return '<li class="card pad"><h3 class="h4">' + esc(c.title) + '</h3><p class="small muted">' + esc(catBySlug[c.cat] ? catBySlug[c.cat].name : '') + ' \u00b7 submitted ' + fmtDT(c.at) + (c.house ? ' \u00b7 ' + esc(houseById[c.house].name) : '') + '</p><p>' + esc(c.desc) + '</p><p class="pill">' + esc(c.status) + '</p></li>'; }).join('') + '</ul>' : empty('No valuation requests yet.')) + '<p><a class="btn btn-accent" href="#/sell">New valuation request</a></p>';
    }
    function notifLi(x) { return '<li class="' + (x.read ? '' : 'unread') + ' ' + x.kind + '"><a href="' + esc(x.link || '#/account') + '">' + esc(x.msg) + '</a><time>' + fmtDT(x.t) + '</time></li>'; }
    var html = '<div class="wrap page"><header class="page-head"><h1 class="h1">My account</h1><p class="muted">Signed in as ' + esc(me().name) + ' (demo account)</p></header>' +
      '<nav class="tabs" aria-label="Account sections">' + tabs.map(function (t) { return '<a href="#/account?tab=' + t[0] + '"' + (t[0] === tab ? ' aria-current="page"' : '') + '>' + t[1] + '</a>'; }).join('') + '</nav><div class="tab-body">' + body + '</div></div>';
    var lastSig = '';
    return {
      html: html, title: 'My account',
      mount: function () {
        lastSig = winning.length + '|' + active.length + '|' + u.won.length + '|' + u.notifs.length + '|' + u.searches.length + '|' + u.watch.length;
        var lo = $('#logout'); if (lo) lo.onclick = logout;
        var ra = $('#readAll'); if (ra) ra.onclick = function () { ud(null, true).notifs.forEach(function (x) { x.read = true; }); saveUd(); render(true); };
        $$('[data-del-search]').forEach(function (b) { b.onclick = function () { var fu = ud(null, true); fu.searches = fu.searches.filter(function (x) { return x.id !== b.getAttribute('data-del-search'); }); saveUd(); render(true); }; });
        if (tab === 'notifications') { ud(null, true).notifs.forEach(function (x) { x.read = true; }); saveUd(); }
      },
      refresh: function () {
        var cu = ud();
        var act = cu.bids.map(function (id) { return lotById[id]; }).filter(function (l) { return l && lotPhase(l) !== 'closed'; });
        var sg = act.filter(function (l) { return ls(l).leader === session; }).length + '|' + act.length + '|' + cu.won.length + '|' + cu.notifs.length + '|' + cu.searches.length + '|' + cu.watch.length;
        if (sg !== lastSig) render(true);
        else updateLotBindings();
      }
    };
  };

  VIEWS.category = function (r) { location.replace('#/search' + qs({ cat: r.id })); return { html: '' }; };
  VIEWS.notfound = function () { return { html: '<div class="wrap page">' + empty('Sorry, we couldn\u2019t find that page.', '<a class="btn btn-accent" href="#/">Go home</a>') + '</div>', title: 'Not found' }; };

  /* ---------- clock ---------- */
  function tickTimers() {
    var now = Date.now();
    $$('[data-ends]').forEach(function (el) {
      var left = +el.getAttribute('data-ends') - now;
      el.textContent = left > 0 ? (el.classList.contains('timer') ? '' : 'ends in ') + countdown(left) : 'Closed';
      el.classList.toggle('urgent', left > 0 && left < 2 * MIN);
      el.classList.toggle('soon', left > 0 && left < HOUR);
    });
  }
  setInterval(function () {
    var changed = isLeader() ? competitorTick() : false;
    if (changed && viewRefresh) viewRefresh();
    else if (viewRefresh && route.name === 'lot') viewRefresh();
    tickTimers();
  }, 1000);

  window.addEventListener('hashchange', function () { if (!location.hash || location.hash.indexOf('#/') === 0) render(); });
  $('.skip').addEventListener('click', function (e) { e.preventDefault(); $('#main').focus(); });
  // keep several open tabs in step
  window.addEventListener('storage', function (e) {
    if (e.key === NS + 'lots' && e.newValue) { try { LS = JSON.parse(e.newValue); } catch (x) { return; } if (viewRefresh) viewRefresh(); }
    else if (e.key === NS + 'session') { session = e.newValue ? JSON.parse(e.newValue) : null; markSeen(); render(true); }
    else if (e.key === NS + 'users' && e.newValue) { try { users = JSON.parse(e.newValue); } catch (x) {} }
    else if (e.key === NS + 'live' && e.newValue) { try { LIVE = JSON.parse(e.newValue); } catch (x) {} }
    else if (e.key && e.key.indexOf(NS + 'u:') === 0) {
      var em = e.key.slice(NS.length + 2); delete udCache[em];
      if (em === session) {
        ud().notifs.forEach(function (x) { if (!seenNotifs[x.id]) { seenNotifs[x.id] = 1; if (!x.read) toast(x.msg, { link: x.link, kind: x.kind }); } });
        renderBell();
        if (route.name === 'account' && !$('.modal-backdrop')) render(true);
      }
    }
  });
  render();
  if (refreshedNotice) toast('The demo auctions have been refreshed with new closing times. Your account, watch list and won lots are kept.', { ms: 7000 });
})();
