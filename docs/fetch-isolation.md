# Checkpoint 3A fetch boundary

The fetch service has no Next.js route or database connection. On Windows, the executable exits before binding a socket. The reference Linux network policy is unverified in this workspace. Keep all fetch-dependent features disabled until the network-layer checks below pass in their deployment environment.

## Local verification in PowerShell

Run from the repository root.

```powershell
npm run test:fetch
npm run fetch:build
node .\out\fetch-service\main.js
$LASTEXITCODE
```

The tests use fake DNS and upstream responses plus a local IPC fixture. The last command should show exit code `1` after the disabled message. A successful build or test run does not attest to network isolation.

## Linux deployment gate

1. Provision a dedicated unprivileged service account and a root-created `netlore-fetch` network namespace. Give the namespace its own interface and an Internet-only route. Keep the host's LAN, database and application networks, host services, and cloud control plane unreachable at the gateway. Deny any deployment-specific internal ranges or service IPs that use public address space.
2. Copy `fetch-service/egress.nft` into the deployment configuration. Set the dedicated interface, replace the documentation resolver address with the approved public IPv4 resolver, and populate `deployment4`. Validate with `ip netns exec netlore-fetch nft --check --file /etc/netlore/fetch-egress.nft`, then load that file via `ip netns exec netlore-fetch nft --file /etc/netlore/fetch-egress.nft` before starting the process. The reference profile blocks IPv6 egress entirely. IPv6 destinations are still classified by the application, and IPv6-only sites require a separately verified IPv6 egress policy. [nftables manual](https://www.netfilter.org/projects/nftables/manpage.html)
3. Use a minimal read-only runtime filesystem containing Node, its required libraries and CA trust, and the compiled `out/fetch-service` files. With a system service manager, set `NetworkNamespacePath=/run/netns/netlore-fetch`, use a dedicated root filesystem, and expose that namespace entry read-only for startup verification. Set `NoNewPrivileges=yes`, clear capabilities, restrict socket families to `AF_UNIX AF_INET AF_INET6`, and deny access to host devices, container sockets, home directories, application files, and other service credentials. Give the service account a writable `/run/netlore-fetch` directory with mode `0750` and a group dedicated to its caller. Only share that IPC directory with the authorized worker. [systemd execution environment](https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html)
4. Supply only the service's own settings in a protected environment file outside the repository. Set `NETLORE_FETCH_DNS` to the exact approved resolver address, `NETLORE_FETCH_CONTACT` to the operator's public HTTPS contact URL, and `NETLORE_FETCH_TOKEN` to 32 cryptographically random bytes encoded as 64 lowercase hex digits. Give only the trusted caller the same token. Keep database, SMTP, application auth, proxy, and cloud credentials out of the service environment.
5. Use a controlled network fixture inside the namespace to confirm that approved DNS and public test HTTP(S) work and that TCP to other ports, non-approved DNS, local/private/internal destinations, metadata addresses, and IPv6 are denied at the firewall. Inspect `ip netns exec netlore-fetch nft list table inet netlore_fetch` for the loaded policy and deny counters. Verify that the process belongs to this namespace, that it differs from the host namespace, and that the unprivileged account cannot alter routes or firewall policy. Only then set `NETLORE_FETCH_EGRESS_VERIFIED=1` and start the compiled `main.js` under the restricted service manager. The flag records operator verification. Startup also checks Linux, non-root identity, and the assigned namespace. Recheck after every change to topology, rules, or service privileges.

## Internal contract

- Send authenticated `POST /v1/observe` over `/run/netlore-fetch/observe.sock`, with `Content-Type: application/json`, `Authorization: Bearer <token>` and `{ "url": "https://..." }`. No network listener is published.
- The 3C worker checks authenticated `GET /v1/ready` for HTTP 204. Its observation requests include `"redirectMode":"report"`, so a redirect returns its original HTTP status and the service never requests the destination.
- Success is `{ ok: true, status, redirects, elapsedMs }`. A remote HTTP error status can be successfully observed. Failure is `{ ok: false, code }`. The base reply contains only the status, redirect count, timing, or a fixed error code.
- Outbound requests use validated DNS answers, numeric connection pinning, the original Host and TLS identity, 5-second connection and 10-second observation deadlines, and at most 5 redirects. The service accepts only identity encoding and drains at most 2 MiB. Compressed bodies are rejected before decompression. Special-purpose prefixes are denied conservatively. [IANA IPv4 registry](https://www.iana.org/assignments/iana-ipv4-special-registry) · [IANA IPv6 registry](https://www.iana.org/assignments/iana-ipv6-special-registry) · [Azure platform address](https://learn.microsoft.com/en-us/azure/virtual-network/what-is-ip-address-168-63-129-16)
- One trusted caller shares the process limits of four concurrent observations, 12 hops per host per minute, 120 hops per minute globally, and 1,200 hops per day. Budgets reset with the process. Future callers must enforce authorization, robots and applicable access rules, and actor/IP and durable quotas before exposing any fetch-dependent features. Submit only authorized public URLs.

## Network tools

Apply migrations through 017, rerun `npm run worker:grant`, and deploy the rebuilt fetch service and worker. Include the installed versions of `parse5` and its dependency `entities` in the service's private runtime. Keep the application and its credentials outside that runtime.

After verifying Linux isolation, set `NETLORE_NETWORK_TOOLS_ENABLED=1` in both the web and worker environments. Restart both. The worker uses the same protected fetch token and verified isolation setting as resource monitoring. The tools require a fresh worker heartbeat and an authenticated fetch readiness response advertising inspection support.

The worker uses regular scheduled checks or the staff recheck action. Operators must review robots and access rules before granting monitoring approval to the exact published revision of the starting resource and any redirect target. Each approved redirect is independently resolved and pinned within the five-redirect and ten-second budgets. The service returns a destination fingerprint over IPC so the worker can resolve only an exact currently approved destination. Public reports show observed hostnames, HTTP status, timing, and bounded text from the head of the final HTML response, plus its normalized media type. They contain no redirect locations or fingerprints.

Visitors look up a recent report by published resource slug. These lookups make no outbound request and store no visitor input or tool result. Reports age out after 36 hours. Every observed hop must remain published at the recorded revision with its original monitoring approval still valid. Migration 017 hides older multi-hop reports until a new check records those approvals. The Internet Archive link opens the external site directly.

In **Admin → Operations**, check **Isolated fetch** and **Network tools** independently. Maintenance jobs can run with both unavailable. On verified Linux, use a controlled, approved published resource for a staff recheck and confirm its report appears. Withdraw approval for an observed redirect destination and check that the report disappears while the source's availability history still shows its initial HTTP response.

For an operational rollback, unset `NETLORE_NETWORK_TOOLS_ENABLED` in both environments and restart the web app and worker. For a network isolation failure, stop the fetch service and clear the verified setting as well. The additive schema can stay in place.
