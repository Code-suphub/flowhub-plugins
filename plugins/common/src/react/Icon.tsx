/** Shared actions are decorative. The surrounding control owns its accessible name. */
const paths = {
  cpu: "M5 5h14v14H5z M9 9h6v6H9z M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3",
  memory: "M2 6h20v11H2z M6 10v3m4-3v3m4-3v3m4-3v3 M6 17v2m4-2v2m4-2v2m4-2v2",
  disk: "M2 13l3-8h14l3 8v6H2z M2 13h20 M6 16h.5m3.5 0h.5",
  load: "M2 12h5l3-8 4 16 3-8h5",
  rx: "M12 3v13M6 10l6 6 6-6M4 20h16",
  tx: "M12 16V3M6 9l6-6 6 6M4 20h16",
  swap: "M3 7h18l-5-5M21 17H3l5 5",
  settings: "M4 6h16M4 12h16M4 18h16M8 4v4m8 2v4m-6 2v4",
  screen: "M3 4h18v13H3zM9 21h6m-3-4v4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  check: "m5 12 5 5 9-10",
  close: "M6 6l12 12M18 6 6 18",
  refresh: "M20 4v6h-6M20 10a8 8 0 1 0-1.5 7",
  edit: "m14 5 5 5m-3-7 5 5L9 20l-6 1 1-6z",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  expand: "M4 10V4h6m4 0h6v6m0 4v6h-6M4 14v6h6",
  chevronDown: "m6 9 6 6 6-6",
  search: "M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0ZM15 15l6 6",
  copy: "M9 9h12v12H9zM5 15H3V3h12v2",
  external: "M14 3h7v7m0-7L10 14M9 5H4v15h15v-5",
  info: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v6m0-10v.2",
};

export type IconName = keyof typeof paths;
export interface IconProps {
  name: IconName;
  size?: number;
  className?: string;
}

export function Icon({ name, size = 16, className }: IconProps) {
  return <svg aria-hidden="true" focusable="false" width={size} height={size} className={className}
    viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} fill="none" strokeWidth={name === "more" ? 3.6 : undefined} />
  </svg>;
}
