const P = {
  home: `<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>`,
  cal: `<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>`,
  kids: `<circle cx="9" cy="8" r="3.2"/><circle cx="17" cy="9.5" r="2.4"/><path d="M3.5 20c.6-3.6 2.8-5.5 5.5-5.5s4.9 1.9 5.5 5.5M14.5 15.2c.8-.5 1.6-.7 2.5-.7 2.1 0 3.6 1.5 4 4.2"/>`,
  card: `<rect x="2.5" y="5" width="19" height="14" rx="3"/><path d="M2.5 10h19M6.5 15h4"/>`,
  book: `<path d="M3 5.5c3-1.5 6-1.5 9 .7v13c-3-2.2-6-2.2-9-.7z"/><path d="M21 5.5c-3-1.5-6-1.5-9 .7v13c3-2.2 6-2.2 9-.7z"/>`,
  chart: `<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>`,
  list: `<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>`,
  mail: `<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3.5 6.5L12 13l8.5-6.5"/>`,
  check: `<path d="M4.5 12.5l5 5L20 7"/>`,
  clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`,
  plus: `<path d="M12 5v14M5 12h14"/>`,
  star: `<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>`,
  alert: `<path d="M12 3l9.5 17h-19z"/><path d="M12 10v4M12 17.5v.5"/>`,
  bell: `<path d="M6 17V11a6 6 0 1112 0v6l2 2H4z"/><path d="M10 21h4"/>`,
  x: `<path d="M6 6l12 12M18 6L6 18"/>`,
  arrow: `<path d="M5 12h14M13 6l6 6-6 6"/>`,
  users: `<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.8-4 3.5-6 7-6s6.2 2 7 6"/>`,
  pen: `<path d="M4 20l4-1 11-11-3-3L5 16z"/>`,
} as const;
export type IconName = keyof typeof P;
export function Icon({ n, size }: { n: IconName; size?: number }) {
  return <svg className="i" viewBox="0 0 24 24" aria-hidden="true" style={size ? { width: size, height: size } : undefined} dangerouslySetInnerHTML={{ __html: P[n] }} />;
}
