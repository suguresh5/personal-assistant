import { lazy, Suspense, useEffect, useState, type FormEvent } from 'react'
import {
  BrowserRouter,
  Navigate,
  NavLink,
  Route,
  Routes,
} from 'react-router-dom'
import type { Session, SupabaseClient } from '@supabase/supabase-js'
import { DailyOverview } from './features/daily-overview'
import {
  supabase,
  supabaseConfigError,
  supabaseProjectUrl,
  supabasePublishableKey,
} from './lib/supabase'
import { useLocalDateKey } from './lib/useLocalDateKey'
import './App.css'

const AnalyticsPage = lazy(() => import('./features/analytics').then((module) => ({ default: module.AnalyticsPage })))
const ActivityPage = lazy(() => import('./features/activity').then((module) => ({ default: module.ActivityPage })))
const ActivityCollector = lazy(() => import('./features/activity').then((module) => ({ default: module.ActivityCollector })))
const GithubPage = lazy(() => import('./features/github').then((module) => ({ default: module.GithubPage })))
const FinancePage = lazy(() => import('./features/finance').then((module) => ({ default: module.FinancePage })))
const HealthPage = lazy(() => import('./features/health').then((module) => ({ default: module.HealthPage })))
const MentorPage = lazy(() => import('./features/mentor').then((module) => ({ default: module.MentorPage })))
const LearningPage = lazy(() => import('./features/learning').then((module) => ({ default: module.LearningPage })))
const PrivacyPage = lazy(() => import('./features/privacy').then((module) => ({ default: module.PrivacyPage })))
const ProductivityPage = lazy(() => import('./features/productivity').then((module) => ({ default: module.ProductivityPage })))
const ProjectsPage = lazy(() => import('./features/projects').then((module) => ({ default: module.ProjectsPage })))

type Profile = {
  id: string
  display_name: string
  primary_focus: string | null
  timezone: string
}

type NavItem = {
  label: string
  icon: string
}

const availableNavigation: (NavItem & { path: string })[] = [
  { label: 'Command Center', path: '/', icon: '⌂' },
  { label: 'Productivity', path: '/productivity', icon: '▦' },
  { label: 'Projects', path: '/projects', icon: '◫' },
  { label: 'Career Intelligence', path: '/career', icon: '↗' },
  { label: 'Public GitHub', path: '/github', icon: '⌘' },
  { label: 'AI Mentor', path: '/mentor', icon: '✳' },
  { label: 'Digital Activity', path: '/activity', icon: '◷' },
  { label: 'Analytics & Reports', path: '/analytics', icon: '⌁' },
  { label: 'Financial Intelligence', path: '/finance', icon: '◈' },
  { label: 'Health & Fitness', path: '/health', icon: '♡' },
  { label: 'Privacy Center', path: '/privacy', icon: '◉' },
  { label: 'Settings', path: '/settings', icon: '⚙' },
]

function App() {
  if (!supabase) {
    return <SetupRequired message={supabaseConfigError} />
  }

  return <SupabaseConnectionGate client={supabase} />
}

function SupabaseConnectionGate({ client }: { client: SupabaseClient }) {
  const [connectionState, setConnectionState] = useState<'checking' | 'ready' | 'unreachable'>('checking')

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 10_000)

    void (async () => {
      try {
        if (!supabaseProjectUrl) throw new Error('Supabase URL is not configured.')
        const response = await fetch(`${supabaseProjectUrl}/auth/v1/settings`, {
          headers: supabasePublishableKey ? { apikey: supabasePublishableKey } : undefined,
          signal: controller.signal,
        })
        if (!response.ok) throw new Error(`Supabase returned HTTP ${response.status}.`)
        if (active) setConnectionState('ready')
      } catch {
        if (active) setConnectionState('unreachable')
      } finally {
        window.clearTimeout(timeout)
      }
    })()

    return () => {
      active = false
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [client])

  if (connectionState === 'checking') {
    return <LoadingScreen label="Checking your Supabase connection" />
  }
  if (connectionState === 'unreachable') {
    return (
      <SetupRequired
        message="Your configured Supabase project could not be reached. It may be deleted, paused, or use an incorrect project URL. Update VITE_SUPABASE_URL and restart the app."
      />
    )
  }

  return (
    <BrowserRouter>
      <AuthenticatedApp client={client} />
    </BrowserRouter>
  )
}

