# Local storage maintenance

Measurements are logical file bytes and exclude symbolic links and junctions. A running development server can change the totals during measurement.

| Project | Before | After the build | Verified removal |
| --- | ---: | ---: | ---: |
| NetLore | 9,067,429,935 | 7,334,394,189 | 1,687,942,015 |
| AniZuya | 6,450,553,615 | 5,062,454,297 | 1,388,099,318 |

The cleanup reclaimed 3,076,041,333 logical bytes. NetLore’s total also reflects changes to generated files during verification.

NetLore’s largest directories were `.next` (4,659,686,873 bytes), `out` (3,069,874,193), `.next-production` (818,184,798) and `node_modules` (507,798,911). AniZuya’s were `.npm-cache` (3,190,364,342), `.next` (2,090,476,527), `node_modules` (853,907,516) and `.playwright-browsers` (304,936,468).

## Removed directories

From `D:\LanguageFiles1\Personal_projects\Netlore stuff\Netlore\out`, the following `phase7-pg-` directories contained only a stopped disposable cluster and its log.

```text
phase7-pg-10b46cc6f25742a79edb39ef6d1d306d
phase7-pg-24fd9739ee1c440dbbc760fbdc814ef5
phase7-pg-4533d373169b4319a7dea815bcc4b405
phase7-pg-458fd1716fa04dd29743df71437a8a6d
phase7-pg-543bda18ae9649a48159f4f5470d8a3d
phase7-pg-54a6278c6a424240a183254012d5bdad
phase7-pg-5539ed4c44494fe99c9b915101536383
phase7-pg-571523d0691446c69b3354b964f72c6d
phase7-pg-6826f1fb77de4dbca2dd48b3824c82ba
phase7-pg-6f2f2fad85bd481c915d11abd3702f43
phase7-pg-8ba9dd0786424375b3f24156e3e63290
phase7-pg-a03bc68c7a5b445593d9ade764dfb0d5
phase7-pg-c4c3f717b42445bca089f228f29503bb
phase7-pg-d9af7a5b114e4c27826f8aed6e6c7481
phase7-pg-eb77c78b11374376bc86101342233393
phase7-pg-f20cfd75624945e6a2fa453b432c8731
```

AniZuya removal was limited to `D:\LanguageFiles1\Personal_projects\Anizuya\.npm-cache\_cacache`. The parent also contained local project artifacts and database files. Refill the npm download cache before using it for offline installs. Both projects’ active Next.js caches and installed packages were retained. Six older NetLore fixture directories contain backup evidence and were kept.

## Routine cleanup

```powershell
npm.cmd run clean:cache
npm.cmd run clean:cache -- --apply
```

The first command lists eligible paths and reclaimed-byte estimates. The second removes the listed categories after rechecking them. The command supports NetLore’s generated Next.js cache directories and recognized disposable test clusters. It skips build caches when Next.js is active, a Next.js lock exists or process activity cannot be established. It rejects linked targets and tests fixture state before removal.

`scripts/test-postgres-local.ps1` removes its own cluster after verified shutdown and keeps its PostgreSQL log on a recoverable failure. To put new disposable clusters in a different directory, set `NETLORE_TEST_WORK_ROOT` to an absolute path before running the script. A cluster with uncertain shutdown stays on disk for inspection. The working cluster and retained backup folders stay outside the cleanup operation.
