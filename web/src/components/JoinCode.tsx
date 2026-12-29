import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyText } from '../lib/clipboard';
import { t } from '../lib/i18n';

/** Kennung zum Kopieren: fuer Spiele, die Server nicht ueber IP und Port finden. */
export function JoinCode({ code }: { code: string | null }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  if (!code) return <span className="text-xs text-dim">{t('joinCode.pending')}</span>;
  return (
    <button
      type="button"
      title={t('joinCode.hint')}
      onClick={async (e) => {
        e.preventDefault();
        e.stopPropagation();
        setState((await copyText(code)) ? 'ok' : 'fail');
        setTimeout(() => setState('idle'), 1800);
      }}
      className="inline-flex max-w-full items-center gap-2 text-left text-xs hover:text-amber"
    >
      <span className="shrink-0 text-dim">{t('joinCode.label')}</span>
      <span className="min-w-0 break-all font-mono">{code}</span>
      {state === 'ok' ? <Check className="size-3.5 shrink-0 text-emerald-400" aria-hidden /> : <Copy className="size-3.5 shrink-0 text-dim" aria-hidden />}
      {state !== 'idle' && <span className="shrink-0" role="status">{t(state === 'ok' ? 'joinCode.copied' : 'copy.failShort')}</span>}
    </button>
  );
}
