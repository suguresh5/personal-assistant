import { useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'

type DesktopSnapshot = {
  app_name: string
  idle_seconds: number
  active_seconds: number
  sampled_at: string
}

export function ActivityCollector({
  client,
  userId,
}: {
  client: SupabaseClient
  userId: string
}) {
  const [tracking, setTracking] = useState(false)
  const [paused, setPaused] = useState(() => localStorage.getItem('restart.windowsActivityPaused') === 'true')

  useEffect(() => {
    let active = true
    const handleTracking = (event: Event) => {
      const detail = (event as CustomEvent<{ enabled: boolean; paused: boolean }>).detail
      setTracking(detail.enabled)
      setPaused(detail.paused)
    }
    window.addEventListener('restart:desktop-tracking', handleTracking)
    void (async () => {
      try {
        const { data, error } = await client
          .from('tracking_permissions')
          .select('enabled')
          .eq('user_id', userId)
          .eq('permission_type', 'windows_activity')
          .maybeSingle()
        if (!active) return
        if (error) {
          window.dispatchEvent(new CustomEvent('restart:desktop-tracking-error', { detail: error.message }))
          return
        }
        setTracking((data as TrackingPermission | null)?.enabled ?? false)
      } catch (cause) {
        if (active) {
          window.dispatchEvent(new CustomEvent('restart:desktop-tracking-error', { detail: errorMessage(cause) }))
        }
      }
    })()
    return () => {
      active = false
      window.removeEventListener('restart:desktop-tracking', handleTracking)
    }
  }, [client, userId])

  useEffect(() => {
    if (!tracking || paused || !isTauri()) return

    let active = true
    let capturing = false
    async function capture() {
      if (capturing) return
      capturing = true
      try {
        const { invoke } = await import('@tauri-apps/api/core')
        const snapshot = await invoke<DesktopSnapshot>('sample_desktop_activity')
        const { data, error } = await client
          .from('automatic_activity_events')
          .insert({
            user_id: userId,
            source: 'windows',
            device_name: 'This Windows device',
            app_name: snapshot.app_name,
            category: categorizeApp(snapshot.app_name),
            active_seconds: snapshot.active_seconds,
            idle_seconds: snapshot.idle_seconds,
            observed_at: snapshot.sampled_at,
          })
          .select('id,source,app_name,category,active_seconds,idle_seconds,observed_at')
          .single()
        if (error) throw error
        if (active) {
          window.dispatchEvent(new CustomEvent('restart:desktop-activity', { detail: data }))
        }
      } catch (cause) {
        if (active) {
          window.dispatchEvent(new CustomEvent('restart:desktop-tracking-error', { detail: errorMessage(cause) }))
          setPaused(true)
        }
      } finally {
        capturing = false
      }
    }
    void capture()
    const interval = window.setInterval(() => void capture(), 30_000)
    return () => {
      active = false
      window.clearInterval(interval)
    }
  }, [client, paused, tracking, userId])

  return null
}

function dispatchDesktopTracking(enabled: boolean, paused: boolean) {
  window.dispatchEvent(new CustomEvent('restart:desktop-tracking', {
    detail: { enabled, paused },
  }))
}

type TrackingPermission = {
  enabled: boolean
}

type AutomaticEvent = {
  id: string
  source: 'windows' | 'android'
  app_name: string
  category: string
  active_seconds: number
  idle_seconds: number
  observed_at: string
}

export function ActivityPage({
  client,
  userId,
}: {
  client: SupabaseClient
  userId: string
}) {
  const [enabled, setEnabled] = useState(false)
  const [paused, setPaused] = useState(() => localStorage.getItem('restart.windowsActivityPaused') === 'true')
  const [desktopAvailable] = useState(isTauri)
  const [snapshot, setSnapshot] = useState<DesktopSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [automaticEvents, setAutomaticEvents] = useState<AutomaticEvent[]>([])

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const { data, error: permissionError } = await client
          .from('tracking_permissions')
          .select('enabled')
          .eq('user_id', userId)
          .eq('permission_type', 'windows_activity')
          .maybeSingle()
        if (permissionError) throw permissionError
        if (!active) return
        setEnabled((data as TrackingPermission | null)?.enabled ?? false)
        const since = new Date()
        since.setDate(since.getDate() - 7)
        const { data: events, error: eventsError } = await client
          .from('automatic_activity_events')
          .select('id,source,app_name,category,active_seconds,idle_seconds,observed_at')
          .eq('user_id', userId)
          .gte('observed_at', since.toISOString())
          .order('observed_at', { ascending: false })
          .limit(500)
        if (eventsError) {
          if (
            'code' in eventsError
            && eventsError.code === 'PGRST205'
          ) {
            throw new Error('The automatic activity table is missing from this Supabase database. Apply supabase/migrations/202612030005_automatic_activity.sql to the configured project and refresh this page.')
          }
          throw eventsError
        }
        if (active) setAutomaticEvents((events ?? []) as AutomaticEvent[])
        const latestDesktopEvent = (events ?? []).find((event) => event.source === 'windows') as AutomaticEvent | undefined
        if (active && latestDesktopEvent) {
          setSnapshot({
            app_name: latestDesktopEvent.app_name,
            active_seconds: latestDesktopEvent.active_seconds,
            idle_seconds: latestDesktopEvent.idle_seconds,
            sampled_at: latestDesktopEvent.observed_at,
          })
        }
      } catch (cause) {
        if (active) setError(errorMessage(cause))
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [client, userId])

  useEffect(() => {
    const handleActivity = (event: Event) => {
      const savedEvent = (event as CustomEvent<AutomaticEvent>).detail
      setAutomaticEvents((current) =>
        [savedEvent, ...current.filter((item) => item.id !== savedEvent.id)].slice(0, 500),
      )
      if (savedEvent.source === 'windows') {
        setSnapshot({
          app_name: savedEvent.app_name,
          active_seconds: savedEvent.active_seconds,
          idle_seconds: savedEvent.idle_seconds,
          sampled_at: savedEvent.observed_at,
        })
      }
    }
    const handleError = (event: Event) => {
      setError(String((event as CustomEvent<string>).detail ?? 'Desktop tracking failed.'))
    }
    window.addEventListener('restart:desktop-activity', handleActivity)
    window.addEventListener('restart:desktop-tracking-error', handleError)
    return () => {
      window.removeEventListener('restart:desktop-activity', handleActivity)
      window.removeEventListener('restart:desktop-tracking-error', handleError)
    }
  }, [])

  async function setTracking(nextEnabled: boolean) {
    setBusy(true)
    setError('')
    try {
      const { error: saveError } = await client
        .from('tracking_permissions')
        .upsert({
          user_id: userId,
          permission_type: 'windows_activity',
          enabled: nextEnabled,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id,permission_type' })
      if (saveError) throw saveError
      setEnabled(nextEnabled)
      if (!nextEnabled) {
        setPaused(false)
        localStorage.removeItem('restart.windowsActivityPaused')
        dispatchDesktopTracking(nextEnabled, false)
      } else {
        dispatchDesktopTracking(true, paused)
      }
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="feature-page activity-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">DIGITAL ACTIVITY</div>
          <h1>Understand your computer time.</h1>
          <p className="page-subtitle">A Windows companion can measure active and idle time for app names only.</p>
        </div>
        <div className="today-pill">
          <span className="today-pulse" />
          {enabled && !paused ? 'Tracking active' : enabled ? 'Tracking paused' : 'Tracking off'}
        </div>
      </div>

      <p className="activity-privacy-note">
        Tracking is disabled until you enable it here. No window titles, URLs, file names, clipboard content,
        keystrokes, screenshots, or other screen content are collected. Use Pause to stop immediately and Quit
        in the Windows companion to end the desktop process.
      </p>

      {loading ? (
        <div className="feature-loading" role="status"><span className="loading-indicator" /><span>Loading tracking settings…</span></div>
      ) : (
        <>
          <section className="feature-section activity-status-card">
            <div className="feature-section-heading">
              <div>
                <h2>Windows app tracking</h2>
                <p>{desktopAvailable ? 'The RESTART AI desktop companion is available.' : 'Open RESTART AI through the Windows companion to collect desktop activity.'}</p>
              </div>
            </div>
            <div className="activity-controls">
              {!enabled ? (
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() => void setTracking(true)}
                  disabled={busy || !desktopAvailable}
                >
                  {busy ? 'Saving…' : 'Enable app tracking'}
                </button>
              ) : (
                <>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => {
                      setPaused((current) => {
                        const nextPaused = !current
                        localStorage.setItem('restart.windowsActivityPaused', String(nextPaused))
                        dispatchDesktopTracking(enabled, nextPaused)
                        return nextPaused
                      })
                    }}
                    disabled={busy || !desktopAvailable}
                  >
                    {paused ? 'Resume tracking' : 'Pause tracking'}
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => void quitCompanion()}
                    disabled={busy || !desktopAvailable}
                  >
                    Quit companion
                  </button>
                  <button
                    className="button button-danger"
                    type="button"
                    onClick={() => void setTracking(false)}
                    disabled={busy}
                  >
                    Turn tracking off
                  </button>
                </>
              )}
            </div>
            {!desktopAvailable && (
              <p className="activity-browser-note">
                This browser session can manage the consent setting, but it cannot read foreground applications or
                Windows idle time. Desktop activity requires the companion and Windows toolchain.
              </p>
            )}
          </section>

          {snapshot && (
            <section className="feature-section activity-snapshot">
              <div className="feature-section-heading">
                <div><h2>Latest desktop sample</h2><p>{formatTimestamp(snapshot.sampled_at)}</p></div>
              </div>
              <dl className="activity-snapshot-grid">
                <div><dt>Foreground app</dt><dd>{snapshot.app_name}</dd></div>
                <div><dt>Active in sample</dt><dd>{formatSeconds(snapshot.active_seconds)}</dd></div>
                <div><dt>Idle in sample</dt><dd>{formatSeconds(snapshot.idle_seconds)}</dd></div>
              </dl>
            </section>
          )}

          {automaticEvents.length > 0 && (
            <section className="feature-section activity-growth">
              <div className="feature-section-heading">
                <div>
                  <h2>Seven-day automatic activity</h2>
                  <p>Measured time grouped across your connected sources.</p>
                </div>
              </div>
              {renderGrowthSummary(automaticEvents)}
              <div className="activity-source-grid">
                {renderSourceSummary('windows', automaticEvents)}
                {renderSourceSummary('android', automaticEvents)}
              </div>
            </section>
          )}
        </>
      )}

      {error && <p className="feature-error" role="alert">{error}</p>}
    </div>
  )
}

