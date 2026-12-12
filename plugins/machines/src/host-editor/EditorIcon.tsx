import { useId } from 'react';

const paths = {
  info: 'M3 5h18v14H3zM7 10h4m-4 4h9',
  connect: 'M10 14l4-4M8 10l-3 3a4 4 0 0 0 6 6l3-3M16 14l3-3a4 4 0 0 0-6-6l-3 3',
  monitor: 'M2 12h5l3-8 4 16 3-8h5',
  right: 'M9 6l6 6-6 6',
  key: 'M14 13a5 5 0 1 0-3-3L3 18v3h4v-3h3v-2h1zM16 7h.1',
  target: 'M3 5h18v12H3zM12 17v3M8 20h8',
  laptop: 'M4 5h16v12H4zM2 20h20',
  test: 'M7 4v5m6-5v5M4 9h12v2a6 6 0 0 1-12 0zM10 17v1a3 3 0 0 0 6 0v-2a3 3 0 0 1 3-3h2',
};

export function EditorIcon({ name }: { name: keyof typeof paths }) {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>;
}

export function MachineIllustration() {
  const silver = useId(), edge = useId();
  return (
    <svg width="82" height="63" viewBox="0 0 100 80" aria-hidden="true">
      <defs>
        <linearGradient id={silver} x2=".65" y2="1">
          <stop stopColor="#fbfcfc" />
          <stop offset=".5" stopColor="#e4e9e8" />
          <stop offset="1" stopColor="#bcc7c6" />
        </linearGradient>
        <linearGradient id={edge}>
          <stop stopColor="#9fafad" />
          <stop offset=".1" stopColor="#c9d2d2" />
          <stop offset=".86" stopColor="#9aa9a9" />
          <stop offset="1" stopColor="#748282" />
        </linearGradient>
      </defs>
      <ellipse cx="50" cy="69" rx="40" ry="7" fill="#132823" opacity=".12" />
      <path d="M17 50H83V64Q82 72 50 72T17 64Z" fill="#303837" />
      <rect x="5" y="14" width="90" height="53" rx="12" fill={`url(#${edge})`} />
      <path d="M19 5Q12 5 10 13L5 37Q4 48 16 49H84Q96 48 95 37L90 13Q88 5 81 5Z" fill={`url(#${silver})`} stroke="#a5b4b3" strokeWidth=".7" />
      <g fill="#374543">
        <rect x="21" y="56" width="9" height="3" rx="1.5" />
        <rect x="34" y="56" width="9" height="3" rx="1.5" />
        <circle cx="75" cy="57" r="2.3" />
      </g>
      <circle cx="83" cy="57" r="1.3" fill="white" />
      <path d="M42 24l5-3 5 3-5 3zM48 28l5-3 5 3-5 3z" fill="#6d7e7e" />
    </svg>
  );
}
