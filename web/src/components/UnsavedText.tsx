// Text this tab could not save (security-design.md NFR1.18): shown with "Copiar" and
// "Descartar"; only "Descartar" removes it. It is rendered as text, never as markup.
import { useEffect, useState } from 'react';
import {
  readUnsaved,
  removeUnsaved,
  subscribeUnsaved,
  type UnsavedEntry,
} from '../session/sessionSync';

export const UNSAVED_TITLE: Readonly<Record<UnsavedEntry['origin'], string>> = {
  thisTab: 'Texto no guardado de esta pestaña',
  previousSession: 'Texto no guardado de una sesión anterior',
};

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function Entry({ tabId, entry }: { tabId: string; entry: UnsavedEntry }) {
  const [copied, setCopied] = useState<string | null>(null);
  const titleId = `unsaved-${entry.id}`;
  return (
    <section className="card notice" aria-labelledby={titleId} data-testid="unsaved-text">
      <h2 id={titleId}>{UNSAVED_TITLE[entry.origin]}</h2>
      <textarea
        readOnly
        aria-labelledby={titleId}
        value={entry.text}
        data-testid="unsaved-text-content"
      />
      <div className="row">
        <button
          type="button"
          className="button-secondary"
          onClick={() =>
            void copyText(entry.text).then((ok) =>
              setCopied(ok ? 'Copiado' : 'No pude copiarlo: selecciónalo y cópialo a mano.'),
            )
          }
          data-testid="unsaved-text-copy-button"
        >
          Copiar
        </button>
        <button
          type="button"
          className="button-secondary"
          onClick={() => removeUnsaved(tabId, entry.id)}
          data-testid="unsaved-text-discard-button"
        >
          Descartar
        </button>
        <span role="status" className="secondary-text">
          {copied}
        </span>
      </div>
    </section>
  );
}

export function UnsavedText({ tabId }: { tabId: string }) {
  const [entries, setEntries] = useState(() => readUnsaved(tabId));
  useEffect(() => {
    setEntries(readUnsaved(tabId));
    return subscribeUnsaved(() => setEntries(readUnsaved(tabId)));
  }, [tabId]);
  if (entries.length === 0) return null;
  return (
    <>
      {entries.map((entry) => (
        <Entry key={entry.id} tabId={tabId} entry={entry} />
      ))}
    </>
  );
}
