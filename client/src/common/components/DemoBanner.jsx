import React from 'react';

export default function DemoBanner() {
  return (
    <aside
      aria-label="RunWatch demo"
      style={{
        background: '#211c35',
        color: '#e4dafb',
        padding: '8px 12px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexWrap: 'wrap',
        gap: '4px 12px',
        fontSize: 13,
        textAlign: 'center',
      }}
    >
      <strong>Demo</strong>
      <span>Sample data only. API usage and syncs are simulated.</span>
      <a
        href="https://github.com/homeles/RunWatch#setup-instructions"
        target="_blank"
        rel="noreferrer"
        style={{ color: '#a2c9ff', textDecoration: 'underline' }}
      >
        Install RunWatch
      </a>
    </aside>
  );
}
