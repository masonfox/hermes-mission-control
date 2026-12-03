// Mission Control has no legacy web-dashboard UI: this manifest exists to mount plugin_api.py, which the
// Desktop/Webapp half calls through ctx.rest. The dashboard still loads the entry, so register an empty page.
(function () {
  var plugins = window.__HERMES_PLUGINS__
  if (plugins && typeof plugins.register === 'function') {
    plugins.register('hermes-mission-control', function MissionControlDashboardPlaceholder() {
      return null
    })
  }
})()