function isTauri() {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

function formatSeconds(seconds: number) {
  const total = Math.max(0, Math.round(seconds))
  const minutes = Math.floor(total / 60)
  const remaining = total % 60
  return minutes > 0 ? `${minutes}m ${remaining}s` : `${remaining}s`
}

function formatTimestamp(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'Time unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function categorizeApp(appName: string) {
  const normalized = appName.toLowerCase()
  if (/code|devenv|studio|terminal|powershell|git|pycharm|android/.test(normalized)) return 'learning'
  if (/chrome|edge|firefox|browser|safari/.test(normalized)) return 'learning'
  if (/teams|slack|outlook|mail|discord|whatsapp/.test(normalized)) return 'communication'
  if (/spotify|vlc|netflix|game|steam/.test(normalized)) return 'entertainment'
  return 'other'
}

function renderGrowthSummary(events: AutomaticEvent[]) {
  const active = events.reduce((total, event) => total + event.active_seconds, 0)
  const idle = events.reduce((total, event) => total + event.idle_seconds, 0)
  const categories = new Map<string, number>()
  events.forEach((event) => {
    categories.set(event.category, (categories.get(event.category) ?? 0) + event.active_seconds)
  })
  const topCategory = [...categories.entries()].sort((a, b) => b[1] - a[1])[0]

  return (
    <dl className="activity-snapshot-grid">
      <div><dt>Automatic active time</dt><dd>{formatSeconds(active)}</dd></div>
      <div><dt>Automatic idle time</dt><dd>{formatSeconds(idle)}</dd></div>
      <div><dt>Leading category</dt><dd>{topCategory ? titleCase(topCategory[0]) : 'No category yet'}</dd></div>
    </dl>
  )
}

function renderSourceSummary(source: 'windows' | 'android', events: AutomaticEvent[]) {
  const sourceEvents = events.filter((event) => event.source === source)
  const active = sourceEvents.reduce((total, event) => total + event.active_seconds, 0)
  return (
    <div>
      <strong>{source === 'windows' ? 'Windows' : 'Android'}</strong>
      <span>{sourceEvents.length ? `${formatSeconds(active)} active` : 'Not connected'}</span>
    </div>
  )
}

function titleCase(value: string) {
  return value ? value[0].toUpperCase() + value.slice(1) : value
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
  return 'Digital Activity could not be updated.'
}

async function quitCompanion() {
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    await getCurrentWindow().close()
  } catch {
    window.alert('The desktop companion could not be closed.')
  }
}
