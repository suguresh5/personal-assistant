import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

type LearningPath = {
  id: string
  title: string
  subject: string
  description: string | null
  is_active: boolean
}

type LearningItem = {
  id: string
  learning_path_id: string
  title: string
  status: 'not_started' | 'in_progress' | 'completed'
  completed_at: string | null
}

export function LearningPage({
  client,
  userId,
}: {
  client: SupabaseClient
  userId: string
}) {
  const [paths, setPaths] = useState<LearningPath[]>([])
  const [items, setItems] = useState<LearningItem[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const [pathResult, itemResult] = await Promise.all([
          client.from('learning_paths').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
          client.from('learning_progress').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
        ])
        const queryError = pathResult.error ?? itemResult.error
        if (queryError) throw queryError
        if (!active) return
        setPaths(pathResult.data ?? [])
        setItems(itemResult.data ?? [])
        setError('')
      } catch (cause) {
        if (active) setError(errorMessage(cause))
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()
    return () => {
      active = false
    }
  }, [client, userId, refreshKey])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
      setRefreshKey((value) => value + 1)
      return true
    } catch (cause) {
      setError(errorMessage(cause))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function createPath(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const title = String(formData.get('title') ?? '').trim()
    const subject = String(formData.get('subject') ?? '').trim()
    const description = String(formData.get('description') ?? '').trim()
    if (!title || !subject) return
    const saved = await run(async () => {
      const { error: insertError } = await client.from('learning_paths').insert({
        user_id: userId,
        title,
        subject,
        description: description || null,
      })
      if (insertError) throw insertError
    })
    if (saved) form.reset()
  }

  async function updatePath(id: string, values: { title: string; subject: string; description: string | null }) {
    return run(async () => {
      const { error: updateError } = await client
        .from('learning_paths')
        .update(values)
        .eq('id', id)
        .eq('user_id', userId)
      if (updateError) throw updateError
    })
  }

  async function togglePath(path: LearningPath) {
    return run(async () => {
      const { error: updateError } = await client
        .from('learning_paths')
        .update({ is_active: !path.is_active })
        .eq('id', path.id)
        .eq('user_id', userId)
      if (updateError) throw updateError
    })
  }

  async function addItem(pathId: string, title: string) {
    return run(async () => {
      const { error: insertError } = await client.from('learning_progress').insert({
        user_id: userId,
        learning_path_id: pathId,
        title,
      })
      if (insertError) throw insertError
    })
  }

  async function updateItem(item: LearningItem, status: LearningItem['status']) {
    if (item.status === status) return true
    return run(async () => {
      const { error: updateError } = await client
        .from('learning_progress')
        .update({
          status,
          completed_at: status === 'completed' ? new Date().toISOString() : null,
        })
        .eq('id', item.id)
        .eq('user_id', userId)
      if (updateError) throw updateError
    })
  }

  const activePaths = paths.filter((path) => path.is_active)
  const pausedPaths = paths.filter((path) => !path.is_active)
  const itemsFor = (pathId: string) => items.filter((item) => item.learning_path_id === pathId)

  return (
    <div className="feature-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">CAREER INTELLIGENCE</div>
          <h1>Learn at your pace.</h1>
          <p className="page-subtitle">Create your own learning paths and record progress as you go.</p>
        </div>
        <div className="today-pill"><span className="today-pulse" />Saved to your account</div>
      </div>

      <section className="feature-section">
        <FeatureSectionHeading title="Create a learning path" detail="Start with a subject, then add the topics or milestones you want to cover." />
        <form className="feature-create-form learning-create-form" onSubmit={(event) => void createPath(event)}>
          <label className="feature-field">
            <span>Path name</span>
            <input name="title" maxLength={160} placeholder="For example, Java foundations" required />
          </label>
          <label className="feature-field">
            <span>Subject</span>
            <input name="subject" maxLength={120} placeholder="Java, SQL, DSA…" required />
          </label>
          <label className="feature-field learning-description-field">
            <span>Description <span className="optional-label">Optional</span></span>
            <input name="description" maxLength={1000} placeholder="What are you aiming to learn?" />
          </label>
          <button className="button button-primary" type="submit" disabled={busy}>Create path</button>
        </form>
      </section>

      {error && <p className="feature-error" role="alert">{error}</p>}
      {loading ? (
        <FeatureLoading />
      ) : paths.length === 0 ? (
        <EmptyState title="No learning paths yet" detail="Create a path above to begin recording your learning progress." />
      ) : (
        <div className="learning-paths">
          {activePaths.map((path) => (
            <LearningPathCard
              key={path.id}
              path={path}
              items={itemsFor(path.id)}
              busy={busy}
              onSave={(values) => updatePath(path.id, values)}
              onToggle={() => void togglePath(path)}
              onAddItem={(title) => addItem(path.id, title)}
              onUpdateItem={updateItem}
            />
          ))}
          {pausedPaths.length > 0 && (
            <details className="completed-group paused-path-group">
              <summary>Paused paths <span>{pausedPaths.length}</span></summary>
              <div className="learning-paths">
                {pausedPaths.map((path) => (
                  <LearningPathCard
                    key={path.id}
                    path={path}
                    items={itemsFor(path.id)}
                    busy={busy}
                    onSave={(values) => updatePath(path.id, values)}
                    onToggle={() => void togglePath(path)}
                    onAddItem={(title) => addItem(path.id, title)}
                    onUpdateItem={updateItem}
                  />
                ))}
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  )
}

function LearningPathCard({
  path,
  items,
  busy,
  onSave,
  onToggle,
  onAddItem,
  onUpdateItem,
}: {
  path: LearningPath
  items: LearningItem[]
  busy: boolean
  onSave: (values: { title: string; subject: string; description: string | null }) => Promise<boolean>
  onToggle: () => void
  onAddItem: (title: string) => Promise<boolean>
  onUpdateItem: (item: LearningItem, status: LearningItem['status']) => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)
  const [addingItem, setAddingItem] = useState(false)
  const completed = items.filter((item) => item.status === 'completed').length

  async function savePath(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const title = String(formData.get('title') ?? '').trim()
    const subject = String(formData.get('subject') ?? '').trim()
    const description = String(formData.get('description') ?? '').trim()
    if (!title || !subject) return
    if (await onSave({ title, subject, description: description || null })) setEditing(false)
  }

  async function addProgressItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const title = String(new FormData(form).get('title') ?? '').trim()
    if (!title) return
    if (await onAddItem(title)) {
      form.reset()
      setAddingItem(false)
    }
  }

  return (
    <article className="learning-path-card">
      <div className="learning-path-header">
        <div className="learning-subject-mark">{path.subject.slice(0, 1).toUpperCase()}</div>
        <div className="learning-path-main">
          <span className="learning-subject">{path.subject}</span>
          <h2>{path.title}</h2>
          {path.description && <p>{path.description}</p>}
        </div>
        <div className="learning-path-actions">
          <button className="text-button" type="button" onClick={() => setEditing(!editing)}>{editing ? 'Cancel edit' : 'Edit path'}</button>
          <button className="text-button" type="button" onClick={onToggle} disabled={busy}>{path.is_active ? 'Pause' : 'Resume'}</button>
        </div>
      </div>

      {editing && (
        <form className="learning-edit-form" onSubmit={(event) => void savePath(event)}>
          <label className="feature-field"><span>Path name</span><input name="title" defaultValue={path.title} maxLength={160} required /></label>
          <label className="feature-field"><span>Subject</span><input name="subject" defaultValue={path.subject} maxLength={120} required /></label>
          <label className="feature-field"><span>Description</span><input name="description" defaultValue={path.description ?? ''} maxLength={1000} /></label>
          <button className="button button-primary button-small" type="submit" disabled={busy}>Save path</button>
        </form>
      )}

      <div className="learning-progress-summary">
        <span>{completed} of {items.length} items completed</span>
        <div className="progress-track"><span style={{ width: `${items.length ? (completed / items.length) * 100 : 0}%` }} /></div>
      </div>

      {items.length > 0 && (
        <div className="learning-items">
          {items.map((item) => (
            <div className={`learning-item${item.status === 'completed' ? ' learning-item-complete' : ''}`} key={item.id}>
              <span className="learning-item-mark" aria-hidden="true">{item.status === 'completed' ? '✓' : '·'}</span>
              <span className="learning-item-title">{item.title}</span>
              <select
                aria-label={`Progress for ${item.title}`}
                value={item.status}
                disabled={busy}
                onChange={(event) => void onUpdateItem(item, event.currentTarget.value as LearningItem['status'])}
              >
                <option value="not_started">Not started</option>
                <option value="in_progress">In progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          ))}
        </div>
      )}

      {addingItem ? (
        <form className="learning-add-item-form" onSubmit={(event) => void addProgressItem(event)}>
          <input name="title" maxLength={200} placeholder="Add a topic or milestone" aria-label="Learning topic" required />
          <button className="button button-primary button-small" type="submit" disabled={busy}>Add item</button>
          <button className="text-button" type="button" onClick={() => setAddingItem(false)}>Cancel</button>
        </form>
      ) : (
        <button className="learning-add-item" type="button" onClick={() => setAddingItem(true)}>＋ Add topic or milestone</button>
      )}
    </article>
  )
}

function FeatureSectionHeading({ title, detail }: { title: string; detail: string }) {
  return <div className="feature-section-heading"><div><h2>{title}</h2><p>{detail}</p></div></div>
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="feature-empty"><span aria-hidden="true">＋</span><h3>{title}</h3><p>{detail}</p></div>
}

function FeatureLoading() {
  return <div className="feature-loading" role="status"><span className="loading-indicator" /><span>Loading your records…</span></div>
}

function errorMessage(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Something went wrong. Please try again.'
}
