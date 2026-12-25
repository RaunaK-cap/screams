import { defineConfig, exports } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'scream-jar',
    compatibilityDate: '2026-12-01',
    entrypoint: 'worker/index.ts',
    domains: ['screamsyour.thoughts.rest'],
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    exports: {
      LobbyRoom: exports.durableObject({ storage: 'sqlite' }),
    },
  },
})
