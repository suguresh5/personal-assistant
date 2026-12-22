import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getLocalDayRange } from '../lib/dates'
import { useLocalDateKey } from '../lib/useLocalDateKey'

type DailySummary = {
  taskCount: number
  completedTasks: number
  activeHabits: number
  completedHabits: number
  learningCompleted: number
  activeRoutines: number
}

export function DailyOverview({
  client,
  userId,
}: {
  client: SupabaseClient
  userId: string
}) {
  const [summary, setSummary] = useState<DailySummary | null>(null)
  const [error, setError] = useState('')
  const today = useLocalDateKey()

  useEffect(() => {
    let active = true
    const { start, end } = getLocalDayRange()
    async function load() {
      try {
        const [taskResult, habitResult, logResult, learningResult, routineResult] = await Promise.all([
          client.from('tasks').select('id, status').eq('user_id', userId).gte('due_at', start.toISOString()).lt('due_at', end.toISOString()),
          client.from('habits').select('id, target_count').eq('user_id', userId).eq('is_active', true),
          client.from('habit_logs').select('habit_id, completed_count').eq('user_id', userId).eq('log_date', today),
          client.from('learning_progress').select('id').eq('user_id', userId).eq('status', 'completed').gte('completed_at', start.toISOString()).lt('completed_at', end.toISOString()),
          client.from('routines').select('id').eq('user_id', userId).eq('is_active', true),
        ])
        const queryError = taskResult.error ?? habitResult.error ?? logResult.error ?? learningResult.error ?? routineResult.error
        if (queryError) throw queryError
        if (!active) return

        const logs = logResult.data ?? []
        const completedHabits = (habitResult.data ?? []).filter((habit) => {
          const log = logs.find((item) => item.habit_id === habit.id)
          return (log?.completed_count ?? 0) >= habit.target_count
        }).length
        setSummary({
          taskCount: taskResult.data?.length ?? 0,
          completedTasks: taskResult.data?.filter((task) => task.status === 'completed').length ?? 0,
          activeHabits: habitResult.data?.length ?? 0,
          completedHabits,
          learningCompleted: learningResult.data?.length ?? 0,
          activeRoutines: routineResult.data?.length ?? 0,
        })
        setError('')
      } catch (cause) {
        if (active) setError(errorMessage(cause))
      }
    }

    void load()
    return () => {
      active = false
    }
  }, [client, userId, today])

  if (error) return <p className="feature-error" role="alert">Daily progress could not be loaded: {error}</p>
  if (!summary) return <div className="overview-grid"><div className="overview-loading">Loading your saved progress…</div></div>

  return (
    <section className="overview-grid" aria-label="Daily progress">
      <OverviewCard
        icon="▤"
        title="Tasks due today"
        value={summary.taskCount ? `${summary.completedTasks} / ${summary.taskCount}` : '—'}
        detail={summary.taskCount ? 'Completed / due today' : 'No tasks due today'}
      />
      <OverviewCard
        icon="◌"
        title="Habits"
        value={summary.activeHabits ? `${summary.completedHabits} / ${summary.activeHabits}` : '—'}
        detail={summary.activeHabits ? 'Completed today / active' : 'No active habits'}
      />
      <OverviewCard
        icon="⌁"
        title="Learning"
        value={String(summary.learningCompleted)}
        detail="Items completed today"
      />
      <OverviewCard
        icon="◷"
        title="Routines"
        value={String(summary.activeRoutines)}
        detail="Active routines"
        period="Active"
      />
    </section>
  )
}

function OverviewCard({ icon, title, value, detail, period = 'Today' }: {
  icon: string
  title: string
  value: string
  detail: string
  period?: string
}) {
  return (
    <article className="overview-card">
      <div className="overview-card-top">
        <span className="overview-icon" aria-hidden="true">{icon}</span>
        <span className="not-started">SAVED DATA</span>
      </div>
      <h3>{title}</h3>
      <p>{detail}</p>
      <div className="overview-card-bottom"><span>{period}</span><strong>{value}</strong></div>
    </article>
  )
}

function errorMessage(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Something went wrong. Please try again.'
}
