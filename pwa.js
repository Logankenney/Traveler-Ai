// Traveler Ai as an installed app (Rev 3, 2026-12-04): on the website (https) the service worker keeps the site's files on
// the device so it opens offline, and "Install app" puts Traveler Ai on the home screen or desktop where the browser
// offers it. The Windows app (served from 127.0.0.1) and file:// pages skip all of this.
(function () {
  'use strict';
  if (location.protocol !== 'https:' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* the site works without it */ }); });
  var prompt = null, btn = document.getElementById('install-app');
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); prompt = e; if (btn) btn.hidden = false; });
  if (btn) btn.addEventListener('click', function () { if (!prompt) return; prompt.prompt(); prompt.userChoice.finally(function () { prompt = null; btn.hidden = true; }); });
  window.addEventListener('appinstalled', function () { if (btn) btn.hidden = true; });
  function net() { var n = document.getElementById('offline-note'); if (n) n.hidden = navigator.onLine; }
  window.addEventListener('online', net); window.addEventListener('offline', net); net();
})();
