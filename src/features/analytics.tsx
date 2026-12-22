import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { getLastSevenLocalDays, getLocalDateKey } from '../lib/dates'
import { useLocalDateKey } from '../lib/useLocalDateKey'

type DayActivity = {
  date: string
  label: string
  tasks: number
  habits: number
  learning: number
}

export function AnalyticsPage({
  client,
  userId,
}: {
  client: SupabaseClient
  userId: string
}) {
  const [days, setDays] = useState<DayActivity[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const today = useLocalDateKey()

  useEffect(() => {
    let active = true
    const range = getLastSevenLocalDays()
    async function load() {
      try {
        const [taskResult, habitResult, learningResult] = await Promise.all([
          client.from('tasks').select('completed_at').eq('user_id', userId).gte('completed_at', range.start.toISOString()).lt('completed_at', range.end.toISOString()),
          client.from('habit_logs').select('log_date, completed_count').eq('user_id', userId).gte('log_date', range.days[0].key).lte('log_date', range.days[range.days.length - 1].key),
          client.from('learning_progress').select('completed_at').eq('user_id', userId).eq('status', 'completed').gte('completed_at', range.start.toISOString()).lt('completed_at', range.end.toISOString()),
        ])
        const queryError = taskResult.error ?? habitResult.error ?? learningResult.error
        if (queryError) throw queryError
        if (!active) return

        const dailyActivity = range.days.map((day) => ({
          date: day.key,
          label: day.label,
          tasks: 0,
          habits: 0,
          learning: 0,
        }))
        const activity = new Map(dailyActivity.map((day) => [day.date, day]))
        for (const task of taskResult.data ?? []) {
          if (!task.completed_at) continue
          const day = activity.get(getLocalDateKey(new Date(task.completed_at)))
          if (day) day.tasks += 1
        }
        for (const log of habitResult.data ?? []) {
          const day = activity.get(log.log_date)
          if (day) day.habits += log.completed_count
        }
        for (const item of learningResult.data ?? []) {
          if (!item.completed_at) continue
          const day = activity.get(getLocalDateKey(new Date(item.completed_at)))
          if (day) day.learning += 1
        }
        setDays(dailyActivity)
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
  }, [client, userId, today])

  const totals = days.reduce(
    (result, day) => ({
      tasks: result.tasks + day.tasks,
      habits: result.habits + day.habits,
      learning: result.learning + day.learning,
    }),
    { tasks: 0, habits: 0, learning: 0 },
  )
  const hasActivity = totals.tasks + totals.habits + totals.learning > 0

  return (
    <div className="feature-page analytics-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">ANALYTICS</div>
          <h1>Progress, as recorded.</h1>
          <p className="page-subtitle">A seven-day view of completed tasks, habit check-ins, and learning items.</p>
        </div>
        <div className="today-pill"><span className="today-pulse" />Last 7 days</div>
      </div>

      {error && <p className="feature-error" role="alert">{error}</p>}
      {loading ? (
        <FeatureLoading />
      ) : (
        <>
          <div className="analytics-summary">
            <AnalyticsTotal label="Tasks completed" value={totals.tasks} />
            <AnalyticsTotal label="Habit check-ins" value={totals.habits} />
            <AnalyticsTotal label="Learning items" value={totals.learning} />
          </div>
          {hasActivity ? (
            <section className="analytics-chart-card">
              <div className="feature-section-heading">
                <div><h2>Recorded activity</h2><p>Counts come from records you explicitly completed.</p></div>
                <span className="chart-period">7 DAYS</span>
              </div>
              <div className="analytics-chart" role="img" aria-label="Bar chart of completed tasks, habit check-ins, and learning items by day">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={days} margin={{ top: 10, right: 12, left: -20, bottom: 0 }}>
                    <CartesianGrid stroke="#2a302c" strokeDasharray="3 5" vertical={false} />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fill: '#88928b', fontSize: 10 }} />
                    <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#707a72', fontSize: 9 }} />
                    <Tooltip
                      labelFormatter={(_label, payload) => payload?.[0]?.payload?.date ?? ''}
                      contentStyle={{ background: '#171c19', border: '1px solid #343c36', borderRadius: 7, color: '#e8e9e9', fontSize: 11 }}
                      cursor={{ fill: '#ffffff08' }}
                    />
                    <Bar dataKey="tasks" name="Tasks" fill="#c3ed82" radius={[3, 3, 0, 0]} maxBarSize={24} />
                    <Bar dataKey="habits" name="Habit check-ins" fill="#76976a" radius={[3, 3, 0, 0]} maxBarSize={24} />
                    <Bar dataKey="learning" name="Learning" fill="#b9c9ad" radius={[3, 3, 0, 0]} maxBarSize={24} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="chart-legend">
                <span><i className="legend-tasks" />Tasks</span>
                <span><i className="legend-habits" />Habit check-ins</span>
                <span><i className="legend-learning" />Learning items</span>
              </div>
            </section>
          ) : (
            <EmptyState
              title="No completed records in this period"
              detail="Complete a task, check in to a habit, or finish a learning item to see it reflected here. No estimates are included."
            />
          )}
          <p className="analytics-source-note">This view includes only records saved in your account during the selected period. Dates use your device’s local timezone.</p>
        </>
      )}
    </div>
  )
}

function AnalyticsTotal({ label, value }: { label: string; value: number }) {
  return (
    <article className="analytics-total">
      <span>{label}</span>
      <strong>{value}</strong>
      <small>in the last 7 days</small>
    </article>
  )
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="feature-empty"><span aria-hidden="true">⌁</span><h3>{title}</h3><p>{detail}</p></div>
}

function FeatureLoading() {
  return <div className="feature-loading" role="status"><span className="loading-indicator" /><span>Loading your records…</span></div>
}

function errorMessage(cause: unknown) {
  return cause instanceof Error ? cause.message : 'Something went wrong. Please try again.'
}
