# AC27 proof (Q7): the deep link survives a reload on the host router

Built and run outside the repo (needs `react@19.3.0 react-dom@19.3.0 react-router@8.4.0 nanostores@1.4.2 @nanostores/react esbuild playwright-core`,
and a symlink `hermes-src -> ~/.hermes/hermes-agent/apps/desktop/src`). `app.tsx` mounts the REAL host `app/routes.ts` and
`contrib/plugin-scan-state.ts` (including the t_48979450 fix, `routeSessionIdToResume`) under a real react-router 8.4.0 `HashRouter`,
with the route table in the order of `app/contrib/surfaces.tsx` (index, `:sessionId`, contributed routes) and the plugin route registering
400 ms after load, like the disk-plugin scan. `result.txt` is the output: cold load + 3 reloads of
`#/mission-control?report=<job>&run=<run>` stay on Mission Control with both params readable; the same URL WITHOUT the fix is bounced to a
new chat (so the harness detects the bug); the fallback path form `#/mission-control/reports/<job>/<run>` never matches the plugin route
(contributed routes are one exact segment), so it was never a viable fallback.
Not a live check: ai.foxnas.net needs a login the dev bot does not have. The bare `#/mission-control` reload was verified live by Mason on t_48979450.
