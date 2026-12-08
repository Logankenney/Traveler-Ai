(function () {
  'use strict';
  if (location.protocol !== 'https:' || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { }); });
  var prompt = null, btn = document.getElementById('install-app');
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); prompt = e; if (btn) btn.hidden = false; });
  if (btn) btn.addEventListener('click', function () { if (!prompt) return; prompt.prompt(); prompt.userChoice.finally(function () { prompt = null; btn.hidden = true; }); });
  window.addEventListener('appinstalled', function () { if (btn) btn.hidden = true; });
  function net() { var n = document.getElementById('offline-note'); if (n) n.hidden = navigator.onLine; }
  window.addEventListener('online', net); window.addEventListener('offline', net); net();
})();
