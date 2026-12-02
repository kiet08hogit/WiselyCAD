import { parseDocument } from './document'

export type ProjectSummary = {
  id: string
  name: string
  currentRevision: number
}

const tokenKey = 'minicad-token'
const userKey = 'minicad-user'

let clerkToken: (() => Promise<string | null>) | null = null

export function setClerkTokenReader(reader: (() => Promise<string | null>) | null) {
  clerkToken = reader
}

async function token() {
  if (clerkToken) {
    const value = await clerkToken()
    if (value) return value
  }
  return sessionStorage.getItem(tokenKey)
}

async function api(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  const bearer = await token()
  if (bearer) headers.set('Authorization', `Bearer ${bearer}`)
  const response = await fetch(path, { ...init, headers })
  if (!response.ok) throw new Error(await problem(response))
  return response
}

async function problem(response: Response) {
  const body = (await response.json().catch(() => null)) as { title?: string; detail?: string } | null
  return body?.detail || body?.title || `The API returned ${response.status}.`
}

export async function ensureSession() {
  if (clerkToken) {
    const value = await clerkToken()
    if (!value) throw new Error('Sign in to save this project.')
    return
  }
  if (await token()) return
  let externalId = localStorage.getItem(userKey)
  if (!externalId) {
    externalId = crypto.randomUUID()
    localStorage.setItem(userKey, externalId)
  }
  const response = await api('/api/dev/session', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ externalId }),
  })
  const body = (await response.json()) as { token: string }
  sessionStorage.setItem(tokenKey, body.token)
}

export async function listProjects() {
  const response = await api('/api/projects')
  return (await response.json()) as ProjectSummary[]
}

export async function createProject(name: string) {
  const response = await api('/api/projects', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  return (await response.json()) as ProjectSummary
}

export async function saveDocument(projectId: string, document: string) {
  const response = await api(`/api/projects/${projectId}/save`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: document,
  })
  return (await response.json()) as { id: string; versionNumber: number }
}

export async function renameProject(projectId: string, name: string) {
  const response = await api(`/api/projects/${projectId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
  return (await response.json()) as ProjectSummary
}

export async function deleteProject(projectId: string) {
  await api(`/api/projects/${projectId}`, { method: 'DELETE' })
}

export type ProjectVersion = {
  id: string
  versionNumber: number
  createdAt: string
}

export async function listVersions(projectId: string) {
  const response = await api(`/api/projects/${projectId}/versions`)
  return (await response.json()) as ProjectVersion[]
}

export async function restoreVersion(projectId: string, versionId: string) {
  const response = await api(`/api/projects/${projectId}/versions/${versionId}/restore`, { method: 'POST' })
  return (await response.json()) as ProjectVersion
}

export async function openProject(projectId: string) {
  const response = await api(`/api/projects/${projectId}/download-url`)
  const body = (await response.json()) as { url: string }
  const file = await fetch(body.url)
  if (!file.ok) throw new Error('The saved project file could not be downloaded.')
  const raw = await file.json().catch(() => {
    throw new Error('The saved project is not a document.')
  })
  return parseDocument(raw)
}
