import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { useLocalDateKey } from '../lib/useLocalDateKey'

type HealthRecord = {
  id: string
  record_type: string
  value: number
  unit: string
  recorded_at: string
  source: string
}

export function HealthPage({
  client,
  userId,
}: {
  client: SupabaseClient
  userId: string
}) {
  const [records, setRecords] = useState<HealthRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [editingRecord, setEditingRecord] = useState<HealthRecord | null>(null)
  const [newEntryDateTime] = useState(() => toLocalInputValue(new Date().toISOString()))
  const today = useLocalDateKey()

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const { data, error: queryError } = await client
          .from('health_records')
          .select('*')
          .eq('user_id', userId)
          .order('recorded_at', { ascending: false })
        if (queryError) throw queryError
        if (!active) return
        setRecords(data ?? [])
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

  async function saveRecord(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const recordType = String(formData.get('record_type') ?? '').trim()
    const value = Number(formData.get('value'))
    const unit = String(formData.get('unit') ?? '').trim()
    const recordedAt = String(formData.get('recorded_at') ?? '')
    const timestamp = new Date(recordedAt)

    if (!recordType || !unit || !recordedAt || Number.isNaN(timestamp.getTime())) {
      setError('Enter a metric, value, unit, and valid date and time.')
      return
    }
    if (!Number.isFinite(value) || value < 0) {
      setError('Enter a valid value of zero or more.')
      return
    }

    const values = {
      record_type: recordType,
      value,
      unit,
      recorded_at: timestamp.toISOString(),
      source: 'manual',
    }
    const saved = await run(async () => {
      const result = editingRecord
        ? await client.from('health_records').update(values).eq('id', editingRecord.id).eq('user_id', userId)
        : await client.from('health_records').insert({ ...values, user_id: userId })
      if (result.error) throw result.error
    })
    if (saved) {
      setEditingRecord(null)
      form.reset()
    }
  }

  async function deleteRecord(record: HealthRecord) {
    if (!window.confirm(`Delete the ${record.record_type} record from ${formatDateTime(record.recorded_at)}?`)) {
      return
    }
    await run(async () => {
      const { error: deleteError } = await client
        .from('health_records')
        .delete()
        .eq('id', record.id)
        .eq('user_id', userId)
      if (deleteError) throw deleteError
    })
  }

  return (
    <div className="feature-page health-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">HEALTH & FITNESS</div>
          <h1>Record what matters to you.</h1>
          <p className="page-subtitle">A private log for measurements and activity you choose to enter.</p>
        </div>
        <div className="today-pill"><span className="today-pulse" />Manual entries only</div>
      </div>

      <p className="health-privacy-note">No device tracking or health-service connections. This log is for personal tracking, not medical advice.</p>

      <section className="feature-section health-source-status">
        <div className="feature-section-heading">
          <div>
            <h2>Google Health / Fitbit / Pixel connection</h2>
            <p>External health synchronization is not active on this build.</p>
          </div>
          <span className="today-pill"><span className="today-pulse" />Setup required</span>
        </div>
        <p className="health-privacy-note">
          Connection requires Google OAuth, approved Google Health API access and scopes, and a reviewed public
          integration. Existing Fitbit OAuth tokens cannot be transferred. This page remains manual-only until setup
          is completed and the user re-consents.
        </p>
      </section>

      <section className="feature-section">
        <div className="feature-section-heading">
          <div><h2>{editingRecord ? 'Edit entry' : 'Add an entry'}</h2><p>Choose your own metric and unit; nothing is recorded until you save it.</p></div>
        </div>
        <form
          key={`${today}-${editingRecord?.id ?? 'new-entry'}`}
          className="feature-create-form health-create-form"
          onSubmit={(event) => void saveRecord(event)}
        >
          <label className="feature-field">
            <span>Metric</span>
            <input name="record_type" maxLength={80} defaultValue={editingRecord?.record_type ?? ''} placeholder="For example, movement minutes" required />
          </label>
          <label className="feature-field">
            <span>Value</span>
            <input name="value" type="number" min="0" step="any" defaultValue={editingRecord?.value ?? ''} required />
          </label>
          <label className="feature-field">
            <span>Unit</span>
            <input name="unit" maxLength={40} defaultValue={editingRecord?.unit ?? ''} placeholder="For example, minutes" required />
          </label>
          <label className="feature-field">
            <span>Date and time</span>
            <input
              name="recorded_at"
              type="datetime-local"
              defaultValue={editingRecord ? toLocalInputValue(editingRecord.recorded_at) : newEntryDateTime}
              required
            />
          </label>
          <div className="health-form-actions">
            <button className="button button-primary" type="submit" disabled={busy}>
              {editingRecord ? 'Save entry' : 'Add entry'}
            </button>
            {editingRecord && (
              <button className="button button-secondary" type="button" onClick={() => setEditingRecord(null)}>
                Cancel
              </button>
            )}
          </div>
        </form>
      </section>

      {error && <p className="feature-error" role="alert">{error}</p>}
      {loading ? (
        <div className="feature-loading" role="status"><span className="loading-indicator" /><span>Loading your records…</span></div>
      ) : records.length === 0 ? (
        <div className="feature-empty"><span aria-hidden="true">♡</span><h3>No health entries yet</h3><p>Your log stays empty until you choose to add a manual entry.</p></div>
      ) : (
        <section className="feature-section health-record-section">
          <div className="feature-section-heading">
            <div><h2>Your entries</h2><p>{records.length} saved {records.length === 1 ? 'entry' : 'entries'} · newest first</p></div>
          </div>
          <ul className="health-record-list">
            {records.map((record) => (
              <li className="health-record" key={record.id}>
                <div className="health-record-main">
                  <strong>{record.record_type}</strong>
                  <span>{formatDateTime(record.recorded_at)} · {record.source === 'manual' ? 'Manual' : 'Imported'}</span>
                </div>
                <strong className="health-record-value">{formatValue(record.value)} <span>{record.unit}</span></strong>
                <div className="health-record-actions">
                  <button className="finance-action" type="button" onClick={() => setEditingRecord(record)} disabled={busy}>Edit</button>
                  <button className="finance-action finance-delete" type="button" onClick={() => void deleteRecord(record)} disabled={busy}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function toLocalInputValue(isoDate: string) {
  const date = new Date(isoDate)
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 16)
}

function formatDateTime(isoDate: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(isoDate))
}

function formatValue(value: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(Number(value))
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
