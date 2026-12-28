export const ICONS = {
  dashboard: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  inbox: "M3 14l3-10h12l3 10v6H3zM3 14h5l2 3h4l2-3h5",
  team: "M12 2l8 3v7q0 6-8 10-8-4-8-10V5zM8 12l3 3 5-6",
  bell: "M6 9a6 6 0 0 1 12 0q0 6 2 8H4q2-2 2-8M10 21h4",
  camera: "M3 7h12v11H3zM15 11l6-3v9l-6-3z",
  people: "M3 20v-2q0-5 6-5t6 5v2M9 3a4 4 0 1 1-.01 0M17 4q4 4 0 7M18 14q3 1 3 6",
  rupee: "M6 4h12M6 9h12M7 4h3q5 0 5 5t-5 5H7l7 7",
  business: "M4 21V9M10 21V4M16 21v-8M22 21H2",
  menu: "M4 6h16M4 12h16M4 18h16",
  play: "M7 4l13 8-13 8z",
  check: "M5 12l5 5L20 7",
  flag: "M5 21V4h13l-3 4 3 4H5",
  arrow: "M9 6l6 6-6 6",
} as const;

export function HubIcon({ path, className = "h-[18px] w-[18px]" }: { path: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}>
      <path d={path} />
    </svg>
  );
}
