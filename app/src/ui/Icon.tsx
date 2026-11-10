const P: Record<string, string[]> = {
  plus: ['M12 5v14', 'M5 12h14'],
  search: ['M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z', 'M20 20l-4.8-4.8'],
  bell: ['M6.5 16.5v-5a5.5 5.5 0 0 1 11 0v5l1.5 1.5h-14z', 'M10 20.5h4'],
  chat: ['M4.5 5.5h15v10h-9l-4.5 3.5v-3.5h-1.5z'],
  gear: ['M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M12 3v2.5', 'M12 18.5V21', 'M3 12h2.5', 'M18.5 12H21', 'M5.6 5.6l1.8 1.8', 'M16.6 16.6l1.8 1.8', 'M5.6 18.4l1.8-1.8', 'M16.6 7.4l1.8-1.8'],
  arrowUp: ['M12 19V5', 'M6 11l6-6 6 6'],
  stop: ['M7 7h10v10H7z'],
  x: ['M6 6l12 12', 'M18 6L6 18'],
  back: ['M15 5l-7 7 7 7'],
  chevron: ['M9 6l6 6-6 6'],
  chevDown: ['M6 9l6 6 6-6'],
  folder: ['M3.5 6.5a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z'],
  file: ['M6 3.5h8l4 4v13H6z', 'M14 3.5v4h4'],
  code: ['M8.5 8l-4 4 4 4', 'M15.5 8l4 4-4 4'],
  terminal: ['M4 5.5h16v13H4z', 'M7.5 10l2.5 2-2.5 2', 'M12 14.5h4'],
  read: ['M4 6.5c3-1.5 5.5-1.5 8 0v12c-2.5-1.5-5-1.5-8 0z', 'M12 6.5c2.5-1.5 5-1.5 8 0v12c-3-1.5-5.5-1.5-8 0'],
  edit: ['M14.5 5.5l4 4L9 19H5v-4z', 'M12.5 7.5l4 4'],
  globe: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M3.5 12h17', 'M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z'],
  sparkle: ['M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8z'],
  users: ['M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5', 'M16 4.5a3.5 3.5 0 0 1 0 6.5', 'M18 14.8c1.8.7 3 2.4 3 5.2'],
  clock: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M12 7.5V12l3 2'],
  screen: ['M3.5 5h17v11h-17z', 'M9 20h6', 'M12 16v4'],
  eye: ['M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z', 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'],
  copy: ['M8.5 8.5h11v11h-11z', 'M15.5 8.5v-4h-11v11h4'],
  retry: ['M4.5 12a7.5 7.5 0 1 0 2.2-5.3', 'M4.5 4.5v4h4'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  info: ['M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', 'M12 11v5', 'M12 8h.01'],
  attach: ['M19 11.5l-7.2 7.2a4.5 4.5 0 0 1-6.4-6.4l7.8-7.8a3 3 0 0 1 4.2 4.2l-7.5 7.5a1.5 1.5 0 0 1-2.1-2.1l6.9-6.9'],
  gauge: ['M4 15a8 8 0 1 1 16 0', 'M12 15l4-5'],
  external: ['M14 4.5h5.5V10', 'M19.5 4.5L11 13', 'M18 13.5v5H5.5V6H10'],
  trash: ['M5 7h14', 'M10 7V4.5h4V7', 'M6.5 7l1 13h9l1-13'],
  play: ['M8 5.5l11 6.5-11 6.5z'],
  pause: ['M8 5.5v13', 'M16 5.5v13'],
  sliders: ['M5 6h9', 'M18 6h1', 'M16 4v4', 'M5 12h3', 'M12 12h7', 'M10 10v4', 'M5 18h11', 'M20 18h-0', 'M18 16v4'],
  crown: ['M4 17l1.5-9 4.5 4 2-6 2 6 4.5-4L20 17z'],
  zoomIn: ['M12 6v12', 'M6 12h12'],
  zoomOut: ['M6 12h12'],
  fit: ['M4 9V4h5', 'M20 9V4h-5', 'M4 15v5h5', 'M20 15v5h-5'],
  undo: ['M9 14L4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3'],
  dots: ['M5 12h.01', 'M12 12h.01', 'M19 12h.01'],
  clipboard: ['M9 4.5h6v3H9z', 'M7 6.5H5.5v14h13v-14H17', 'M9 12h6', 'M9 16h4'],
  key: ['M15 5.5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9z', 'M11.8 12.8L4.5 20', 'M7 17.5l2.2 2.2', 'M9.5 15l1.8 1.8'],
  phone: ['M7.5 3.5h9v17h-9z', 'M11 17.5h2'],
};

export type IconName = keyof typeof P;

export function Icon({ name, size = 16, stroke = 1.7, className }: { name: IconName; size?: number; stroke?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      {P[name].map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}
