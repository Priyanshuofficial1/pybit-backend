const localApi = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
const configuredApi = new URLSearchParams(window.location.search).get('api')
const BASE = `${(configuredApi || (localApi ? 'http://localhost:4000' : '')).replace(/\/$/, '')}/api/v1`
const TOKEN_KEY = 'pybit_admin_token'
export const getToken = () => sessionStorage.getItem(TOKEN_KEY)
export const setToken = (token: string | null) => token ? sessionStorage.setItem(TOKEN_KEY, token) : sessionStorage.removeItem(TOKEN_KEY)

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken()
  const response = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      ...(options.body !== undefined && options.body !== null ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  if (response.status === 401) {
    setToken(null)
    window.dispatchEvent(new Event('pybit:unauthorized'))
  }
  if (!response.ok) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error || `Request failed (${response.status})`)
  }
  if (response.status === 204) return undefined as T
  return response.json() as Promise<T>
}

export type Enquiry = { id: string; name: string; email: string; company?: string | null; phone?: string | null; budgetRange?: string | null; timeline?: string | null; service: string; message: string; status: string; createdAt: string; updatedAt?: string }
export type Client = { id: string; name: string; email: string; company?: string | null; phone?: string | null; notes?: string | null; createdAt: string; archivedAt?: string | null; _count?: { projects: number } }
export type Project = { id: string; name: string; description?: string | null; status: string; budget?: string | number | null; startDate?: string | null; dueDate?: string | null; clientId: string; client?: { id: string; name: string; email?: string }; cancellationRequests?: { id: string; reason: string; status: string; adminNote?: string | null; createdAt: string }[]; updates?: { id: string; title: string; message: string; createdAt: string }[] }
export type Overview = { stats: { totalEnquiries: number; openEnquiries: number; newEnquiries: number; totalClients: number; totalProjects: number; activeProjects: number }; recentEnquiries: Enquiry[] }
export type Page<T> = { items: T[]; pagination: { page: number; limit: number; total: number; pages: number } }
