export function EvidenceHost({ host }: { host: string }) {
  if (host.length <= 30) return host;
  return <>
    <span className="max-md:sr-only">{host}</span>
    <span aria-hidden="true" className="md:hidden">{host.slice(0, 14)}…{host.slice(-12)}</span>
  </>;
}
