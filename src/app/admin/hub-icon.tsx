export const ICONS = {
  dashboard: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  inbox: "M3 14l3-10h12l3 10v6H3zM3 14h5l2 3h4l2-3h5",
  team: "M12 2l8 3v7q0 6-8 10-8-4-8-10V5zM8 12l3 3 5-6",
  arrow: "M9 6l6 6-6 6",
} as const;

export function HubIcon({ path, className = "h-[18px] w-[18px]" }: { path: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${className}`}>
      <path d={path} />
    </svg>
  );
}
