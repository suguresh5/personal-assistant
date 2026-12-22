import { useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

type ContextItem = {
  id: string
  type: string
  label: string
  details: Record<string, unknown>
}

type ContextRequest = Pick<ContextItem, 'type' | 'label'> & {
  details: string
}

export function MentorPage({
  client,
  userId,
}: {
  client: SupabaseClient
  userId: string
}) {
  const [items, setItems] = useState<ContextItem[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [prompt, setPrompt] = useState('')
  const [answer, setAnswer] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [loadingContext, setLoadingContext] = useState(false)
  const [busy, setBusy] = useState(false)
  const [consent, setConsent] = useState(false)
  const [error, setError] = useState('')

  async function loadContext() {
    setLoadingContext(true)
    setError('')
    setItems([])
    setSelectedIds([])
    setConsent(false)
    setLoaded(false)
    try {
      const results = await Promise.all([
        client.from('tasks').select('id,title,description,status,due_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
        client.from('habits').select('id,title,cadence,target_count,is_active').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
        client.from('routines').select('id,title,description,cadence,time_of_day,is_active').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
        client.from('learning_paths').select('id,title,subject,description,is_active').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
        client.from('learning_progress').select('id,title,status,completed_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
        client.from('projects').select('id,title,description,status').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
        client.from('health_records').select('id,record_type,value,unit,recorded_at,source').eq('user_id', userId).order('recorded_at', { ascending: false }).limit(30),
        client.from('expenses').select('id,amount,currency,category,description,spent_at').eq('user_id', userId).order('spent_at', { ascending: false }).limit(30),
        client.from('budgets').select('id,category,amount,currency,period_start,period_end').eq('user_id', userId).order('period_start', { ascending: false }).limit(30),
      ])
      const types = [
        'Task',
        'Habit',
        'Routine',
        'Learning path',
        'Learning progress',
        'Project',
        'Health record',
        'Expense',
        'Budget',
      ]

      const nextItems = results.flatMap((result, index) => {
        if (result.error) throw result.error
        return (result.data ?? []).map((row) => {
          const details = row as Record<string, unknown>
          return {
            id: `${types[index]}:${String(details.id)}`,
            type: types[index],
            label: contextLabel(types[index], details),
            details,
          }
        })
      })

      setItems(nextItems)
      setSelectedIds([])
      setConsent(false)
      setLoaded(true)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setLoadingContext(false)
    }
  }

  function toggleSelected(id: string) {
    setConsent(false)
    setSelectedIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    )
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanPrompt = prompt.trim()
    if (!cleanPrompt) {
      setError('Enter a question for the AI Mentor.')
      return
    }
    if (!consent) {
      setError('Confirm that you want to send this question and the selected records to Google Gemini.')
      return
    }

    setBusy(true)
    setError('')
    setAnswer('')
    try {
      const selectedContext: ContextRequest[] = items
        .filter((item) => selectedIds.includes(item.id))
        .map(({ type, label, details }) => ({
          type,
          label,
          details: JSON.stringify(providerDetails(details)),
        }))
      const { data, error: invokeError } = await client.functions.invoke('ai-mentor', {
        body: {
          prompt: cleanPrompt,
          context: selectedContext,
          consent: true,
        },
      })
      if (invokeError) throw await functionInvokeError(invokeError)
      if (typeof data?.answer !== 'string' || !data.answer.trim()) {
        throw new Error('The AI Mentor returned an empty response. Please try again.')
      }
      setAnswer(data.answer)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setConsent(false)
      setBusy(false)
    }
  }

  return (
    <div className="feature-page mentor-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">PERSONAL AI</div>
          <h1>Think it through.</h1>
          <p className="page-subtitle">Ask for help planning, reflecting, or finding a next step.</p>
        </div>
        <div className="today-pill"><span className="today-pulse" />Paid Gemini API required</div>
      </div>

      <p className="mentor-privacy-note">
        Your question and only the individual records you select are sent to Google Gemini when you submit.
        Nothing is sent just by opening this page or loading records. RESTART AI does not save these chats.
        Google's provider terms apply, including any applicable safety or legal logging.
      </p>

      <section className="feature-section">
        <div className="feature-section-heading">
          <div>
            <h2>Choose records for this request</h2>
            <p>Up to 30 newest records per type are shown. Select up to 20 for Gemini; selection resets after reload.</p>
          </div>
          <button className="button button-secondary" type="button" onClick={() => void loadContext()} disabled={loadingContext}>
            {loadingContext ? 'Loading…' : loaded ? 'Refresh records' : 'Load my records'}
          </button>
        </div>
        {!loaded ? (
          <div className="mentor-context-empty">
            Saved records will not be read until you choose to load them.
          </div>
        ) : items.length === 0 ? (
          <div className="mentor-context-empty">No saved records were found. You can still ask a general question.</div>
        ) : (
          <>
            <p className="mentor-selection-count" role="status">{selectedIds.length} record{selectedIds.length === 1 ? '' : 's'} selected</p>
            <div className="mentor-context-list">
              {items.map((item) => (
                <label
                  className={`mentor-context-item${selectedIds.includes(item.id) ? ' mentor-context-item-selected' : ''}`}
                  key={item.id}
                >
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(item.id)}
                    onChange={() => toggleSelected(item.id)}
                    disabled={!selectedIds.includes(item.id) && selectedIds.length >= 20}
                  />
                  <span className="mentor-context-type">{item.type}</span>
                  <span className="mentor-context-label">{item.label}</span>
                </label>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="feature-section">
        <div className="feature-section-heading">
          <div><h2>Your question</h2><p>Keep requests focused. Avoid including details you do not want processed by the provider.</p></div>
        </div>
        <form className="mentor-form" onSubmit={(event) => void submit(event)}>
          <label className="feature-field">
            <span>Message</span>
            <textarea
              value={prompt}
              onChange={(event) => {
                setPrompt(event.target.value)
                setConsent(false)
              }}
              maxLength={4000}
              rows={5}
              placeholder="What would you like help thinking through?"
              required
            />
          </label>
          <label className="mentor-consent">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span>I reviewed my message and selection. I agree to send them to Google Gemini for this request.</span>
          </label>
          {error && <p className="feature-error" role="alert">{error}</p>}
          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? 'Waiting for Gemini…' : 'Send to Gemini'}
          </button>
        </form>
      </section>

      {answer && (
        <section className="mentor-answer" aria-live="polite">
          <div className="feature-section-heading"><div><h2>AI Mentor response</h2><p>Review carefully; this is AI-generated guidance, not professional advice.</p></div></div>
          <div className="mentor-answer-body">{answer}</div>
        </section>
      )}
    </div>
  )
}

function contextLabel(type: string, details: Record<string, unknown>) {
  if (type === 'Health record') {
    return `${String(details.record_type ?? 'Metric')} · ${String(details.value ?? '')} ${String(details.unit ?? '')}`
  }
  if (type === 'Expense') {
    return `${String(details.category ?? 'Expense')} · ${String(details.amount ?? '')} ${String(details.currency ?? '')}`
  }
  if (type === 'Budget') {
    return `${String(details.category ?? 'Budget')} · ${String(details.amount ?? '')} ${String(details.currency ?? '')}`
  }
  return String(details.title ?? 'Untitled record')
}

function providerDetails(details: Record<string, unknown>) {
  const { id: _recordId, ...selectedDetails } = details
  return selectedDetails
}

function errorMessage(cause: unknown) {
  if (cause instanceof Error) return cause.message
  if (
    typeof cause === 'object'
    && cause !== null
    && 'message' in cause
    && typeof cause.message === 'string'
  ) {
    return cause.message
  }
  return 'The AI Mentor request failed. Check your connection and try again.'
}

async function functionInvokeError(cause: unknown) {
  if (
    typeof cause === 'object'
    && cause !== null
    && 'context' in cause
    && cause.context instanceof Response
  ) {
    try {
      const body: unknown = await cause.context.clone().json()
      if (
        typeof body === 'object'
        && body !== null
        && 'error' in body
        && typeof body.error === 'string'
      ) {
        return new Error(body.error)
      }
    } catch {
      return cause
    }
  }
  return cause
}
