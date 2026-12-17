import React from 'react';

const symbols = {
  org: (
    <>
      <rect x="4" y="3" width="12" height="18" rx="1.6" />
      <path d="M16 8h3a1 1 0 0 1 1 1v12h-4M8 7h.5m3 0h.5M8 11h.5m3 0h.5M8 15h.5m3 0h.5M9 21v-2h2v2" />
    </>
  ),
  repo: (
    <>
      <path d="M5 18.5V5a2 2 0 0 1 2-2h12v13H7a2.5 2.5 0 0 0 0 5h1m9 0h2v-5" />
      <path d="M10 6v6m1 7v3l2-1.3 2 1.3v-3" />
    </>
  ),
  chevron: (
    <>
      <path d="m6 9 6 6 6-6" />
    </>
  ),
  right: (
    <>
      <path d="m9 6 6 6-6 6" />
    </>
  ),
  left: (
    <>
      <path d="m15 6-6 6 6 6" />
    </>
  ),
  open: (
    <>
      <path d="M14 4h6v6M20 4l-9 9M10 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-4" />
    </>
  ),
  refresh: (
    <>
      <path d="M20.5 9A8.6 8.6 0 0 0 6 6.3L3.5 9m0-5v5h5m-5 6A8.6 8.6 0 0 0 18 17.7l2.5-2.7m0 5v-5h-5" />
    </>
  ),
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.8" />
      <path d="m16 16 5 5" />
    </>
  ),
  sort: (
    <>
      <path d="M3 6h13M3 12h9M3 18h5m10-8v10m-3-3 3 3 3-3" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 7h6m4 0h6M4 17h10m4 0h2" />
      <circle cx="12" cy="7" r="2.5" />
      <circle cx="16" cy="17" r="2.5" />
    </>
  ),
  star: (
    <>
      <path d="m12 2.7 2.9 6 6.5.9-4.7 4.5 1.2 6.5-5.9-3.1-5.9 3.1 1.1-6.5-4.6-4.5 6.5-.9Z" />
    </>
  ),
  pin: (
    <>
      <path d="m14 3 7 7-2 1-4 4-.5 4.5-10-10L9 9l4-4ZM10 14l-7 7" />
    </>
  ),
  arrow: (
    <>
      <path d="M3 12h18m-6-6 6 6-6 6" />
    </>
  ),
  flow: (
    <>
      <rect x="3" y="3" width="7.5" height="7.5" rx="2" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2" />
      <path d="M6.75 10.5v4a3 3 0 0 0 3 3h3.75" />
    </>
  ),
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </>
  ),
  split: (
    <>
      <rect x="2.8" y="4" width="18.4" height="16" rx="2" />
      <path d="M13.5 4v16M6 9h4m-4 4h4" />
    </>
  ),
  stats: (
    <>
      <path d="M4 20h16M6 16v-5m6 5V4m6 12V8" />
    </>
  ),
  terminal: (
    <>
      <rect x="2.5" y="4" rx="2" width="19" height="16" />
      <path d="m6.4 9 3.3 3-3.3 3m6-1h4" />
    </>
  ),
  settings: (
    <>
      <path d="m9.4 4 .5-2h4.2l.5 2 2.2 1.4 2.1-.5L21 8.5 19.5 10v3.5L21 15l-2.1 3.7-2.1-.5-2.2 1.3-.5 2.5H9.9l-.5-2.5-2.2-1.3-2.1.5L3 15l1.5-1.5V10L3 8.5l2.1-3.6 2.1.5Z" />
      <circle cx="12" cy="12" r="3.4" />
    </>
  ),
  doc: (
    <>
      <path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14" />
    </>
  ),
  time: (
    <>
      <circle cx="12" cy="13.5" r="8.1" />
      <path d="M10 2h4m-2 0v3m0 8.5 3-3M18 7l1.8-1.8" />
    </>
  ),
  branch: (
    <>
      <circle cx="6" cy="18" r="2.5" />
      <circle cx="17.5" cy="6" r="2.5" />
      <path d="M6 3v12.5m11.5-7c0 6-11.5 1-11.5 7" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M7 3v4m10-4v4M7 15h3" />
    </>
  ),
  bell: (
    <>
      <path d="M6 9a6 6 0 1 1 12 0c0 6 2.4 6.5 2.4 8.2H3.6C3.6 15.5 6 15 6 9ZM10 20q2 2 4 0" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.1" fill="currentColor" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" />
      <circle cx="19" cy="12" r="1.1" fill="currentColor" />
    </>
  ),
  close: (
    <>
      <path d="m6 6 12 12M6 18 18 6" />
    </>
  ),
  history: (
    <>
      <path d="M3.2 11a9 9 0 1 1 1.4 6m-1.4-6V5m0 6H9M12 7v5l3 1.8" />
    </>
  ),
  queue: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.8 2.2" />
    </>
  ),
  spark: (
    <>
      <path d="M2 12h5l3-7 4 14 3-7h5" />
    </>
  ),
  down: (
    <>
      <path d="m5 9 7 7 7-7" />
    </>
  ),
  alert: (
    <>
      <path d="M10.4 4.5a1.8 1.8 0 0 1 3.2 0l8.2 14.1a1.7 1.7 0 0 1-1.6 2.4H3.8a1.7 1.7 0 0 1-1.6-2.4Z" />
      <path d="M12 9v4.5m0 3.4v.1" />
    </>
  ),
  db: (
    <>
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0" />
    </>
  ),
  cloud: (
    <>
      <path d="M7 18a5 5 0 1 1 .8-9.9A6 6 0 0 1 19.3 10a4.1 4.1 0 0 1-1 8Z" />
    </>
  ),
  server: (
    <>
      <rect x="3" y="3.5" width="18" height="7" rx="2" />
      <rect x="3" y="13.5" width="18" height="7" rx="2" />
      <path d="M6.8 7h.5m-.5 10h.5" />
    </>
  ),
  laptop: (
    <>
      <rect x="4" y="4" width="16" height="12" rx="1.8" />
      <path d="m4 16-2 3a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1l-2-3" />
    </>
  ),
  check: (
    <>
      <path d="m5 12 5 5 9-10" />
    </>
  ),
  download: (
    <>
      <path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4m-8 0V3m-5 7 5 5 5-5" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5m0-9v.5" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  bolt: (
    <>
      <path d="m13.5 2-10 12h7L10 22l10.5-12h-7Z" />
    </>
  ),
  link: (
    <>
      <path d="M9 15 15 9m-4.8-2.4 2.9-2.9a5.1 5.1 0 0 1 7.2 7.2l-2.9 2.9M13.8 17.4l-2.9 2.9a5.1 5.1 0 0 1-7.2-7.2l2.9-2.9" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 1 1 8 0v4m-4 4v2" />
    </>
  ),
  trash: (
    <>
      <path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7" />
    </>
  ),
  copy: (
    <>
      <rect x="8" y="8" width="13" height="13" rx="2" />
      <path d="M16 5V3H3v13h2" />
    </>
  ),
  plus: (
    <>
      <path d="M12 4v16M4 12h16" />
    </>
  ),
  minus: (
    <>
      <path d="M4 12h16" />
    </>
  ),
  filter: (
    <>
      <path d="M4 7h6m4 0h6M4 17h10m4 0h2" />
      <circle cx="12" cy="7" r="2.5" />
      <circle cx="16" cy="17" r="2.5" />
    </>
  ),
  up: (
    <>
      <path d="m5 15 7-7 7 7" />
    </>
  ),
};

export function Logo() {
  return (
    <svg aria-hidden="true" width="39" height="39" viewBox="0 0 40 40" fill="none" className="logo">
      <defs>
        <linearGradient x1="6" x2="33" y1="30" y2="9" gradientUnits="userSpaceOnUse" id="runwatch">
          <stop stop-color="#58a6ff" />
          <stop offset="1" stop-color="#a2c9ff" />
        </linearGradient>
      </defs>
      <path
        d="M6 15a15.1 15.1 0 0 1 27-3m1 13A15.1 15.1 0 0 1 7 28"
        stroke="url(#runwatch)"
        strokeWidth="3.7"
        strokeLinecap="round"
      />
      <path
        d="M2.5 21.3h9.7L16.4 13l6.2 14 4.7-9 3.3 3.3h7"
        stroke="url(#runwatch)"
        strokeWidth="3.45"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Icon({ name, size = 17, className = '' }) {
  return (
    <svg
      className={`icon ${className}`}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {symbols[name]}
    </svg>
  );
}
