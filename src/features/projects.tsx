import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useLocalDateKey } from '../lib/useLocalDateKey'

type ProjectStatus = 'active' | 'paused' | 'completed' | 'archived'

type Project = {
  id: string
  title: string
  description: string | null
  status: ProjectStatus
}

type Milestone = {
  id: string
  project_id: string
  title: string
  due_date: string | null
  completed_at: string | null
}

export function ProjectsPage({
  client,
  userId,
}: {
  client: SupabaseClient
  userId: string
}) {
  const [projects, setProjects] = useState<Project[]>([])
  const [milestones, setMilestones] = useState<Milestone[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const today = useLocalDateKey()

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const [projectResult, milestoneResult] = await Promise.all([
          client.from('projects').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
          client.from('project_milestones').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
        ])
        const queryError = projectResult.error ?? milestoneResult.error
        if (queryError) throw queryError
        if (!active) return
        setProjects(projectResult.data ?? [])
        setMilestones(milestoneResult.data ?? [])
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

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const title = String(formData.get('title') ?? '').trim()
    const description = String(formData.get('description') ?? '').trim()
    if (!title) return
    const saved = await run(async () => {
      const { error: insertError } = await client.from('projects').insert({
        user_id: userId,
        title,
        description: description || null,
      })
      if (insertError) throw insertError
    })
    if (saved) form.reset()
  }

  async function updateProject(
    id: string,
    values: { title: string; description: string | null; status: ProjectStatus },
  ) {
    return run(async () => {
      const { error: updateError } = await client
        .from('projects')
        .update(values)
        .eq('id', id)
        .eq('user_id', userId)
      if (updateError) throw updateError
    })
  }

  async function addMilestone(projectId: string, title: string, dueDate: string) {
    return run(async () => {
      const { error: insertError } = await client.from('project_milestones').insert({
        user_id: userId,
        project_id: projectId,
        title,
        due_date: dueDate || null,
      })
      if (insertError) throw insertError
    })
  }

  async function toggleMilestone(milestone: Milestone) {
    return run(async () => {
      const { error: updateError } = await client
        .from('project_milestones')
        .update({ completed_at: milestone.completed_at ? null : new Date().toISOString() })
        .eq('id', milestone.id)
        .eq('user_id', userId)
      if (updateError) throw updateError
    })
  }

  const activeProjects = projects.filter((project) => project.status === 'active')
  const otherProjects = projects.filter((project) => project.status !== 'active')
  const milestonesFor = (projectId: string) => milestones.filter((item) => item.project_id === projectId)

  return (
    <div className="feature-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">PROJECTS</div>
          <h1>Move meaningful work forward.</h1>
          <p className="page-subtitle">Keep projects, next steps, and due dates together.</p>
        </div>
        <div className="today-pill"><span className="today-pulse" />Saved to your account</div>
      </div>

      <section className="feature-section">
        <div className="feature-section-heading">
          <div><h2>Start a project</h2><p>Break a larger goal into milestones you can complete one at a time.</p></div>
        </div>
        <form className="feature-create-form project-create-form" onSubmit={(event) => void createProject(event)}>
          <label className="feature-field">
            <span>Project name</span>
            <input name="title" maxLength={200} placeholder="What are you working toward?" required />
          </label>
          <label className="feature-field project-description-field">
            <span>Description <span className="optional-label">Optional</span></span>
            <input name="description" maxLength={1000} placeholder="Add context or an outcome" />
          </label>
          <button className="button button-primary" type="submit" disabled={busy}>Create project</button>
        </form>
      </section>

      {error && <p className="feature-error" role="alert">{error}</p>}
      {loading ? (
        <div className="feature-loading" role="status"><span className="loading-indicator" /><span>Loading your records…</span></div>
      ) : projects.length === 0 ? (
        <div className="feature-empty"><span aria-hidden="true">◫</span><h3>No projects yet</h3><p>Create a project above. Your workspace will show only projects and milestones you add.</p></div>
      ) : (
        <div className="project-list">
          {activeProjects.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              milestones={milestonesFor(project.id)}
              today={today}
              busy={busy}
              onUpdate={updateProject}
              onAddMilestone={addMilestone}
              onToggleMilestone={toggleMilestone}
            />
          ))}
          {otherProjects.length > 0 && (
            <details className="completed-group">
              <summary>Paused, completed, and archived <span>{otherProjects.length}</span></summary>
              <div className="project-list">
                {otherProjects.map((project) => (
                  <ProjectCard
                    key={project.id}
                    project={project}
                    milestones={milestonesFor(project.id)}
                    today={today}
                    busy={busy}
                    onUpdate={updateProject}
                    onAddMilestone={addMilestone}
                    onToggleMilestone={toggleMilestone}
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

function ProjectCard({
  project,
  milestones,
  today,
  busy,
  onUpdate,
  onAddMilestone,
  onToggleMilestone,
}: {
  project: Project
  milestones: Milestone[]
  today: string
  busy: boolean
  onUpdate: (id: string, values: { title: string; description: string | null; status: ProjectStatus }) => Promise<boolean>
  onAddMilestone: (projectId: string, title: string, dueDate: string) => Promise<boolean>
  onToggleMilestone: (milestone: Milestone) => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)
  const [addingMilestone, setAddingMilestone] = useState(false)
  const completedCount = milestones.filter((milestone) => milestone.completed_at).length

  async function saveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const title = String(formData.get('title') ?? '').trim()
    const description = String(formData.get('description') ?? '').trim()
    if (!title) return
    if (await onUpdate(project.id, { title, description: description || null, status: project.status })) {
      setEditing(false)
    }
  }

  async function changeStatus(status: ProjectStatus) {
    await onUpdate(project.id, { title: project.title, description: project.description, status })
  }

  async function submitMilestone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const title = String(formData.get('title') ?? '').trim()
    const dueDate = String(formData.get('due_date') ?? '')
    if (!title) return
    if (await onAddMilestone(project.id, title, dueDate)) {
      form.reset()
      setAddingMilestone(false)
    }
  }

  return (
    <article className="project-card">
      <div className="project-header">
        <div className="project-main">
          <span className={`project-status project-status-${project.status}`}>{statusLabel(project.status)}</span>
          <h2>{project.title}</h2>
          {project.description && <p>{project.description}</p>}
        </div>
        <div className="project-actions">
          <button className="text-button" type="button" onClick={() => setEditing(!editing)}>
            {editing ? 'Cancel edit' : 'Edit'}
          </button>
          <label className="project-status-field">
            <span className="visually-hidden">Status for {project.title}</span>
            <select
              value={project.status}
              disabled={busy}
              onChange={(event) => {
                const status = event.currentTarget.value
                if (isProjectStatus(status)) void changeStatus(status)
              }}
            >
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </select>
          </label>
        </div>
      </div>

      {editing && (
        <form className="project-edit-form" onSubmit={(event) => void saveProject(event)}>
          <label className="feature-field"><span>Project name</span><input name="title" defaultValue={project.title} maxLength={200} required /></label>
          <label className="feature-field"><span>Description</span><input name="description" defaultValue={project.description ?? ''} maxLength={1000} /></label>
          <button className="button button-primary button-small" type="submit" disabled={busy}>Save project</button>
        </form>
      )}

      <div className="project-progress">
        <span>{completedCount} of {milestones.length} milestones complete</span>
        <div className="progress-track"><span style={{ width: `${milestones.length ? (completedCount / milestones.length) * 100 : 0}%` }} /></div>
      </div>

      {milestones.length > 0 && (
        <ul className="project-milestones">
          {milestones.map((milestone) => {
            const completed = Boolean(milestone.completed_at)
            const overdue = Boolean(milestone.due_date && milestone.due_date < today && !completed)
            return (
              <li className={`project-milestone${completed ? ' project-milestone-complete' : ''}`} key={milestone.id}>
                <button
                  className="completion-control"
                  type="button"
                  aria-label={completed ? `Reopen ${milestone.title}` : `Complete ${milestone.title}`}
                  aria-pressed={completed}
                  disabled={busy}
                  onClick={() => void onToggleMilestone(milestone)}
                >
                  {completed ? '✓' : ''}
                </button>
                <span className="project-milestone-title">{milestone.title}</span>
                {milestone.due_date && (
                  <span className={`project-milestone-date${overdue ? ' project-milestone-overdue' : ''}`}>
                    {overdue ? 'Overdue · ' : ''}{formatDate(milestone.due_date)}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {addingMilestone ? (
        <form className="project-milestone-form" onSubmit={(event) => void submitMilestone(event)}>
          <label className="feature-field"><span>Milestone</span><input name="title" maxLength={200} placeholder="What is the next step?" required /></label>
          <label className="feature-field"><span>Due date <span className="optional-label">Optional</span></span><input name="due_date" type="date" /></label>
          <button className="button button-primary button-small" type="submit" disabled={busy}>Add milestone</button>
          <button className="text-button" type="button" onClick={() => setAddingMilestone(false)}>Cancel</button>
        </form>
      ) : (
        <button className="learning-add-item" type="button" onClick={() => setAddingMilestone(true)}>＋ Add milestone</button>
      )}
    </article>
  )
}

function statusLabel(status: ProjectStatus) {
  return status[0].toUpperCase() + status.slice(1)
}

function isProjectStatus(value: string): value is ProjectStatus {
  return value === 'active' || value === 'paused' || value === 'completed' || value === 'archived'
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(`${date}T12:00:00`))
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
  return 'Something went wrong. Please try again.'
}