function AuthenticatedApp({ client }: { client: SupabaseClient }) {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [loadedProfile, setLoadedProfile] = useState<{ userId: string; profile: Profile | null } | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (active) {
        setSession(nextSession)
        setLoadedProfile((current) =>
          current?.userId === nextSession?.user.id ? current : null,
        )
        setAuthLoading(false)
        setError('')
      }
    })

    void client.auth
      .getSession()
      .then(({ data, error: sessionError }) => {
        if (!active) return
        if (sessionError) setError(sessionError.message)
        setSession(data.session)
        setAuthLoading(false)
      })
      .catch((cause: unknown) => {
        if (!active) return
        setError(errorMessage(cause))
        setAuthLoading(false)
      })

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [client])

  useEffect(() => {
    if (!session) {
      return
    }

    let active = true
    void (async () => {
      try {
        const { data, error: profileError } = await client
          .from('profiles')
          .select('id, display_name, primary_focus, timezone')
          .eq('id', session.user.id)
          .maybeSingle()
        if (!active) return
        if (profileError) {
          setError(profileError.message)
        } else {
          setLoadedProfile({ userId: session.user.id, profile: data })
          setError('')
        }
      } catch (cause) {
        if (!active) return
        setError(errorMessage(cause))
      }
    })()

    return () => {
      active = false
    }
  }, [client, session])

  async function signOut() {
    const { error: signOutError } = await client.auth.signOut()
    if (signOutError) setError(signOutError.message)
  }

  async function saveProfile(values: Pick<Profile, 'display_name' | 'primary_focus'>) {
    if (!session) throw new Error('You must be signed in to save your profile.')

    const nextProfile = {
      id: session.user.id,
      ...values,
      timezone:
        loadedProfile?.profile?.timezone ??
        Intl.DateTimeFormat().resolvedOptions().timeZone,
      updated_at: new Date().toISOString(),
    }
    const { data, error: saveError } = await client
      .from('profiles')
      .upsert(nextProfile)
      .select('id, display_name, primary_focus, timezone')
      .single()

    if (saveError) throw saveError
    setLoadedProfile({ userId: session.user.id, profile: data })
  }

  if (authLoading) return <LoadingScreen label="Connecting securely" />
  if (error && !session) {
    return (
      <AuthScreen
        client={client}
        error={error}
        onError={setError}
      />
    )
  }
  if (!session) {
    return <AuthScreen client={client} error={error} onError={setError} />
  }
  if (error) {
    return (
      <ErrorScreen
        message={error}
        onRetry={() => window.location.reload()}
        onSignOut={() => void signOut()}
      />
    )
  }
  if (loadedProfile?.userId !== session.user.id) {
    return <LoadingScreen label="Loading your workspace" />
  }
  const profile = loadedProfile.profile
  if (!profile?.display_name.trim()) {
    return (
      <Onboarding
        onSave={async (values) => {
          try {
            await saveProfile(values)
          } catch (cause) {
            setError(errorMessage(cause))
          }
        }}
      />
    )
  }

  return (
    <ApplicationShell
      client={client}
      userId={session.user.id}
      profile={profile}
      email={session.user.email ?? ''}
      onSaveProfile={saveProfile}
      onSignOut={signOut}
    />
  )
}

