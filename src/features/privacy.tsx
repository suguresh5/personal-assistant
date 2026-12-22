import { useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

const userDataTables = [
  'goals',
  'schedules',
  'tasks',
  'habits',
  'habit_logs',
  'learning_paths',
  'learning_progress',
  'projects',
  'project_milestones',
  'focus_sessions',
  'devices',
  'tracking_permissions',
  'daily_summaries',
  'health_records',
  'expenses',
  'budgets',
  'github_connections',
  'agent_conversations',
  'agent_recommendations',
  'agent_actions',
  'weekly_reports',
  'desktop_activity',
  'routines',
  'automatic_activity_events',
] as const

const exportPageSize = 500

export function PrivacyPage({
  client,
  userId,
  email,
}: {
  client: SupabaseClient
  userId: string
  email: string
}) {
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function exportData() {
    setExporting(true)
    setError('')
    setMessage('')

    try {
      const [profileResult, ...tableResults] = await Promise.all([
        client.from('profiles').select('*').eq('id', userId).maybeSingle(),
        ...userDataTables.map((table) => loadUserRows(client, table, userId)),
      ])
      if (profileResult.error) throw profileResult.error
      if (!profileResult.data) {
        throw new Error('Your account profile was not found. The export was not downloaded.')
      }

      const records = Object.fromEntries(
        userDataTables.map((table, index) => [table, tableResults[index]]),
      )
      const exportedAt = new Date()
      const exportFile = {
        format: 'restart-ai-data-export',
        version: 1,
        exportedAt: exportedAt.toISOString(),
        account: {
          userId,
          email,
          profile: profileResult.data,
        },
        records,
      }
      const blob = new Blob([JSON.stringify(exportFile, null, 2)], {
        type: 'application/json',
      })
      const downloadUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = `restart-ai-data-${exportedAt.toISOString().slice(0, 10)}.json`
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
      setMessage('Your export was downloaded. Check your browser’s downloads.')
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="privacy-page">
      <div className="page-heading settings-heading">
        <div>
          <div className="eyebrow">YOUR DATA</div>
          <h1>Privacy Center</h1>
          <p className="page-subtitle">See what this workspace stores and download a copy of your records.</p>
        </div>
      </div>

      <div className="privacy-layout">
        <section className="settings-card privacy-card">
          <div className="settings-card-heading">
            <div className="settings-card-icon">◉</div>
            <div><h2>Data in this workspace</h2><p>Saved to your RESTART AI account.</p></div>
          </div>
          <ul className="privacy-list">
            <li>Profile details and account preferences</li>
            <li>Tasks, habits, check-ins, and routines</li>
            <li>Learning paths and progress</li>
            <li>Projects and milestone progress</li>
            <li>Manually entered expenses and budgets</li>
            <li>Manually entered health and fitness records</li>
            <li>Other records saved to your account, if present</li>
          </ul>
          <p className="privacy-note">
            Daily and weekly reports are calculated from saved records. This web app does not currently collect
            device activity or connect to health or banking services. The AI Mentor sends a question and only the
            specific saved records you select to Google Gemini after you confirm each request. Public GitHub lookup
            reads public profile and repository data and does not save it to your account. AI request protection
            stores a rolling request count per account, not your prompt or response. Google's provider terms apply
            to AI requests, including any applicable safety or legal logging.
          </p>
        </section>

        <section className="settings-card privacy-card">
          <div className="settings-card-heading">
            <div className="settings-card-icon account-icon">↓</div>
            <div><h2>Download your data</h2><p>Get a JSON copy of your account records.</p></div>
          </div>
          <p className="privacy-note">
            The export includes your profile and all user-owned records available in the database. It is created
            only when you request it and saved through your browser’s normal download flow.
          </p>
          {error && <p className="form-message form-error" role="alert">{error}</p>}
          {message && <p className="form-message form-success" role="status">{message}</p>}
          <button
            className="button button-primary privacy-export"
            type="button"
            onClick={() => void exportData()}
            disabled={exporting}
            aria-busy={exporting}
          >
            {exporting ? 'Preparing export…' : 'Download my data'}
          </button>
        </section>
      </div>
    </div>
  )
}

async function loadUserRows(
  client: SupabaseClient,
  table: (typeof userDataTables)[number],
  userId: string,
) {
  const rows: unknown[] = []

  for (let offset = 0; ; offset += exportPageSize) {
    const { data, error } = await client
      .from(table)
      .select('*')
      .eq('user_id', userId)
      .order('id', { ascending: true })
      .range(offset, offset + exportPageSize - 1)

    if (error) throw error
    const page = data ?? []
    rows.push(...page)
    if (page.length < exportPageSize) return rows
  }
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
  return 'Your data export could not be prepared. Please try again.'
}
