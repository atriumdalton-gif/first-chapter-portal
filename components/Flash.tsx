export function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = typeof sp.ok === "string" ? sp.ok : null;
  const err = typeof sp.err === "string" ? sp.err : null;
  return <>{ok && <div className="flash">{ok}</div>}{err && <div className="flash err">{err}</div>}</>;
}
export type SP = Promise<Record<string, string | string[] | undefined>>;
