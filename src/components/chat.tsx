'use client';

import { ArrowUp, FileText, Plus, Search, Square, Wrench } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_HISTORY, MAX_MESSAGE, type Message, type ToolResult } from '../lib/contracts';
import { readChat } from '../lib/chat-stream';
import { composerKeyAction, FINE_POINTER_QUERY, resolveEnterMode } from '../lib/composer-keys';
import { keepUnscrolled } from '../lib/pinned-scroll';
import { Shell } from './shell';
import { Action } from './primitives';

const fixture = 'Count the words in this sentence.';
type Reply = { text: string; tools?: ToolResult[] };

export function Chat({ mode }: { mode: string }) {
  const [history, setHistory] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [reply, setReply] = useState<Reply>({ text: '' });
  const [tools, setTools] = useState<Record<number, ToolResult[]>>({});
  const [error, setError] = useState('');
  const active = useRef<AbortController | null>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => main.current ? keepUnscrolled(main.current) : undefined, []);
  useEffect(() => {
    if (transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [history, pending, reply]);

  async function send(event: FormEvent) {
    event.preventDefault();
    const text = draft.trim();
    if (!text || active.current) return;
    const abort = new AbortController();
    active.current = abort;
    setDraft('');
    setPending(text);
    setReply({ text: '' });
    setError('');
    const user: Message = { role: 'user', text };
    let output: Reply = { text: '' };
    try {
      const response = await fetch('/api/chat', {
        method: 'POST', headers: { 'content-type': 'application/json' }, signal: abort.signal,
        body: JSON.stringify({ messages: [...history.slice(-(MAX_HISTORY - 1)), user] }),
      });
      await readChat(response, frame => {
        if (frame.type === 'delta') output = { ...output, text: output.text + frame.text };
        if (frame.type === 'tool') output = { ...output, tools: [...(output.tools ?? []), frame.tool] };
        setReply(output);
      });
      if (!output.text.trim()) throw new Error('Empty reply');
      setHistory([...history, user, { role: 'assistant', text: output.text }]);
      if (output.tools?.length) {
        const done = output.tools;
        setTools(previous => ({ ...previous, [history.length + 1]: done }));
      }
    } catch {
      setDraft(text);
      setError(abort.signal.aborted ? 'Reply stopped.' : 'Could not finish the reply. Try sending again.');
    } finally {
      setPending(null);
      setReply({ text: '' });
      active.current = null;
    }
  }

  function reset() {
    setHistory([]);
    setTools({});
    setDraft('');
    setError('');
    input.current?.focus();
  }

  return <Shell mode={mode} sidebar={<Action quiet onClick={reset} disabled={pending !== null}>
    <Plus size={18} aria-hidden="true" /> New conversation
  </Action>}>
    <main id="conversation" className="conversation" ref={main} tabIndex={-1}>
      <div className="transcript" ref={transcript}>
        <div className="chat-width">
          {!history.length && !pending && <section className="welcome">
            <h2>Start a conversation</h2>
            <Action quiet onClick={() => { setDraft(fixture); input.current?.focus(); }}>{fixture}</Action>
          </section>}
          {history.map((message, index) => <Turn key={index} {...message} tools={tools[index]} />)}
          {pending && <><Turn role="user" text={pending} /><Turn role="assistant" {...reply} streaming /></>}
        </div>
      </div>
      <form className="composer chat-width" onSubmit={send}>
        {error && <p role="alert" className="error">{error}</p>}
        <label className="sr-only" htmlFor="message">Message</label>
        <div className="input-row">
          <textarea id="message" ref={input} rows={2} value={draft} readOnly={pending !== null}
            maxLength={MAX_MESSAGE} placeholder="Write a message" onChange={event => setDraft(event.target.value)}
            onKeyDown={event => {
              const mode = resolveEnterMode('auto', matchMedia(FINE_POINTER_QUERY).matches);
              if (composerKeyAction(event.nativeEvent, mode) === 'submit') {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }} />
          {pending ? <Action label="Stop reply" onClick={() => active.current?.abort()}><Square size={17} /></Action> :
            <Action submit label="Send message" disabled={!draft.trim()}><ArrowUp size={21} /></Action>}
        </div>
        <span className="sr-only" role="status">{pending ? 'Assistant is replying.' : history.length ? 'Reply complete.' : ''}</span>
      </form>
    </main>
  </Shell>;
}

function Turn({ role, text, tools, streaming }: Message & { tools?: ToolResult[]; streaming?: boolean }) {
  return <article className="turn" data-role={role} data-streaming={streaming || undefined}>
    <h2>{role === 'user' ? 'You' : 'Assistant'}</h2>
    <p>{text || 'Working…'}</p>
    {tools?.map((tool, i) => tool.name === 'word_count' ?
      <div key={i} className="tool-result"><Wrench size={15} aria-hidden="true" />
        <span>Word count <strong>{tool.result.words}</strong></span>
      </div> : tool.name === 'web_extract' ?
      <div key={i} className="tool-result search-result"><FileText size={15} aria-hidden="true" />
        <details>
          <summary>Read {tool.result.read.length} page{tool.result.read.length === 1 ? '' : 's'}
            {tool.result.failed.length ? ` (${tool.result.failed.length} failed)` : ''}</summary>
          <ol>{tool.result.read.map(url => <li key={url}>
            <a href={url} target="_blank" rel="noreferrer noopener">{url}</a>
          </li>)}</ol>
        </details>
      </div> :
      <div key={i} className="tool-result search-result"><Search size={15} aria-hidden="true" />
        <details>
          <summary>Searched: <strong>{tool.result.query}</strong> ({tool.result.results.length} sources)</summary>
          <ol>{tool.result.results.map(hit => <li key={hit.url}>
            <a href={hit.url} target="_blank" rel="noreferrer noopener">{hit.title}</a>
          </li>)}</ol>
        </details>
      </div>)}
  </article>;
}
