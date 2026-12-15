/** Shared actions are decorative. The surrounding control owns its accessible name. */
const paths = {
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
    <path d={paths[name]} fill="none" />
  </svg>;
}
