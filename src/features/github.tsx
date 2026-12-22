import { useState, type FormEvent } from 'react'

type GithubProfile = {
  login: string
  name: string | null
  bio: string | null
  html_url: string
  public_repos: number
  followers: number
  following: number
  created_at: string
}

type GithubRepository = {
  id: number
  name: string
  description: string | null
  html_url: string
  language: string | null
  stargazers_count: number
  forks_count: number
  updated_at: string
}

export function GithubPage() {
  const [username, setUsername] = useState('')
  const [profile, setProfile] = useState<GithubProfile | null>(null)
  const [repositories, setRepositories] = useState<GithubRepository[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanUsername = username.trim()
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(cleanUsername) || cleanUsername.includes('--')) {
      setError('Enter a valid public GitHub username.')
      return
    }

    setBusy(true)
    setError('')
    setProfile(null)
    setRepositories([])
    try {
      const encodedUsername = encodeURIComponent(cleanUsername)
      const [profileResponse, repositoriesResponse] = await Promise.all([
        fetch(`https://api.github.com/users/${encodedUsername}`, {
          headers: { Accept: 'application/vnd.github+json' },
        }),
        fetch(`https://api.github.com/users/${encodedUsername}/repos?sort=updated&per_page=8`, {
          headers: { Accept: 'application/vnd.github+json' },
        }),
      ])

      if (profileResponse.status === 404) throw new Error('That public GitHub account was not found.')
      if (profileResponse.status === 403 || repositoriesResponse.status === 403) {
        throw new Error('GitHub’s public API rate limit was reached. Please try again later.')
      }
      if (!profileResponse.ok || !repositoriesResponse.ok) {
        throw new Error(`GitHub could not load public profile data (HTTP ${!profileResponse.ok ? profileResponse.status : repositoriesResponse.status}).`)
      }

      const profileBody: unknown = await profileResponse.json()
      const repositoriesBody: unknown = await repositoriesResponse.json()
      if (!isGithubProfile(profileBody) || !Array.isArray(repositoriesBody) || !repositoriesBody.every(isGithubRepository)) {
        throw new Error('GitHub returned data in an unexpected format. Please try again later.')
      }
      const nextProfile = profileBody
      const nextRepositories = repositoriesBody
      setProfile(nextProfile)
      setRepositories(nextRepositories)
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="feature-page github-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow">PUBLIC GITHUB DATA</div>
          <h1>Explore your public work.</h1>
          <p className="page-subtitle">Look up public profile and repository details by username.</p>
        </div>
        <div className="today-pill"><span className="today-pulse" />Public data only</div>
      </div>

      <p className="github-privacy-note">
        This feature reads GitHub’s public API without OAuth. It cannot access private repositories and does not save
        GitHub data to your RESTART AI account.
      </p>

      <section className="feature-section">
        <div className="feature-section-heading">
          <div><h2>Public profile lookup</h2><p>GitHub’s unauthenticated API rate limits may apply.</p></div>
        </div>
        <form className="github-form" onSubmit={(event) => void submit(event)}>
          <label className="feature-field">
            <span>GitHub username</span>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="off"
              maxLength={39}
              placeholder="octocat"
              required
            />
          </label>
          <button className="button button-primary" type="submit" disabled={busy}>
            {busy ? 'Loading public data…' : 'Look up profile'}
          </button>
        </form>
        {error && <p className="feature-error" role="alert">{error}</p>}
      </section>

      {profile && (
        <section className="feature-section github-profile">
          <div className="github-profile-heading">
            <div className="github-avatar" aria-hidden="true">{initials(profile.name || profile.login)}</div>
            <div>
              <h2>{profile.name || profile.login}</h2>
              <a href={profile.html_url} target="_blank" rel="noreferrer">@{profile.login} on GitHub ↗</a>
              {profile.bio && <p>{profile.bio}</p>}
            </div>
          </div>
          <div className="github-stats">
            <span><strong>{profile.public_repos}</strong> public repos</span>
            <span><strong>{profile.followers}</strong> followers</span>
            <span><strong>{profile.following}</strong> following</span>
          </div>
          <div className="feature-section-heading github-repo-heading">
            <div><h2>Recently updated public repositories</h2><p>Showing up to eight repositories.</p></div>
          </div>
          {repositories.length === 0 ? (
            <p className="mentor-context-empty">No public repositories were returned for this profile.</p>
          ) : (
            <ul className="github-repo-list">
              {repositories.map((repository) => (
                <li key={repository.id}>
                  <div>
                    <a href={repository.html_url} target="_blank" rel="noreferrer">{repository.name} ↗</a>
                    <p>{repository.description || 'No description provided.'}</p>
                    <span>{repository.language || 'Language not specified'} · Updated {formatDate(repository.updated_at)}</span>
                  </div>
                  <strong>★ {repository.stargazers_count}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}

function formatDate(value: string) {
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? 'date unavailable'
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date)
}

function errorMessage(cause: unknown) {
  if (cause instanceof Error) return cause.message
  return 'Public GitHub data could not be loaded. Please try again.'
}

function initials(name: string) {
  return name
    .split(/[\s-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('')
}

function isGithubProfile(value: unknown): value is GithubProfile {
  return (
    typeof value === 'object'
    && value !== null
    && 'login' in value
    && typeof value.login === 'string'
    && 'name' in value
    && (typeof value.name === 'string' || value.name === null)
    && 'bio' in value
    && (typeof value.bio === 'string' || value.bio === null)
    && 'public_repos' in value
    && typeof value.public_repos === 'number'
    && 'followers' in value
    && typeof value.followers === 'number'
    && 'following' in value
    && typeof value.following === 'number'
    && 'created_at' in value
    && typeof value.created_at === 'string'
    && 'html_url' in value
    && typeof value.html_url === 'string'
  )
}

function isGithubRepository(value: unknown): value is GithubRepository {
  return (
    typeof value === 'object'
    && value !== null
    && 'id' in value
    && typeof value.id === 'number'
    && 'name' in value
    && typeof value.name === 'string'
    && 'html_url' in value
    && typeof value.html_url === 'string'
    && 'stargazers_count' in value
    && typeof value.stargazers_count === 'number'
    && 'forks_count' in value
    && typeof value.forks_count === 'number'
    && 'updated_at' in value
    && typeof value.updated_at === 'string'
  )
}