function ApplicationShell({
  client,
  userId,
  profile,
  email,
  onSaveProfile,
  onSignOut,
}: {
  client: SupabaseClient
  userId: string
  profile: Profile
  email: string
  onSaveProfile: (values: Pick<Profile, 'display_name' | 'primary_focus'>) => Promise<void>
  onSignOut: () => Promise<void>
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  return (
    <div className="app-shell">
      <Suspense fallback={null}>
        <ActivityCollector client={client} userId={userId} />
      </Suspense>
      <aside className={`sidebar${mobileMenuOpen ? ' sidebar-open' : ''}`}>
        <a className="brand" href="/" aria-label="RESTART home">
          <span className="brand-mark">R</span>
          <span>RESTART<span className="brand-ai">AI</span></span>
        </a>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Main navigation">
          {availableNavigation.map((item) => (
            <NavLink
              key={item.label}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) => `nav-link${isActive ? ' nav-link-active' : ''}`}
              onClick={() => setMobileMenuOpen(false)}
            >
              <span className="nav-icon" aria-hidden="true">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="privacy-dot" aria-hidden="true" />
          <span>Private by design</span>
        </div>
      </aside>

      {mobileMenuOpen && (
        <button
          className="mobile-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <main className="main-panel">
        <header className="topbar">
          <button
            className="mobile-menu-button"
            aria-label="Open navigation"
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          >
            <span />
            <span />
          </button>
          <div className="breadcrumb"><span>Workspace</span><span className="breadcrumb-slash">/</span><strong>Personal</strong></div>
          <div className="topbar-account">
            <span className="status-indicator" />
            <span className="topbar-account-label">Account connected</span>
            <div className="avatar">{initials(profile.display_name)}</div>
          </div>
        </header>

        <div className="page-content">
          <Suspense fallback={<LoadingScreen label="Loading your workspace" />}>
            <Routes>
              <Route
                path="/"
                element={<CommandCenter profile={profile} client={client} userId={userId} />}
              />
              <Route
                path="/productivity"
                element={<ProductivityPage client={client} userId={userId} />}
              />
              <Route
                path="/projects"
                element={<ProjectsPage client={client} userId={userId} />}
              />
              <Route
                path="/career"
                element={<LearningPage client={client} userId={userId} />}
              />
              <Route
                path="/github"
                element={<GithubPage />}
              />
              <Route
                path="/mentor"
                element={<MentorPage client={client} userId={userId} />}
              />
              <Route
                path="/activity"
                element={<ActivityPage client={client} userId={userId} />}
              />
              <Route
                path="/analytics"
                element={<AnalyticsPage client={client} userId={userId} />}
              />
              <Route
                path="/finance"
                element={<FinancePage client={client} userId={userId} />}
              />
              <Route
                path="/health"
                element={<HealthPage client={client} userId={userId} />}
              />
              <Route
                path="/privacy"
                element={<PrivacyPage client={client} userId={userId} email={email} />}
              />
              <Route
                path="/settings"
                element={
                  <SettingsPage
                    profile={profile}
                    email={email}
                    onSaveProfile={onSaveProfile}
                    onSignOut={onSignOut}
                  />
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </div>
      </main>
    </div>
  )
}

function CommandCenter({
  profile,
  client,
  userId,
}: {
  profile: Profile
  client: SupabaseClient
  userId: string
}) {
  const dateKey = useLocalDateKey()
  const date = new Intl.DateTimeFormat(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date(`${dateKey}T12:00:00`))

  return (
    <div className="dashboard-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">{date}</div>
          <h1>Good to see you, {profile.display_name.split(' ')[0]}.</h1>
          <p className="page-subtitle">A clear view of where you are, and what comes next.</p>
        </div>
        <div className="today-pill"><span className="today-pulse" />Profile set up</div>
      </div>

      <section className="welcome-panel">
        <div className="welcome-content">
          <span className="welcome-kicker">YOUR NEXT CHAPTER</span>
          <h2>Small steps.<br />Meaningful change.</h2>
          <p>
            {profile.primary_focus
              ? `You chose ${profile.primary_focus} as your starting focus. Your progress will appear here as you record it.`
              : 'Your personal workspace is set up. Start by choosing one area you would like to focus on.'}
          </p>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="orbit orbit-outer" />
          <div className="orbit orbit-inner" />
          <div className="orbit-core"><span>R</span></div>
          <span className="orbit-star star-one">✳</span>
          <span className="orbit-star star-two">·</span>
        </div>
        <div className="welcome-bottom"><span>Built around your choices</span><span>PRIVATE BY DESIGN</span></div>
      </section>

      <div className="section-heading">
        <div>
          <h2>Your day</h2>
          <p>Only information you have added will appear here.</p>
        </div>
        <span className="section-date">{date}</span>
      </div>

      <DailyOverview client={client} userId={userId} />

      <section className="empty-day">
        <div className="empty-day-icon" aria-hidden="true">⌁</div>
        <div>
          <h3>Progress comes from the work you record</h3>
          <p>Use Productivity to manage tasks, habits, and routines, or Career Intelligence to track learning. This overview updates from those saved records.</p>
        </div>
        <NavLink className="dashboard-cta" to="/productivity">Open productivity <span aria-hidden="true">→</span></NavLink>
      </section>

      <footer className="dashboard-footer">
        <span><span className="footer-shield">◈</span> Your data is private to your account.</span>
        <span>Progress shown from saved records only.</span>
      </footer>
    </div>
  )
}

function SettingsPage({
  profile,
  email,
  onSaveProfile,
  onSignOut,
}: {
  profile: Profile
  email: string
  onSaveProfile: (values: Pick<Profile, 'display_name' | 'primary_focus'>) => Promise<void>
  onSignOut: () => Promise<void>
}) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function signOut() {
    setError('')
    try {
      await onSignOut()
    } catch (cause) {
      setError(errorMessage(cause))
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    const displayName = String(formData.get('display_name') ?? '').trim()
    const primaryFocus = String(formData.get('primary_focus') ?? '').trim()
    if (!displayName) {
      setError('Please enter your name.')
      return
    }

    setSaving(true)
    setError('')
    setMessage('')
    try {
      await onSaveProfile({
        display_name: displayName,
        primary_focus: primaryFocus || null,
      })
      setMessage('Your profile has been saved.')
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="settings-page">
      <div className="page-heading settings-heading">
        <div>
          <div className="eyebrow">YOUR ACCOUNT</div>
          <h1>Settings</h1>
          <p className="page-subtitle">Manage the details that shape your workspace.</p>
        </div>
      </div>

      <div className="settings-layout">
        <section className="settings-card">
          <div className="settings-card-heading">
            <div className="settings-card-icon">◉</div>
            <div><h2>Personal profile</h2><p>Your information is private to your account.</p></div>
          </div>
          <form className="settings-form" onSubmit={(event) => void submit(event)}>
            <label>
              Display name
              <input name="display_name" defaultValue={profile.display_name} maxLength={100} required />
            </label>
            <label>
              Starting focus <span className="optional-label">Optional</span>
              <input name="primary_focus" defaultValue={profile.primary_focus ?? ''} maxLength={120} placeholder="For example, build a learning routine" />
            </label>
            <div className="settings-account-row">
              <span>Signed in as</span>
              <strong>{email}</strong>
            </div>
            {error && <p className="form-message form-error" role="alert">{error}</p>}
            {message && <p className="form-message form-success" role="status">{message}</p>}
            <button className="button button-primary settings-save" type="submit" disabled={saving}>
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </form>
        </section>

        <section className="settings-card account-card">
          <div className="settings-card-heading">
            <div className="settings-card-icon account-icon">↗</div>
            <div><h2>Account access</h2><p>Manage your current session.</p></div>
          </div>
          <p className="account-description">You are signed in with your RESTART AI account. Sign out to end this session on this device.</p>
          <button className="button button-secondary" onClick={() => void signOut()}>
            Sign out
          </button>
        </section>
      </div>
    </div>
  )
}

function AuthScreen({
  client,
  error,
  onError,
}: {
  client: SupabaseClient
  error: string
  onError: (message: string) => void
}) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const email = String(formData.get('email') ?? '').trim()
    const password = String(formData.get('password') ?? '')
    setBusy(true)
    setMessage('')
    onError('')

    try {
      if (mode === 'signup') {
        const { data, error: signUpError } = await client.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        })
        if (signUpError) throw signUpError
        if (!data.session) {
          setMessage('Check your email for a confirmation link, then return here to sign in.')
        }
      } else {
        const { error: signInError } = await client.auth.signInWithPassword({ email, password })
        if (signInError) throw signInError
      }
    } catch (cause) {
      onError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-brand"><span className="brand-mark">R</span><span>RESTART<span className="brand-ai">AI</span></span></div>
      <div className="auth-layout">
        <section className="auth-story">
          <div className="auth-story-orbit" aria-hidden="true"><span>R</span><i>✳</i></div>
          <div className="eyebrow">A PERSONAL INTELLIGENCE PLATFORM</div>
          <h1>Make room<br />for your next.</h1>
          <p>A private space to build momentum across the things that matter to you.</p>
          <div className="auth-promise"><span className="privacy-dot" />Your data stays yours.</div>
        </section>
        <section className="auth-card">
          <div className="eyebrow">{mode === 'signin' ? 'WELCOME BACK' : 'GET STARTED'}</div>
          <h2>{mode === 'signin' ? 'Sign in to your space' : 'Create your account'}</h2>
          <p className="auth-card-subtitle">{mode === 'signin' ? 'Pick up where you left off.' : 'Your personal workspace starts here.'}</p>
          <form className="auth-form" onSubmit={(event) => void submit(event)}>
            <label>
              Email address
              <input type="email" name="email" autoComplete="email" placeholder="you@example.com" required />
            </label>
            <label>
              Password
              <input
                type="password"
                name="password"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                minLength={8}
                placeholder="At least 8 characters"
                required
              />
            </label>
            {error && <p className="form-message form-error" role="alert">{error}</p>}
            {message && <p className="form-message form-success" role="status">{message}</p>}
            <button className="button button-primary auth-submit" type="submit" disabled={busy}>
              {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
              <span aria-hidden="true">→</span>
            </button>
          </form>
          <div className="auth-switch">
            {mode === 'signin' ? 'New to RESTART AI?' : 'Already have an account?'}
            <button
              type="button"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin')
                setMessage('')
                onError('')
              }}
            >
              {mode === 'signin' ? 'Create account' : 'Sign in'}
            </button>
          </div>
          <div className="auth-card-foot"><span className="footer-shield">◈</span> Secure sign-in powered by Supabase Auth</div>
        </section>
      </div>
      <footer className="auth-footer">RESTART AI <span>·</span> Progress, on your terms.</footer>
    </div>
  )
}

function Onboarding({ onSave }: {
  onSave: (values: Pick<Profile, 'display_name' | 'primary_focus'>) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await onSave({
        display_name: String(formData.get('display_name') ?? '').trim(),
        primary_focus: String(formData.get('primary_focus') ?? '').trim() || null,
      })
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="onboarding-page">
      <div className="auth-brand"><span className="brand-mark">R</span><span>RESTART<span className="brand-ai">AI</span></span></div>
      <div className="onboarding-card">
        <div className="onboarding-step">YOUR WORKSPACE <span>01 / 01</span></div>
        <div className="onboarding-mark">✳</div>
        <div className="eyebrow">A FRESH START</div>
        <h1>Let's make it yours.</h1>
        <p className="onboarding-intro">A little context helps us set up your personal workspace. You can change this anytime.</p>
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          <label>
            What should we call you?
            <input name="display_name" autoComplete="name" maxLength={100} placeholder="Your name" required />
          </label>
          <label>
            What would you like to focus on first? <span className="optional-label">Optional</span>
            <input name="primary_focus" maxLength={120} placeholder="e.g. Build a consistent learning habit" />
          </label>
          {error && <p className="form-message form-error" role="alert">{error}</p>}
          <button className="button button-primary auth-submit" type="submit" disabled={busy}>
            {busy ? 'Setting up…' : 'Enter your workspace'} <span aria-hidden="true">→</span>
          </button>
        </form>
        <p className="onboarding-note"><span className="footer-shield">◈</span> Your profile is stored securely in your private account.</p>
      </div>
    </div>
  )
}

function SetupRequired({ message }: { message: string | null }) {
  return (
    <div className="setup-page">
      <div className="auth-brand"><span className="brand-mark">R</span><span>RESTART<span className="brand-ai">AI</span></span></div>
      <div className="setup-card">
        <div className="setup-symbol">⌘</div>
        <div className="eyebrow">ONE-TIME SETUP</div>
        <h1>Connect your private workspace.</h1>
        <p>RESTART AI uses Supabase for secure authentication and your personal data. Add your project URL and publishable key to a local environment file to continue.</p>
        <div className="setup-instructions">
          <strong>In the project root</strong>
          <code>Copy .env.example to .env.local</code>
          <span>Then set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> using the values from your Supabase project.</span>
        </div>
        {message && <p className="form-message form-error" role="alert">{message}</p>}
        <p className="setup-foot">Your key stays in your local environment and is never written into application source code.</p>
      </div>
    </div>
  )
}

function ErrorScreen({ message, onRetry, onSignOut }: { message: string; onRetry: () => void; onSignOut: () => void }) {
  return (
    <div className="error-page">
      <div className="auth-brand"><span className="brand-mark">R</span><span>RESTART<span className="brand-ai">AI</span></span></div>
      <div className="error-card">
        <div className="error-symbol">!</div>
        <div className="eyebrow">COULD NOT LOAD YOUR WORKSPACE</div>
        <h1>Your data could not be loaded.</h1>
        <p>{message}</p>
        <div className="error-actions">
          <button className="button button-primary" onClick={onRetry}>Try again</button>
          <button className="button button-secondary" onClick={onSignOut}>Sign out</button>
        </div>
      </div>
    </div>
  )
}

function LoadingScreen({ label }: { label: string }) {
  return (
    <div className="loading-screen" role="status">
      <div className="brand-mark">R</div>
      <span className="loading-indicator" />
      <p>{label}</p>
    </div>
  )
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

function errorMessage(cause: unknown) {
  if (cause instanceof TypeError) {
    return 'Cannot reach the configured Supabase project. Check its project status and VITE_SUPABASE_URL, then try again.'
  }
  if (cause instanceof Error) {
    if (/failed to fetch|networkerror|load failed/i.test(cause.message)) {
      return 'Cannot reach the configured Supabase project. Check its project status and VITE_SUPABASE_URL, then try again.'
    }
    return cause.message
  }
  return 'Something went wrong. Please try again.'
}

export default App
