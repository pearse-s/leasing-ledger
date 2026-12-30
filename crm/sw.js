/* The CRM's service worker. Template: crm-sw-plugin.mjs fills the double-underscore token below at build. It does three things and nothing else:
   - push: shows the notification the am-notify sender's payload carries ({title, body, url, tag}, end-to-end encrypted to this device).
   - a tap on one: focuses an open CRM window and tells it the address (crm/main goes there, or asks first while something is half typed), or opens one. Only an address inside the CRM is taken; anything else is the CRM's front page.
   - share: what another app shares with the CRM arrives as a POST to BASE + 'share' (app/crm.webmanifest share_target). It is kept on this phone only
     (src/data/crmShared.ts reads and removes it) and the page opens on the share sheet. Nothing is sent anywhere, and no shared word is put in an address or a log.
     What a page of another site posts there is not kept (the sheet refuses the ones that hide where they come from: src/crmShareHost).
   It never keeps a page or a file of the app and answers no other request, so a new publish shows at once. A new version takes over at once; the page does not reload for it.
   Its scope (…/crm/) is narrower than the old page's worker (…/leasing-ledger/), so the browser gives the CRM's windows to this one. */
var BASE = '/leasing-ledger/crm/';
var SHARE = BASE + 'share';
var KEPT = 'crm-shared';
var MAX = 200 * 1024 * 1024; // lib/crmFiles UPLOAD_MAX: a bigger file could not be saved, so it is named, not kept

self.addEventListener('install', function (e) {
  self.skipWaiting();
  // where the browser can: reading requests do not even wake this worker
  if (e.addRoutes) e.waitUntil(Promise.resolve(e.addRoutes({ condition: { requestMethod: 'GET' }, source: 'network' })).catch(function () {}));
});
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

/* Where a tap goes: always a page of the CRM (data/appSwitch CRM_APP_ROUTES). */
function crmUrl(u) {
  var home = new URL(BASE, self.location.origin).href;
  try {
    var x = new URL(typeof u === 'string' ? u : '', home);
    if (x.origin === self.location.origin && x.pathname === BASE && /^#\/(crm|mail|search|people|sync)(?=[/?]|$)/.test(x.hash)) return home + x.hash;
  } catch (err) { /* no address: the front page */ }
  return home + '#/crm'; // never bare: without a # an open window would load again whole
}

/* The page answers at once that it heard, and moves by itself. No answer = a window from before this worker, or one still loading: it is moved from here. */
function tell(win, url) {
  return new Promise(function (done) {
    var line = new MessageChannel(), t = setTimeout(function () { done(false); }, 2000);
    line.port1.onmessage = function () { clearTimeout(t); done(true); };
    win.postMessage({ open: new URL(url).hash }, [line.port2]);
  });
}

self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  if (!d || typeof d !== 'object') d = {};
  e.waitUntil(self.registration.showNotification(typeof d.title === 'string' && d.title ? d.title : 'Your CRM', {
    body: typeof d.body === 'string' ? d.body : '',
    tag: typeof d.tag === 'string' && d.tag ? d.tag : 'crm',
    renotify: true, // a second note about the same thing replaces the first one and still makes itself heard
    icon: BASE + 'app/icons/icon-192.png',
    data: { url: crmUrl(d.url) }
  }));
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = crmUrl(e.notification.data && e.notification.data.url);
  var home = new URL(BASE, self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c.url.indexOf(home) === 0 && 'focus' in c) {
        return c.focus().then(function (w) {
          var t = w || c;
          if (t.url === url) return t;
          return tell(t, url).then(function (heard) {
            // navigate() refuses a window this worker does not control yet; the focused one is still the right place
            return heard || !('navigate' in t) ? t : t.navigate(url).catch(function () { return t; });
          });
        });
      }
    }
    return self.clients.openWindow(url);
  }));
});

var text = function (f, k) { var v = f.get(k); return typeof v === 'string' ? v : ''; };
/* One share at a time is kept; a new one takes the place of the last, which goes first: a share that cannot be read never shows the one before it.
   A record that says `pending` stands there while the files are written, so no other window takes the store for a broken one. The words and the names are inside the stored record, the files under numbers. */
function keep(req) {
  var at = Date.now(), c;
  return caches.delete(KEPT).then(function () { return caches.open(KEPT); }).then(function (x) {
    c = x;
    return c.put(SHARE + '/what', new Response(JSON.stringify({ at: at, pending: true })));
  }).then(function () { return req.formData(); }).then(function (f) {
    var files = f.getAll('files').filter(function (x) { return typeof x !== 'string'; });
    return Promise.all(files.map(function (x, i) {
      var line = { name: x.name, type: x.type, size: x.size, kept: true };
      if (x.size > MAX) { line.kept = false; return line; }
      return c.put(SHARE + '/' + i, new Response(x)).then(function () { return line; }, function () { line.kept = false; return line; });
    })).then(function (lines) {
      return c.put(SHARE + '/what', new Response(JSON.stringify({ at: at, title: text(f, 'title'), text: text(f, 'text'), url: text(f, 'url'), files: lines })));
    });
  });
}
/* A page of another site can post a form here too. Android's own share has no referrer, or one that is no web address: only a web address that is not ours is refused. */
function foreign(req) {
  return [req.referrer, req.headers.get('origin')].some(function (u) { return /^https?:/.test(u || '') && new URL(u).origin !== self.location.origin; });
}
var last = Promise.resolve();

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'POST') return;
  var url = new URL(e.request.url);
  if (url.origin !== self.location.origin || url.pathname !== SHARE) return;
  var home = new URL(BASE, self.location.origin).href;
  if (foreign(e.request)) { e.respondWith(Response.redirect(home + '#/crm', 303)); return; }
  // when it could not be kept the page still opens, and says so
  last = last.then(function () { return keep(e.request); }).catch(function () { console.warn('[crm] a share could not be kept on this phone'); return caches.delete(KEPT); }).catch(function () {});
  e.respondWith(last.then(function () { return Response.redirect(home + '#/crm?new=share', 303); }));
});
