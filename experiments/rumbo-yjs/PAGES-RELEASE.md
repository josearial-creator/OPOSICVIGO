# Cloudflare Pages: optional local recovery interface
The existing Pages command prepares .pages-output. Append:
```sh
 && sh scripts/build-pages-rehearsal.sh
```
Only the generated Pages output changes; existing static source and Vercel are untouched. The build fails if compilation fails or expected HTML/cache anchors are missing. No production data is read during build. The new interface remains opt-in and local-only. Validate the preview before applying the same command to production.