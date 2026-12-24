export const I = {
  check: 'M5 12.5l4.5 4.5L19 7',
  x: 'M6 6l12 12M18 6L6 18',
  dl: 'M12 4v11M7 10l5 5 5-5M5 20h14',
  zoom: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5',
  moon: 'M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z',
  alert: 'M12 8v5m0 3.5v.5M10.3 3.9L2.4 18a2 2 0 001.7 3h15.8a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z',
  out: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  scan: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9v6M11 9v6M14 9v6M17 9v6',
  lock: 'M7 11V8a5 5 0 0110 0v3M5 11h14v10H5z',
  search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM20 20l-4-4',
  home: 'M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5',
  team: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.3a3.5 3.5 0 010 6.4M18 14a6.5 6.5 0 013.5 6',
  fork: 'M7 3v7M5 3v4a2 2 0 004 0V3M7 10v11M17 3c-2 1-3 4-3 8h3v10',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0',
  pot: 'M4 10h16v5a5 5 0 01-5 5H9a5 5 0 01-5-5v-5zM2 10h20M9 4c0 2 2 2 2 4M14 4c0 2 2 2 2 4',
  menu: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
  right: 'M9 6l6 6-6 6',
  left: 'M15 6l-6 6 6 6',
  reset: 'M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4',
  clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 2',
  down: 'M6 9l6 6 6-6',
  up: 'M6 15l6-6 6 6',
  auto: 'M13 2L4 14h7l-1 8 9-12h-7z',
  undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
  chart: 'M3 20h18M6 16v-5M11 16V6M16 16v-8M21 16v-3',
  print: 'M7 9V3h10v6M7 17H4v-8h16v8h-3M7 14h10v7H7z',
  sound: 'M4 9v6h4l5 4V5L8 9H4zM16 9a4 4 0 010 6M18.5 6.5a7.5 7.5 0 010 11',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01',
  plus: 'M12 5v14M5 12h14',
  mute: 'M4 9v6h4l5 4V5L8 9H4zM17 9l5 6M22 9l-5 6',
};

export function Icon({ d, size = 20, w = 2.4 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={w}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
  );
}
