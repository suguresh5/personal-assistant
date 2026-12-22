import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useLocalDateKey } from '../lib/useLocalDateKey'

type Task = {
  id: string
  title: string
  description: string | null
  due_at: string | null
  status: string
  completed_at: string | null
}

type Habit = {
  id: string
  title: string
  cadence: string
  target_count: number
  is_active: boolean
}

type HabitLog = {
  habit_id: string
  completed_count: number
}

type Routine = {
  id: string
  title: string
  description: string | null
  cadence: string
  time_of_day: string | null
  is_active: boolean
}

type Section = 'tasks' | 'habits' | 'routines'

export function ProductivityPage({
  client,
  userId,
}: {
  client: SupabaseClient
  userId: string
}) {
  const [section, setSection] = useState<Section>('tasks')
  const [tasks, setTasks] = useState<Task[]>([])
  const [habits, setHabits] = useState<Habit[]>([])
  const [habitLogs, setHabitLogs] = useState<HabitLog[]>([])
  const [routines, setRoutines] = useState<Routine[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const today = useLocalDateKey()

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const [taskResult, habitResult, logResult, routineResult] = await Promise.all([
          client.from('tasks').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
          client.from('habits').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
          client.from('habit_logs').select('habit_id, completed_count').eq('user_id', userId).eq('log_date', today),
          client.from('routines').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
        ])
        const queryError = taskResult.error ?? habitResult.error ?? logResult.error ?? routineResult.error
        if (queryError) throw queryError
        if (!active) return
        setTasks(taskResult.data ?? [])
        setHabits(habitResult.data ?? [])
        setHabitLogs(logResult.data ?? [])
        setRoutines(routineResult.data ?? [])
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
  }, [client, userId, today, refreshKey])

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

  async function createTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const title = String(formData.get('title') ?? '').trim()
    const description = String(formData.get('description') ?? '').trim()
    const dueDate = String(formData.get('due_date') ?? '')
    if (!title) return
    const saved = await run(async () => {
      const { error: insertError } = await client.from('tasks').insert({
        user_id: userId,
        title,
        description: description || null,
        due_at: dueDate ? new Date(`${dueDate}T09:00:00`).toISOString() : null,
      })
      if (insertError) throw insertError
    })
    if (saved) form.reset()
  }

  async function updateTask(id: string, values: { title: string; description: string | null; due_at: string | null }) {
    return run(async () => {
      const { error: updateError } = await client.from('tasks').update(values).eq('id', id).eq('user_id', userId)
      if (updateError) throw updateError
    })
  }

  async function toggleTask(task: Task) {
    const completed = task.status !== 'completed'
    return run(async () => {
      const { error: updateError } = await client
        .from('tasks')
        .update({
          status: completed ? 'completed' : 'open',
          completed_at: completed ? new Date().toISOString() : null,
        })
        .eq('id', task.id)
        .eq('user_id', userId)
      if (updateError) throw updateError
    })
  }

  async function createHabit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const title = String(formData.get('title') ?? '').trim()
    const cadence = String(formData.get('cadence') ?? 'daily')
    if (!title) return
    const saved = await run(async () => {
      const { error: insertError } = await client.from('habits').insert({ user_id: userId, title, cadence })
      if (insertError) throw insertError
    })
    if (saved) form.reset()
  }

  async function updateHabit(id: string, values: { title: string; cadence: string }) {
    return run(async () => {
      const { error: updateError } = await client.from('habits').update(values).eq('id', id).eq('user_id', userId)
      if (updateError) throw updateError
    })
  }

  async function toggleHabit(habit: Habit) {
    return run(async () => {
      const { error: updateError } = await client
        .from('habits')
        .update({ is_active: !habit.is_active })
        .eq('id', habit.id)
        .eq('user_id', userId)
      if (updateError) throw updateError
    })
  }

  async function checkIn(habit: Habit) {
    const completedCount = habitLogs.find((log) => log.habit_id === habit.id)?.completed_count ?? 0
    if (completedCount >= habit.target_count) return
    return run(async () => {
      const { error: upsertError } = await client.from('habit_logs').upsert(
        {
          user_id: userId,
          habit_id: habit.id,
          log_date: today,
          completed_count: completedCount + 1,
        },
        { onConflict: 'habit_id,log_date' },
      )
      if (upsertError) throw upsertError
    })
  }

  async function createRoutine(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const title = String(formData.get('title') ?? '').trim()
    const cadence = String(formData.get('cadence') ?? 'daily')
    const time = String(formData.get('time_of_day') ?? '')
    if (!title) return
    const saved = await run(async () => {
      const { error: insertError } = await client.from('routines').insert({
        user_id: userId,
        title,
        cadence,
        time_of_day: time || null,
      })
      if (insertError) throw insertError
    })
    if (saved) form.reset()
  }

  async function updateRoutine(id: string, values: { title: string; cadence: string; time_of_day: string | null }) {
    return run(async () => {
      const { error: updateError } = await client.from('routines').update(values).eq('id', id).eq('user_id', userId)
      if (updateError) throw updateError
    })
  }

  async function toggleRoutine(routine: Routine) {
    return run(async () => {
      const { error: updateError } = await client
        .from('routines')
        .update({ is_active: !routine.is_active })
        .eq('id', routine.id)
        .eq('user_id', userId)
      if (updateError) throw updateError
    })
  }

  const activeTasks = tasks.filter((task) => task.status !== 'completed' && task.status !== 'cancelled')
  const completedTasks = tasks.filter((task) => task.status === 'completed')
  const activeHabits = habits.filter((habit) => habit.is_active)
  const inactiveHabits = habits.filter((habit) => !habit.is_active)
  const activeRoutines = routines.filter((routine) => routine.is_active)
  const inactiveRoutines = routines.filter((routine) => !routine.is_active)
  const logFor = (habitId: string) => habitLogs.find((log) => log.habit_id === habitId)?.completed_count ?? 0

  return (
    <div className="feature-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">PRODUCTIVITY</div>
          <h1>Make today manageable.</h1>
          <p className="page-subtitle">Plan tasks, build habits, and make routines your own.</p>
        </div>
        <div className="today-pill"><span className="today-pulse" />Saved to your account</div>
      </div>

      <div className="feature-tabs" role="tablist" aria-label="Productivity sections">
        {(['tasks', 'habits', 'routines'] as const).map((name) => (
          <button
            key={name}
            className={`feature-tab${section === name ? ' feature-tab-active' : ''}`}
            role="tab"
            aria-selected={section === name}
            onClick={() => setSection(name)}
          >
            {name[0].toUpperCase() + name.slice(1)}
            <span>{name === 'tasks' ? activeTasks.length : name === 'habits' ? activeHabits.length : activeRoutines.length}</span>
          </button>
        ))}
      </div>

      {error && <p className="feature-error" role="alert">{error}</p>}
      {loading ? (
        <FeatureLoading />
      ) : (
        <>
          {section === 'tasks' && (
            <section className="feature-section" role="tabpanel">
              <FeatureSectionHeading title="Your tasks" detail={`${activeTasks.length} open · ${completedTasks.length} completed`} />
              <form className="feature-create-form task-create-form" onSubmit={(event) => void createTask(event)}>
                <label className="feature-field">
                  <span>Task</span>
                  <input name="title" maxLength={200} placeholder="What needs doing?" required />
                </label>
                <label className="feature-field">
                  <span>Due date <span className="optional-label">Optional</span></span>
                  <input name="due_date" type="date" />
                </label>
                <label className="feature-field task-description-field">
                  <span>Notes <span className="optional-label">Optional</span></span>
                  <input name="description" maxLength={1000} placeholder="Add a little context" />
                </label>
                <button className="button button-primary" type="submit" disabled={busy}>Add task</button>
              </form>

              {activeTasks.length === 0 && completedTasks.length === 0 ? (
                <EmptyState title="No tasks yet" detail="Add a task above. Your list will contain only records you create." />
              ) : (
                <div className="feature-list">
                  {activeTasks.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      busy={busy}
                      onToggle={() => void toggleTask(task)}
                      onSave={(values) => updateTask(task.id, values)}
                    />
                  ))}
                  {completedTasks.length > 0 && (
                    <details className="completed-group">
                      <summary>Completed <span>{completedTasks.length}</span></summary>
                      <div className="feature-list completed-list">
                        {completedTasks.map((task) => (
                          <TaskRow
                            key={task.id}
                            task={task}
                            busy={busy}
                            onToggle={() => void toggleTask(task)}
                            onSave={(values) => updateTask(task.id, values)}
                          />
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </section>
          )}

          {section === 'habits' && (
            <section className="feature-section" role="tabpanel">
              <FeatureSectionHeading title="Habits" detail="Check in when you complete a habit. Each check-in is dated." />
              <form className="feature-create-form" onSubmit={(event) => void createHabit(event)}>
                <label className="feature-field">
                  <span>Habit</span>
                  <input name="title" maxLength={160} placeholder="What do you want to practice?" required />
                </label>
                <label className="feature-field">
                  <span>Cadence</span>
                  <select name="cadence" defaultValue="daily">
                    <option value="daily">Daily</option>
                    <option value="weekdays">Weekdays</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </label>
                <button className="button button-primary" type="submit" disabled={busy}>Add habit</button>
              </form>
              {habits.length === 0 ? (
                <EmptyState title="No habits yet" detail="Add a habit above to start recording consistency." />
              ) : (
                <div className="feature-list">
                  {activeHabits.map((habit) => (
                    <HabitRow
                      key={habit.id}
                      habit={habit}
                      completedCount={logFor(habit.id)}
                      busy={busy}
                      onCheckIn={() => void checkIn(habit)}
                      onSave={(values) => updateHabit(habit.id, values)}
                      onToggle={() => void toggleHabit(habit)}
                    />
                  ))}
                  {inactiveHabits.length > 0 && (
                    <details className="completed-group">
                      <summary>Paused habits <span>{inactiveHabits.length}</span></summary>
                      <div className="feature-list completed-list">
                        {inactiveHabits.map((habit) => (
                          <HabitRow
                            key={habit.id}
                            habit={habit}
                            completedCount={logFor(habit.id)}
                            busy={busy}
                            onCheckIn={() => void checkIn(habit)}
                            onSave={(values) => updateHabit(habit.id, values)}
                            onToggle={() => void toggleHabit(habit)}
                          />
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </section>
          )}

          {section === 'routines' && (
            <section className="feature-section" role="tabpanel">
              <FeatureSectionHeading title="Routines" detail="Create recurring intentions without treating a missed day as failure." />
              <form className="feature-create-form routine-create-form" onSubmit={(event) => void createRoutine(event)}>
                <label className="feature-field">
                  <span>Routine</span>
                  <input name="title" maxLength={160} placeholder="For example, morning walk" required />
                </label>
                <label className="feature-field">
                  <span>Cadence</span>
                  <select name="cadence" defaultValue="daily">
                    <option value="daily">Daily</option>
                    <option value="weekdays">Weekdays</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </label>
                <label className="feature-field">
                  <span>Time <span className="optional-label">Optional</span></span>
                  <input name="time_of_day" type="time" />
                </label>
                <button className="button button-primary" type="submit" disabled={busy}>Add routine</button>
              </form>
              {routines.length === 0 ? (
                <EmptyState title="No routines yet" detail="Add a routine above to give recurring activities a place in your day." />
              ) : (
                <div className="feature-list">
                  {activeRoutines.map((routine) => (
                    <RoutineRow
                      key={routine.id}
                      routine={routine}
                      busy={busy}
                      onSave={(values) => updateRoutine(routine.id, values)}
                      onToggle={() => void toggleRoutine(routine)}
                    />
                  ))}
                  {inactiveRoutines.length > 0 && (
                    <details className="completed-group">
                      <summary>Paused routines <span>{inactiveRoutines.length}</span></summary>
                      <div className="feature-list completed-list">
                        {inactiveRoutines.map((routine) => (
                          <RoutineRow
                            key={routine.id}
                            routine={routine}
                            busy={busy}
                            onSave={(values) => updateRoutine(routine.id, values)}
                            onToggle={() => void toggleRoutine(routine)}
                          />
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}

function TaskRow({
  task,
  busy,
  onToggle,
  onSave,
}: {
  task: Task
  busy: boolean
  onToggle: () => void
  onSave: (values: { title: string; description: string | null; due_at: string | null }) => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const title = String(formData.get('title') ?? '').trim()
    const description = String(formData.get('description') ?? '').trim()
    const dueDate = String(formData.get('due_date') ?? '')
    if (!title) return
    const updated = await onSave({
      title,
      description: description || null,
      due_at: dueDate ? new Date(`${dueDate}T09:00:00`).toISOString() : null,
    })
    if (updated) setEditing(false)
  }

  if (editing) {
    return (
      <form className="feature-row feature-edit-row task-edit-row" onSubmit={(event) => void save(event)}>
        <input name="title" defaultValue={task.title} maxLength={200} aria-label="Task title" required />
        <input name="due_date" type="date" defaultValue={task.due_at ? localDateInput(task.due_at) : ''} aria-label="Due date" />
        <input name="description" defaultValue={task.description ?? ''} maxLength={1000} aria-label="Task notes" placeholder="Notes (optional)" />
        <div className="row-actions">
          <button className="text-button" type="button" onClick={() => setEditing(false)}>Cancel</button>
          <button className="button button-primary button-small" type="submit" disabled={busy}>Save</button>
        </div>
      </form>
    )
  }

  return (
    <article className={`feature-row${task.status === 'completed' ? ' feature-row-done' : ''}`}>
      <button className="completion-control" type="button" onClick={onToggle} disabled={busy} aria-label={task.status === 'completed' ? `Reopen ${task.title}` : `Complete ${task.title}`}>
        {task.status === 'completed' ? '✓' : ''}
      </button>
      <div className="feature-row-main">
        <h3>{task.title}</h3>
        {task.description && <p>{task.description}</p>}
        {task.due_at && <span className="feature-row-meta">Due {new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(task.due_at))}</span>}
      </div>
      <div className="row-actions">
        <button className="text-button" type="button" onClick={() => setEditing(true)}>Edit</button>
      </div>
    </article>
  )
}

function HabitRow({
  habit,
  completedCount,
  busy,
  onCheckIn,
  onSave,
  onToggle,
}: {
  habit: Habit
  completedCount: number
  busy: boolean
  onCheckIn: () => void
  onSave: (values: { title: string; cadence: string }) => Promise<boolean>
  onToggle: () => void
}) {
  const [editing, setEditing] = useState(false)
  const isComplete = completedCount >= habit.target_count

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const title = String(formData.get('title') ?? '').trim()
    const cadence = String(formData.get('cadence') ?? 'daily')
    if (!title) return
    if (await onSave({ title, cadence })) setEditing(false)
  }

  if (editing) {
    return (
      <form className="feature-row feature-edit-row" onSubmit={(event) => void save(event)}>
        <input name="title" defaultValue={habit.title} maxLength={160} aria-label="Habit title" required />
        <select name="cadence" defaultValue={habit.cadence} aria-label="Habit cadence">
          <option value="daily">Daily</option><option value="weekdays">Weekdays</option><option value="weekly">Weekly</option>
        </select>
        <div className="row-actions">
          <button className="text-button" type="button" onClick={() => setEditing(false)}>Cancel</button>
          <button className="button button-primary button-small" type="submit" disabled={busy}>Save</button>
        </div>
      </form>
    )
  }

  return (
    <article className="feature-row">
      <span className={`habit-status${isComplete ? ' habit-status-complete' : ''}`} aria-hidden="true">{isComplete ? '✓' : '·'}</span>
      <div className="feature-row-main">
        <h3>{habit.title}</h3>
        <p>{habit.cadence[0].toUpperCase() + habit.cadence.slice(1)} · {isComplete ? 'Completed today' : 'Not checked in today'}</p>
      </div>
      <div className="row-actions">
        {habit.is_active && !isComplete && <button className="button button-secondary button-small" type="button" onClick={onCheckIn} disabled={busy}>Check in</button>}
        <button className="text-button" type="button" onClick={() => setEditing(true)}>Edit</button>
        <button className="text-button" type="button" onClick={onToggle} disabled={busy}>{habit.is_active ? 'Pause' : 'Resume'}</button>
      </div>
    </article>
  )
}

function RoutineRow({
  routine,
  busy,
  onSave,
  onToggle,
}: {
  routine: Routine
  busy: boolean
  onSave: (values: { title: string; cadence: string; time_of_day: string | null }) => Promise<boolean>
  onToggle: () => void
}) {
  const [editing, setEditing] = useState(false)

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const title = String(formData.get('title') ?? '').trim()
    const cadence = String(formData.get('cadence') ?? 'daily')
    const time = String(formData.get('time_of_day') ?? '')
    if (!title) return
    if (await onSave({ title, cadence, time_of_day: time || null })) setEditing(false)
  }

  if (editing) {
    return (
      <form className="feature-row feature-edit-row" onSubmit={(event) => void save(event)}>
        <input name="title" defaultValue={routine.title} maxLength={160} aria-label="Routine title" required />
        <select name="cadence" defaultValue={routine.cadence} aria-label="Routine cadence">
          <option value="daily">Daily</option><option value="weekdays">Weekdays</option><option value="weekly">Weekly</option>
        </select>
        <input name="time_of_day" type="time" defaultValue={routine.time_of_day?.slice(0, 5) ?? ''} aria-label="Routine time" />
        <div className="row-actions">
          <button className="text-button" type="button" onClick={() => setEditing(false)}>Cancel</button>
          <button className="button button-primary button-small" type="submit" disabled={busy}>Save</button>
        </div>
      </form>
    )
  }

  return (
    <article className="feature-row">
      <span className="habit-status" aria-hidden="true">◷</span>
      <div className="feature-row-main">
        <h3>{routine.title}</h3>
        <p>{routine.cadence[0].toUpperCase() + routine.cadence.slice(1)}{routine.time_of_day ? ` · ${routine.time_of_day.slice(0, 5)}` : ''}</p>
      </div>
      <div className="row-actions">
        <button className="text-button" type="button" onClick={() => setEditing(true)}>Edit</button>
        <button className="text-button" type="button" onClick={onToggle} disabled={busy}>{routine.is_active ? 'Pause' : 'Resume'}</button>
      </div>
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

function localDateInput(value: string) {
  const date = new Date(value)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function errorMessage(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Something went wrong. Please try again.'
}
