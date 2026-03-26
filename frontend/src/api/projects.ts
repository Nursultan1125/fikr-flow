import apiClient from './client'
import type { Project, ProjectMember, PaginatedResponse } from '../types'

export const projectsApi = {
  list: (params?: Record<string, string>) =>
    apiClient.get<PaginatedResponse<Project>>('/projects/', { params }),

  get: (id: string) => apiClient.get<Project>(`/projects/${id}/`),

  create: (data: Partial<Project>) => apiClient.post<Project>('/projects/', data),

  update: (id: string, data: Partial<Project>) => apiClient.patch<Project>(`/projects/${id}/`, data),

  delete: (id: string) => apiClient.delete(`/projects/${id}/`),

  stats: (id: string) => apiClient.get(`/projects/${id}/stats/`),

  members: (id: string) => apiClient.get<ProjectMember[]>(`/projects/${id}/members/`),

  addMember: (id: string, data: { user_id: number; role: string }) =>
    apiClient.post(`/projects/${id}/members/add/`, data),

  removeMember: (id: string, userId: number) =>
    apiClient.delete(`/projects/${id}/members/${userId}/remove/`),

  invite: (id: string, data: { email: string; role: string }) =>
    apiClient.post(`/projects/${id}/invite/`, data),

  shareLink: (id: string) => apiClient.get(`/projects/${id}/share/`),

  getShared: (token: string) => apiClient.get<Project>(`/projects/shared/${token}/`),
}
