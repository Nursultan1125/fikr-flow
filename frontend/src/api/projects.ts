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

  parseDocument: (file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    return apiClient.post<{ text: string; filename: string }>('/projects/parse-document/', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
  },

  uploadSpec: (id: string, file: File, save = false) => {
    const fd = new FormData()
    fd.append('file', file)
    return apiClient.post<{ text: string; filename: string; saved: boolean }>(
      `/projects/${id}/upload-spec/?save=${save}`,
      fd,
      { headers: { 'Content-Type': 'multipart/form-data' } },
    )
  },

  applyTranscript: (id: string, audioFileId: string) =>
    apiClient.post<Project>(`/projects/${id}/apply-transcript/`, { audio_file_id: audioFileId }),

  generateSpec: (id: string, params: { files: File[]; audioIds: string[]; extraText?: string }) => {
    const fd = new FormData()
    params.files.forEach((f) => fd.append('files', f))
    fd.append('audio_ids', JSON.stringify(params.audioIds))
    if (params.extraText?.trim()) fd.append('extra_text', params.extraText)
    return apiClient.post<{ spec: string }>(`/projects/${id}/generate-spec/`, fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
  },
}
