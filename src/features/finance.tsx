import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getLocalDateKey } from '../lib/dates'
import { useLocalDateKey } from '../lib/useLocalDateKey'

type Expense = {
  id: string
  amount: number
  currency: string
  category: string
  description: string | null
  spent_at: string
}

type Budget = {
  id: string
  amount: number
  currency: string
  category: string
  period_start: string
  period_end: string
}

export function FinancePage({
  client,
  userId,
}: {
  client: SupabaseClient
  userId: string
}) {
  const today = useLocalDateKey()
  const currentMonth = today.slice(0, 7)
  const [month, setMonth] = useState(currentMonth)
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [budgets, setBudgets] = useState<Budget[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null)
  const monthRange = getMonthRange(month)

  useEffect(() => {
    let active = true

    async function load() {
      try {
        const [expenseResult, budgetResult] = await Promise.all([
          client
            .from('expenses')
            .select('*')
            .eq('user_id', userId)
            .gte('spent_at', monthRange.start)
            .lte('spent_at', monthRange.end)
            .order('spent_at', { ascending: false })
            .order('created_at', { ascending: false }),
          client
            .from('budgets')
            .select('*')
            .eq('user_id', userId)
            .eq('period_start', monthRange.start)
            .eq('period_end', monthRange.end)
            .order('category', { ascending: true }),
        ])
        const queryError = expenseResult.error ?? budgetResult.error
        if (queryError) throw queryError
        if (!active) return
        setExpenses(expenseResult.data ?? [])
        setBudgets(budgetResult.data ?? [])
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
  }, [client, userId, monthRange.start, monthRange.end, refreshKey])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
      setLoading(true)
      setRefreshKey((value) => value + 1)
      return true
    } catch (cause) {
      setError(errorMessage(cause))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function saveExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const amount = Number(formData.get('amount'))
    const category = String(formData.get('category') ?? '').trim()
    const description = String(formData.get('description') ?? '').trim()
    const currency = normalizeCurrency(String(formData.get('currency') ?? ''))
    const spentAt = String(formData.get('spent_at') ?? '')

    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter an amount greater than zero.')
      return
    }
    if (!category || !spentAt) {
      setError('Enter a category and date for this expense.')
      return
    }
    if (spentAt < monthRange.start || spentAt > monthRange.end) {
      setError('Choose a date within the selected month.')
      return
    }
    if (!currency) {
      setError('Enter a valid three-letter currency code, such as USD.')
      return
    }

    const values = {
      amount,
      currency,
      category,
      description: description || null,
      spent_at: spentAt,
      source: 'manual',
    }
    const saved = await run(async () => {
      const result = editingExpense
        ? await client.from('expenses').update(values).eq('id', editingExpense.id).eq('user_id', userId)
        : await client.from('expenses').insert({ ...values, user_id: userId })
      if (result.error) throw result.error
    })
    if (saved) {
      setEditingExpense(null)
      form.reset()
    }
  }

  async function saveBudget(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const amount = Number(formData.get('amount'))
    const category = String(formData.get('category') ?? '').trim()
    const currency = normalizeCurrency(String(formData.get('currency') ?? ''))

    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Enter a budget amount greater than zero.')
      return
    }
    if (!category) {
      setError('Enter a category for this budget.')
      return
    }
    if (!currency) {
      setError('Enter a valid three-letter currency code, such as USD.')
      return
    }

    const existing = budgets.find(
      (budget) =>
        budget.category.trim().toLowerCase() === category.toLowerCase()
        && budget.currency.toUpperCase() === currency,
    )
    const values = {
      amount,
      currency,
      category,
      period_start: monthRange.start,
      period_end: monthRange.end,
    }
    const saved = await run(async () => {
      const result = existing
        ? await client.from('budgets').update(values).eq('id', existing.id).eq('user_id', userId)
        : await client.from('budgets').insert({ ...values, user_id: userId })
      if (result.error) throw result.error
    })
    if (saved) form.reset()
  }

  async function deleteExpense(expense: Expense) {
    if (!window.confirm(`Delete the ${expense.category} expense of ${formatMoney(expense.amount, expense.currency)}?`)) {
      return
    }
    await run(async () => {
      const { error: deleteError } = await client
        .from('expenses')
        .delete()
        .eq('id', expense.id)
        .eq('user_id', userId)
      if (deleteError) throw deleteError
    })
  }

  const totalsByCurrency = expenses.reduce((totals, expense) => {
    const currency = expense.currency.toUpperCase()
    const current = totals.get(currency) ?? { amount: 0, count: 0 }
    totals.set(currency, {
      amount: current.amount + Number(expense.amount),
      count: current.count + 1,
    })
    return totals
  }, new Map<string, { amount: number; count: number }>())

  function spentFor(category: string, currency: string) {
    return expenses
      .filter(
        (expense) =>
          expense.category.trim().toLowerCase() === category.trim().toLowerCase()
          && expense.currency.toUpperCase() === currency.toUpperCase(),
      )
      .reduce((total, expense) => total + Number(expense.amount), 0)
  }

  return (
    <div className="feature-page finance-page">
      <div className="page-heading finance-heading">
        <div>
          <div className="eyebrow">FINANCIAL INTELLIGENCE</div>
          <h1>Know what you record.</h1>
          <p className="page-subtitle">Track expenses and monthly budgets you choose to enter.</p>
        </div>
        <label className="finance-month-field">
          <span>Month</span>
          <input
            type="month"
            value={month}
            max={currentMonth}
            onChange={(event) => {
              const nextMonth = event.currentTarget.value
              if (!/^\d{4}-\d{2}$/.test(nextMonth)) return
              setLoading(true)
              setEditingExpense(null)
              setMonth(nextMonth)
            }}
          />
        </label>
      </div>

      <p className="finance-privacy-note">Manual records only. No bank or financial account is connected.</p>
      {error && <p className="feature-error" role="alert">{error}</p>}

      {loading ? (
        <div className="feature-loading" role="status"><span className="loading-indicator" /><span>Loading your records…</span></div>
      ) : (
        <>
          <section className="finance-summary" aria-label="Monthly spending by currency">
            {totalsByCurrency.size > 0 ? (
              [...totalsByCurrency.entries()].map(([currency, total]) => (
                <article className="analytics-total" key={currency}>
                  <span>{currency} expenses</span>
                  <strong>{formatMoney(total.amount, currency)}</strong>
                  <small>{total.count} saved {total.count === 1 ? 'expense' : 'expenses'}</small>
                </article>
              ))
            ) : (
              <div className="finance-summary-empty">No expenses recorded for {formatMonth(month)}.</div>
            )}
          </section>

          <div className="finance-grid">
            <section className="feature-section">
              <div className="feature-section-heading">
                <div><h2>Expenses</h2><p>Add only transactions you want to track.</p></div>
              </div>
              <form
                key={`${month}-${editingExpense?.id ?? 'new-expense'}`}
                className="finance-form"
                onSubmit={(event) => void saveExpense(event)}
              >
                <label className="feature-field">
                  <span>Amount</span>
                  <input
                    name="amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    defaultValue={editingExpense?.amount ?? ''}
                    required
                  />
                </label>
                <label className="feature-field">
                  <span>Currency</span>
                  <input
                    name="currency"
                    maxLength={3}
                    pattern="[A-Za-z]{3}"
                    defaultValue={editingExpense?.currency ?? 'USD'}
                    required
                  />
                </label>
                <label className="feature-field">
                  <span>Category</span>
                  <input
                    name="category"
                    maxLength={80}
                    defaultValue={editingExpense?.category ?? ''}
                    placeholder="For example, groceries"
                    required
                  />
                </label>
                <label className="feature-field">
                  <span>Date</span>
                  <input
                    name="spent_at"
                    type="date"
                    min={monthRange.start}
                    max={monthRange.end}
                    defaultValue={editingExpense?.spent_at ?? (month === currentMonth ? today : monthRange.start)}
                    required
                  />
                </label>
                <label className="feature-field finance-description-field">
                  <span>Note <span className="optional-label">Optional</span></span>
                  <input
                    name="description"
                    maxLength={240}
                    defaultValue={editingExpense?.description ?? ''}
                    placeholder="Short description"
                  />
                </label>
                <div className="finance-form-actions">
                  <button className="button button-primary" type="submit" disabled={busy}>
                    {editingExpense ? 'Save expense' : 'Add expense'}
                  </button>
                  {editingExpense && (
                    <button className="button button-secondary" type="button" onClick={() => setEditingExpense(null)}>
                      Cancel
                    </button>
                  )}
                </div>
              </form>

              {expenses.length === 0 ? (
                <div className="feature-empty"><span aria-hidden="true">◈</span><h3>No expenses yet</h3><p>Your list stays empty until you add a real expense.</p></div>
              ) : (
                <ul className="finance-expense-list">
                  {expenses.map((expense) => (
                    <li className="finance-expense" key={expense.id}>
                      <div className="finance-expense-main">
                        <strong>{expense.category}</strong>
                        <span>{expense.description || 'Manual entry'} · {formatDate(expense.spent_at)}</span>
                      </div>
                      <strong className="finance-amount">{formatMoney(expense.amount, expense.currency)}</strong>
                      <div className="finance-actions">
                        <button className="finance-action" type="button" onClick={() => setEditingExpense(expense)} disabled={busy}>
                          Edit
                        </button>
                        <button className="finance-action finance-delete" type="button" onClick={() => void deleteExpense(expense)} disabled={busy}>
                          Delete
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="feature-section">
              <div className="feature-section-heading">
                <div><h2>Monthly budgets</h2><p>Set a limit for a category and currency.</p></div>
              </div>
              <form className="finance-form finance-budget-form" onSubmit={(event) => void saveBudget(event)}>
                <label className="feature-field">
                  <span>Amount</span>
                  <input name="amount" type="number" min="0.01" step="0.01" required />
                </label>
                <label className="feature-field">
                  <span>Currency</span>
                  <input name="currency" maxLength={3} pattern="[A-Za-z]{3}" defaultValue="USD" required />
                </label>
                <label className="feature-field">
                  <span>Category</span>
                  <input name="category" maxLength={80} placeholder="For example, groceries" required />
                </label>
                <button className="button button-primary" type="submit" disabled={busy}>Set budget</button>
              </form>

              {budgets.length === 0 ? (
                <div className="feature-empty"><span aria-hidden="true">◈</span><h3>No budgets for this month</h3><p>Add a category budget above to compare it with your saved expenses.</p></div>
              ) : (
                <ul className="finance-budget-list">
                  {budgets.map((budget) => {
                    const spent = spentFor(budget.category, budget.currency)
                    const amount = Number(budget.amount)
                    const progress = amount > 0 ? Math.min((spent / amount) * 100, 100) : 0
                    const isOverBudget = spent > amount
                    return (
                      <li className="finance-budget" key={budget.id}>
                        <div className="finance-budget-heading">
                          <strong>{budget.category}</strong>
                          <span>{formatMoney(spent, budget.currency)} / {formatMoney(amount, budget.currency)}</span>
                        </div>
                        <div
                          className={`finance-budget-meter${isOverBudget ? ' finance-budget-over' : ''}`}
                          role="meter"
                          aria-label={`${budget.category} budget used`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round(progress)}
                        >
                          <span style={{ width: `${progress}%` }} />
                        </div>
                        <small className={isOverBudget ? 'finance-over-budget' : ''}>
                          {isOverBudget
                            ? `${formatMoney(spent - amount, budget.currency)} over budget`
                            : `${formatMoney(amount - spent, budget.currency)} remaining`}
                        </small>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          </div>
          <p className="analytics-source-note">Totals are grouped by currency; no currency conversion is applied. All records are manually entered and saved to your account.</p>
        </>
      )}
    </div>
  )
}

function getMonthRange(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  const start = new Date(year, monthNumber - 1, 1)
  const end = new Date(year, monthNumber, 0)
  return { start: getLocalDateKey(start), end: getLocalDateKey(end) }
}

function formatMonth(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  return new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date(year, monthNumber - 1, 1))
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(`${date}T12:00:00`))
}

function normalizeCurrency(value: string) {
  const currency = value.trim().toUpperCase()
  if (!/^[A-Z]{3}$/.test(currency)) return ''
  try {
    new Intl.NumberFormat(undefined, { style: 'currency', currency })
    return currency
  } catch {
    return ''
  }
}

function formatMoney(amount: number, currency: string) {
  const value = Number(amount)
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency.toUpperCase() }).format(value)
  } catch {
    return `${currency.toUpperCase()} ${value.toFixed(2)}`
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
  return 'Something went wrong. Please try again.'
}
