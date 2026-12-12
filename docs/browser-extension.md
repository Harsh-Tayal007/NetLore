# Chromium extension

Run this from the NetLore root. The default build targets `http://127.0.0.1:3000`.

```powershell
npm run extension:build
```

1. In Chrome visit `chrome://extensions`, or in Edge visit `edge://extensions`. Enable Developer mode, choose Load unpacked, and select `out/extension`.
2. Copy the installed ID. Set `NETLORE_EXTENSION_ORIGIN=chrome-extension://<id>` in `.env.local` and restart NetLore. Apply migrations first with `npm run db:migrate`.
3. Sign in, open the extension on a website, and choose Connect account. Approve in the opened NetLore tab. Return to the popup within five minutes and choose Complete connection.
4. Edit the title, note, collection, or tags and choose Save bookmark. The context menu opens the same form for a selected link. Account → Browser extension revokes access. Connections expire after 30 days.

For production, build against the exact HTTPS origin using `node .\scripts\build-extension.mjs https://your-netlore-origin`. Configure that installation's extension ID on the target instance. The generated manifest grants access to one host, the active tab, storage, and the link context menu. Browser port matching is host-wide; the configured origin determines the API destination.

Approval binds a one-use SHA-256 challenge to the signed-in account. The raw verifier remains in extension session storage until redeemed. A separately generated bearer credential can list collection names or save a bookmark. PostgreSQL stores its hash, and every operation checks expiry or revocation and uses the existing owner-scoped Library transaction. Remote analytics, browser cookies, and background history collection are absent.
