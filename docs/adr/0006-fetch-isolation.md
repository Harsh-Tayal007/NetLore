# 0006 Isolated outbound observation

Use a separate dependency-free Node process on a permissioned Unix socket. The authenticated contract returns a bounded HTTP observation and stable error codes. Client code never receives upstream bytes, headers, or internal network detail.

Validate every DNS answer and pin each connection to a validated numeric address while retaining TLS identity. Enforce a separate default-deny network policy outside the process. Use an IPv4-only reference egress profile until IPv6 egress is independently verified. Reject compressed responses to keep the same hard bound on all accepted bodies.

The network gate is independent of the application tests. See [fetch isolation setup](../fetch-isolation.md).
