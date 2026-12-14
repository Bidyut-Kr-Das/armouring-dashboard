'use client';
import { useEffect, useRef, useState } from 'react';

type Entry = { kind: 'in' | 'out'; text: string };

/**
 * Terminal-style panel. It looks like a console but is not a shell: each line is sent to
 * POST /api/link/cmd, which runs one of a fixed list of commands (type "help").
 * Drop it on any page of the Tenders app or Club & Run:  <LinkTerminal />
 */
export default function LinkTerminal({ endpoint = '/api/link/cmd', height = 320 }: { endpoint?: string; height?: number }) {
  const [log, setLog] = useState<Entry[]>([{ kind: 'out', text: 'Tenders <-> Club & Run link. Type "help".' }]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const history = useRef<string[]>([]);
  const idx = useRef(-1);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' });
  }, [log]);

  async function submit(line: string) {
    const text = line.trim();
    if (!text || busy) return;
    history.current.push(text);
    idx.current = history.current.length;
    setInput('');
    if (text === 'clear') return setLog([]);
    setLog((l) => [...l, { kind: 'in', text }]);
    setBusy(true);
    try {
      const res = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ line: text }) });
      const data = (await res.json()) as { lines?: string[] };
      setLog((l) => [...l, ...(data.lines ?? ['(no output)']).map((t) => ({ kind: 'out' as const, text: t }))]);
    } catch {
      setLog((l) => [...l, { kind: 'out', text: 'error: could not reach the server' }]);
    } finally {
      setBusy(false);
    }
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') void submit(input);
    else if (e.key === 'ArrowUp' && history.current.length) {
      e.preventDefault();
      idx.current = Math.max(0, idx.current - 1);
      setInput(history.current[idx.current] ?? '');
    } else if (e.key === 'ArrowDown' && history.current.length) {
      e.preventDefault();
      idx.current = Math.min(history.current.length, idx.current + 1);
      setInput(history.current[idx.current] ?? '');
    }
  }

  return (
    <div
      style={{ background: '#0f172a', color: '#e2e8f0', fontFamily: 'ui-monospace, Menlo, Consolas, monospace', fontSize: 12.5, borderRadius: 8, padding: 10, height, display: 'flex', flexDirection: 'column' }}
      onClick={(e) => (e.currentTarget.querySelector('input') as HTMLInputElement | null)?.focus()}
    >
      <div style={{ overflowY: 'auto', flex: 1, whiteSpace: 'pre-wrap' }} aria-live="polite">
        {log.map((e, i) => (
          <div key={i} style={{ color: e.kind === 'in' ? '#7dd3fc' : e.text.startsWith('!') || e.text.startsWith('error') ? '#fca5a5' : '#e2e8f0' }}>
            {e.kind === 'in' ? '> ' : ''}
            {e.text}
          </div>
        ))}
        <div ref={bottom} />
      </div>
      <div style={{ display: 'flex', gap: 6, paddingTop: 6, borderTop: '1px solid #334155' }}>
        <span style={{ color: '#7dd3fc' }}>{busy ? '...' : '>'}</span>
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKey}
          disabled={busy}
          spellCheck={false}
          autoComplete="off"
          aria-label="link command"
          style={{ flex: 1, background: 'transparent', border: 0, outline: 0, color: 'inherit', font: 'inherit' }}
        />
      </div>
    </div>
  );
}
