/* Pre-paint theme (pkg7 E1): sets <html data-theme> from the device's saved choice before first paint, so a chosen theme never
   flashes the other one. External (not inline) because the CSP allows script-src 'self' only; the service worker precaches it
   and its bytes version the cache (scripts/sw-plugin.mjs). Never throws: on any error it does nothing and main.tsx applies
   the device theme. Same rules as src/lib/theme.ts (resolveTheme). */
(function () {
  try {
    var c = localStorage.getItem('ledger_next_theme_v1')
    var t = c === 'light' || c === 'dark' ? c : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    document.documentElement.dataset.theme = t
    if (c === 'light' || c === 'dark') {
      var m = document.querySelectorAll('meta[name="theme-color"]')
      for (var i = 0; i < m.length; i++) m[i].setAttribute('content', t === 'dark' ? '#14181a' : '#f8fbfc')
    }
  } catch (e) { /* private mode or no matchMedia: the app sets the device theme */ }
})()
/* The CRM's Look (colorway and font set), before first paint: only the CRM's page carries <meta name="crm-looks">, so the Ledger does
   nothing here. Its data-looks lists the colorways this build has, each with its two bar colours (src/lib/crm-look-list.ts), so a new one needs
   no edit here and an unknown or removed one is today's look. Today's look adds nothing. Same rules as src/lib/crmLook.ts. */
;(function () {
  try {
    var sheet = document.querySelector('meta[name="crm-looks"]')
    if (!sheet) return
    var v = JSON.parse(localStorage.getItem('ll_crm_look_v1') || 'null')
    if (!v) return
    var data = document.documentElement.dataset
    var bar = null
    var looks = (sheet.getAttribute('data-looks') || '').split(',')
    for (var n = 0; n < looks.length; n++) {
      var one = /^([a-z][a-z0-9]*) (#[0-9a-f]{6}) (#[0-9a-f]{6})$/.exec(looks[n])
      if (one && one[1] === v.look) bar = [one[2], one[3]]
    }
    var font = v.font === 'jakarta' || v.font === 'geist' || v.font === 'space' ? v.font : null
    if (!bar && !font) return
    if (font) data.font = font
    if (bar) {
      data.look = v.look
      data.barLight = bar[0]
      data.barDark = bar[1]
      var c = localStorage.getItem('ledger_next_theme_v1')
      var m = document.querySelectorAll('meta[name="theme-color"]')
      for (var i = 0; i < m.length; i++) {
        var own = c === 'light' || c === 'dark' ? c : (m[i].getAttribute('media') || '').indexOf('dark') >= 0 ? 'dark' : 'light'
        m[i].setAttribute('content', own === 'dark' ? bar[1] : bar[0])
      }
    }
    var link = document.createElement('link')
    link.id = 'crm-looks'
    link.rel = 'stylesheet'
    link.href = sheet.content
    link.setAttribute('blocking', 'render')
    document.head.appendChild(link)
  } catch (e) { /* unreadable: today's look */ }
})()
