// Runs in <head> so the saved or system theme is set before first paint.
(function () {
  var saved = null;
  try { saved = localStorage.getItem('ledger-theme'); } catch (e) { /* storage blocked */ }
  var dark = saved ? saved === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
