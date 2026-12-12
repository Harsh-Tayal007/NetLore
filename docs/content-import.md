# Editorial fandom content imports

The manifest records proposed public content in versioned JSON. It can create a new fandom draft, taxonomy, resource proposals, Archive drafts, and creator drafts. It preserves an existing fandom's draft and revision history. The directory, fandom, and creator review queues keep their independent publication requirements.

For the release-candidate batch, use the [bulk onboarding commands and review guide](content/initial/README.md). The Gintama manifest below is the original single-fandom importer example. Bulk onboarding preserves the current Gintama publication.

## Local operation

Use the existing loopback runtime and migration databases. Apply migration 031 and sign in as an owner or admin. From that browser session, copy only the local `netlore.session_token` cookie as a `name=value` pair. Treat it as a password.

```powershell
npm run fandom:import -- validate docs/content/gintama.json
npm run db:migrate
$env:NETLORE_IMPORT_COOKIE = Read-Host -MaskInput 'Local NetLore session cookie (name=value)'
try {
  npm run fandom:import -- plan docs/content/gintama.json
  if ($LASTEXITCODE -ne 0) { throw 'Review the plan before applying.' }
  npm run fandom:import -- apply docs/content/gintama.json
} finally {
  Remove-Item Env:NETLORE_IMPORT_COOKIE -ErrorAction SilentlyContinue
}
```

Run the plan line by itself to review its receipt before applying. Apply plans again and uses one database transaction. A rejected write or conflicting record rolls back the transaction. An association awaiting publication is reported separately. After the directory or Archive target is independently published, rerun the importer to propose the association for review. For an existing creator draft, add the Fandom link in Creator management after the Fandom is published to preserve manual edits.

## Gintama

The manifest includes Anime & Manga and related community taxonomy, a Gintama draft with Japanese aliases and local wave artwork, four directory proposals, two documented release-history entries, and the official Gintama channel. A second authorized reviewer approves each draft through the usual staff tools. Directory proposals stay subject to existing rate limits.

Sources include the [anime studio](https://www.bn-pictures.co.jp/gintama/), [VIZ](https://www.viz.com/gin-tama), [Shueisha](https://books.shueisha.co.jp/items/contents.html?isbn=4-08-873623-0), the [Gintama subreddit](https://www.reddit.com/r/Gintama/), the [Sunrise film catalog](https://www.sunrise-inc.co.jp/international/work/detail.php?cid=419), and the [studio’s channel announcement](https://www.bn-pictures.co.jp/news/news_detail.html?id=21780&page=top).

Candidate wiki, MyAnimeList, and AniList pages could not be confirmed through the available source check. Sakuga Blog awaits a specific sourced connection. The running-joke and parody candidates lack adequate origin evidence. The manifest records none of these as network observations or verified meme origins.
