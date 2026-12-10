'use client';
import { useCallback, useState, type ReactNode } from 'react';
import { Loader } from '@/components/Loader.js';
import { EntryGate } from '@/components/EntryGate.js';
import { dashboardTranslator } from '@/lib/messages.js';
import { toLocale } from '@bot/modules/i18n/types.js';

type Phase = 'loading' | 'gate' | 'entered';

export function LandingGate({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const t = dashboardTranslator(toLocale('id'));

  const afterLoad = useCallback(() => {
    setPhase(sessionStorage.getItem('harmony-entered') === '1' ? 'entered' : 'gate');
  }, []);

  // ponytail: gate hanya muncul setelah JS jalan (SSR tidak punya
  // sessionStorage). Upgrade path: render gate di server hanya bila
  // redirect sesi tetap aman.
  if (phase === 'loading') {
    return (
      <>
        {children}
        <Loader label={t('gate.loading')} onDone={afterLoad} />
      </>
    );
  }

  if (phase === 'gate') {
    return (
      <>
        {children}
        <EntryGate t={t} onEnter={() => setPhase('entered')} />
      </>
    );
  }

  return <>{children}</>;
}
