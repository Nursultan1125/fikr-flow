import apiClient from './client'
import type { ProjectAnalysis, PaginatedResponse } from '../types'

export const analysisApi = {
  list: (params?: Record<string, string>) =>
    apiClient.get<PaginatedResponse<ProjectAnalysis>>('/analysis/', { params }),

  get: (id: string) => apiClient.get<ProjectAnalysis>(`/analysis/${id}/`),

  run: (projectId: string) =>
    apiClient.post<ProjectAnalysis>('/analysis/run/', { project_id: projectId }),

  checkStatus: (id: string) => apiClient.get(`/analysis/${id}/status/`),

  generateTz: (projectId: string) =>
    apiClient.post<{ detail: string; content: string }>('/analysis/generate-tz/', { project_id: projectId }),

  costSummary: (projectId: string) =>
    apiClient.get('/analysis/cost-summary/', { params: { project: projectId } }),
}

export const contractsApi = {
  list: (params?: Record<string, string>) => apiClient.get('/contracts/', { params }),
  get: (id: string) => apiClient.get(`/contracts/${id}/`),
  create: (data: Record<string, unknown>) => apiClient.post('/contracts/', data),
  edit: (id: string, content: string) => apiClient.patch(`/contracts/${id}/edit/`, { content }),
  regenerate: (id: string) => apiClient.post(`/contracts/${id}/regenerate/`),
  signClient: (id: string) => apiClient.post(`/contracts/${id}/sign/client/`),
  signDeveloper: (id: string) => apiClient.post(`/contracts/${id}/sign/developer/`),
}

export const audioApi = {
  list: (params?: Record<string, string>) => apiClient.get('/audio/', { params }),
  upload: (formData: FormData) =>
    apiClient.post('/audio/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  checkStatus: (id: string) => apiClient.get(`/audio/${id}/status/`),
  reprocess: (id: string, data?: { engine?: string; auto_create_tasks?: boolean }) =>
    apiClient.post(`/audio/${id}/reprocess/`, data ?? {}),
  createTasks: (id: string, selections: { epic_index: number; task_indices: number[] }[]) =>
    apiClient.post(`/audio/${id}/create-tasks/`, { selections }),
}

export const specDocsApi = {
  list: (params?: Record<string, string>) => apiClient.get('/projects/documents/', { params }),
  upload: (projectId: string, file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    fd.append('project', projectId)
    return apiClient.post('/projects/documents/', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
  },
  delete: (id: string) => apiClient.delete(`/projects/documents/${id}/`),
}

export const authApi = {
  login: (email: string, password: string) =>
    apiClient.post('/auth/token/', { email, password }),
  refresh: (refresh: string) =>
    apiClient.post('/auth/token/refresh/', { refresh }),
  register: (data: { email: string; username: string; password: string; password_confirm: string; first_name: string; last_name: string; role: string }) =>
    apiClient.post('/auth/register/', data),
  me: () => apiClient.get('/auth/users/me/'),
  updateMe: (data: Record<string, unknown>) => apiClient.patch('/auth/users/me/update/', data),
}
