'use client';
import { useEffect, useRef, useState } from 'react';
import type { DashboardTranslator } from '@/lib/messages.js';

export function EntryGate({ onEnter, t }: { onEnter: () => void; t: DashboardTranslator }) {
  const [denied, setDenied] = useState(false);
  const enterRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!denied) enterRef.current?.focus();
  }, [denied]);

  const enter = () => {
    sessionStorage.setItem('harmony-entered', '1');
    onEnter();
  };

  const headingStyle = {
    fontFamily: 'var(--font-display)',
    fontSize: 'clamp(36px, 9vw, 96px)',
    lineHeight: 1,
    letterSpacing: '-0.01em',
    margin: 0,
    textAlign: 'center',
  } as const;

  const actionStyle = {
    width: 96,
    height: 48,
    border: '3px solid var(--paper)',
    background: 'transparent',
    color: 'inherit',
    font: 'inherit',
    cursor: 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
  } as const;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 98,
        background: 'var(--stage)',
        color: 'var(--paper)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
      }}
    >
      <div
        style={{
          flexGrow: 1,
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          clipPath: 'inset(0)',
          width: '100%',
          padding: '0 20px',
        }}
      >
        <p style={headingStyle}>{denied ? t('gate.deniedTitle') : t('gate.headingTop')}</p>
      </div>

      <div
        style={{
          flexGrow: 1,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
          clipPath: 'inset(0)',
          width: '100%',
          padding: '0 20px',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          {denied ? (
            <div aria-live="polite" style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
              <p style={{ margin: 0, maxWidth: 480, lineHeight: 1.5 }}>{t('gate.deniedBody')}</p>
              <a href="/" style={{ color: 'inherit', fontFamily: 'var(--font-mono)', fontSize: 13 }}>
                {t('gate.deniedBack')}
              </a>
            </div>
          ) : (
            <>
              <p style={{ ...headingStyle, marginBottom: 28 }}>{t('gate.headingBottom')}</p>
              <div style={{ display: 'flex', gap: 16, justifyContent: 'center' }}>
                <button
                  ref={enterRef}
                  type="button"
                  className="entry-gate__action"
                  style={actionStyle}
                  onClick={enter}
                >
                  {t('gate.enter')}
                </button>
                <button
                  type="button"
                  className="entry-gate__action"
                  style={actionStyle}
                  onClick={() => setDenied(true)}
                >
                  {t('gate.exit')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
