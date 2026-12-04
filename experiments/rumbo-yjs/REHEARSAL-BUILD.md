# Local rehearsal build

Use Node.js 22+ and the locked dependencies in this directory:

```sh
npm ci --ignore-scripts --no-audit --no-fund
node build-rehearsal.mjs
```

The standalone ESM bundle contains the local-only migration and portable file verification interface. No CDN or network sync is used by this tool. CI publishes the exact compiled bundle as an artifact and exercises its download/verification flow in two browser contexts. Do not copy credentials or real data into the repository.

## Release gate

The production HTML and service worker remain unchanged until the generated bundle can be delivered and verified with the production shell. The optional loader belongs after copias.js. Deploy both loader and bundle together; do not make an absent generated asset mandatory in the service worker cache. Test existing backups, offline behavior and file download before releasing. The rehearsal is not a migration cutover and excludes remote-only stores.
