import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import { t } from '../i18n';
import { MaterialIcon } from '../MaterialIcon';

type Turn = { role: 'user' | 'assistant'; content: string; tools?: string[]; error?: string };
type Event =
  | { type: 'text'; text: string }
  | { type: 'tool'; name: string; status: 'running' | 'done' | 'error' }
  | { type: 'done'; tools: string[] }
  | { type: 'error'; message: string; code?: string };

const TOOL_LABELS: Record<string, Parameters<typeof t>[0]> = {
  search_activities: 'coach.tool.search_activities',
  activity_details: 'coach.tool.activity_details',
  fitness_stats: 'coach.tool.fitness_stats',
  records: 'coach.tool.records',
  daily_health: 'coach.tool.daily_health',
  estimates: 'coach.tool.estimates',
};
/** Where the numbers of each tool can be seen. */
const SOURCES: Record<string, { to: string; label: Parameters<typeof t>[0] }> = {
  search_activities: { to: '/activities', label: 'nav.feed' },
  activity_details: { to: '/activities', label: 'nav.feed' },
  fitness_stats: { to: '/stats', label: 'nav.form' },
  records: { to: '/progress/bests', label: 'coach.source.records' },
  daily_health: { to: '/health', label: 'nav.health' },
  estimates: { to: '/estimates', label: 'coach.source.estimates' },
};
const SUGGESTIONS = [
  'coach.suggestion.3',
  'coach.suggestion.1',
  'coach.suggestion.2',
  'coach.suggestion.4',
] as const;

/** Reads the NDJSON stream of `POST /api/ai/coach`, one event per line. */
async function* events(response: Response): AsyncGenerator<Event> {
  if (!response.body) return;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) if (line.trim()) yield JSON.parse(line) as Event;
    if (done) break;
  }
  if (buffer.trim()) yield JSON.parse(buffer) as Event;
}

/** The conversation: questions, answers as they are written with where their numbers are, and the field. */
export function Chat() {
  const [turns, setTurns] = useState<Turn[]>([]);
  // A question picked on Today arrives written, ready to send.
  const asked = (useLocation().state as { ask?: string } | null)?.ask;
  const [draft, setDraft] = useState(asked ?? '');
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const end = useRef<HTMLParagraphElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  // A question from Today is below the report: straight to it.
  useEffect(() => {
    if (asked) field.current?.focus();
  }, [asked]);
  // It opens at the top (the report first); only a conversation follows its last line.
  useEffect(() => {
    if (turns.length) end.current?.scrollIntoView?.({ block: 'end' });
  }, [turns, working]);
  useEffect(() => () => abort.current?.abort(), []);

  const ask = async (question: string) => {
    const history: Turn[] = [...turns, { role: 'user', content: question }];
    setTurns([...history, { role: 'assistant', content: '' }]);
    setDraft('');
    setBusy(true);
    setWorking(t('coach.thinking'));
    const controller = new AbortController();
    abort.current = controller;
    const patch = (change: Partial<Turn>) =>
      setTurns((current) => {
        const last = current[current.length - 1];
        if (!last || last.role !== 'assistant') return current;
        return [...current.slice(0, -1), { ...last, ...change }];
      });
    try {
      const response = await fetch('/api/ai/coach', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })) }),
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(String(response.status));
      let text = '';
      for await (const event of events(response)) {
        if (event.type === 'text') {
          text += event.text;
          setWorking(null);
          patch({ content: text });
        } else if (event.type === 'tool') {
          setWorking(event.status === 'running' ? t(TOOL_LABELS[event.name] ?? 'coach.thinking') : null);
        } else if (event.type === 'done') {
          patch({ tools: event.tools });
        } else if (event.type === 'error') {
          patch({ error: event.code === 'budget' ? t('coach.budget') : t('coach.error') });
        }
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) patch({ error: t('coach.error') });
    } finally {
      setBusy(false);
      setWorking(null);
      abort.current = null;
    }
  };
  const send = () => {
    if (draft.trim() && !busy) void ask(draft.trim());
  };
  const left = SUGGESTIONS.filter((key) => !turns.some((turn) => turn.content === t(key)));

  return (
    <section className="chat" aria-labelledby="ask">
      <div className="chathead">
        <h2 id="ask">{t('coach.ask')}</h2>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => {
              abort.current?.abort();
              setTurns([]);
            }}
          >
            <MaterialIcon name="add_comment" />
            {t('coach.clear')}
          </button>
        )}
      </div>
      <ol className="turns" aria-live="polite">
        {turns.map((turn, index) => (
          <li key={index} className={turn.role}>
            {turn.role === 'user' ? <p>{turn.content}</p> : <Answer text={turn.content} />}
            {turn.tools && <Sources tools={turn.tools} />}
            {turn.error && (
              <p className="soft" role="alert">
                {turn.error}
              </p>
            )}
          </li>
        ))}
        {working && (
          <li className="working" role="status">
            {working}
          </li>
        )}
      </ol>
      {left.length > 0 && (
        <div className="asks" role="group" aria-label={t('coach.suggestionsTitle')}>
          {left.map((key) => (
            <button key={key} type="button" onClick={() => void ask(t(key))} disabled={busy}>
              {t(key)}
            </button>
          ))}
        </div>
      )}
      <form
        className="askfield"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <textarea
          ref={field}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t('coach.placeholder')}
          aria-label={t('coach.placeholder')}
          rows={1}
          maxLength={4000}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        {busy ? (
          <button type="button" className="stop" onClick={() => abort.current?.abort()}>
            {t('coach.stop')}
          </button>
        ) : (
          <button type="submit" className="primary" aria-label={t('coach.send')} disabled={!draft.trim()}>
            <MaterialIcon name="send" />
          </button>
        )}
      </form>
      <p className="soft" ref={end}>
        {t('coach.note')}
      </p>
    </section>
  );
}

/** The pages with the numbers an answer used. */
function Sources({ tools }: { tools: string[] }) {
  const pages = [...new Map(tools.flatMap((tool) => SOURCES[tool] ?? []).map((s) => [s.to, s])).values()];
  if (!pages.length) return null;
  return (
    <p className="sources">
      {t('coach.sources')}{' '}
      {pages.map((page) => (
        <Link key={page.to} to={page.to}>
          {t(page.label)}
        </Link>
      ))}
    </p>
  );
}

/** Plain text with paragraphs, simple bullet lists and links to activities (/activities/123). */
function Answer({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/).filter((b) => b.trim());
  return (
    <>
      {blocks.map((block, index) => {
        const lines = block.split('\n');
        if (lines.every((line) => /^\s*[-•*]\s+/.test(line))) {
          return (
            <ul key={index}>
              {lines.map((line, n) => (
                <li key={n}>{linkify(line.replace(/^\s*[-•*]\s+/, ''))}</li>
              ))}
            </ul>
          );
        }
        return <p key={index}>{linkify(block)}</p>;
      })}
    </>
  );
}

function linkify(text: string): ReactNode[] {
  const parts = text.split(/(\/activities\/\d+)/);
  return parts.map((part, index) =>
    /^\/activities\/\d+$/.test(part) ? (
      <Link key={index} to={part}>
        {t('coach.activityLink', { id: part.replace('/activities/', '') })}
      </Link>
    ) : (
      part.replace(/\*\*/g, '')
    ),
  );
}
