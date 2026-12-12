export function lockEditorialRequest(lock: { current: boolean }) {
  if (lock.current) return false;
  lock.current = true;
  return true;
}

export function editorialResultStep(current: number, receipt: { details?: unknown[] }) {
  return receipt.details === undefined ? current : 4;
}
export const publicationBatchLimit = 25;

export function extendEditorialSelection<T>(selected: T[], additions: T[], key: (item: T) => string) {
  return Array.from(new Map([...selected, ...additions].map((item) => [key(item), item])).values()).slice(0, publicationBatchLimit);
}
