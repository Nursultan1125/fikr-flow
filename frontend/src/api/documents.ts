import client from './client'
import type { ProjectDocument, PaginatedResponse } from '../types'

export const documentsApi = {
  list: (params?: { project?: string }) =>
    client.get<PaginatedResponse<ProjectDocument>>('/documents/', { params }),

  get: (id: string) => client.get<ProjectDocument>(`/documents/${id}/`),

  upload: (formData: FormData) =>
    client.post<ProjectDocument>('/documents/', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),

  delete: (id: string) => client.delete(`/documents/${id}/`),

  status: (id: string) => client.get(`/documents/${id}/status/`),

  getText: (id: string) => client.get<{ id: string; text: string }>(`/documents/${id}/text/`),

  reprocess: (id: string) => client.post(`/documents/${id}/reprocess/`),
}
