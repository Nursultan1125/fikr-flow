import apiClient from './client'
import type { Epic, Task, SubTask, PaginatedResponse } from '../types'

export const tasksApi = {
  // Epics
  listEpics: (params?: Record<string, string>) =>
    apiClient.get<PaginatedResponse<Epic>>('/tasks/epics/', { params }),

  createEpic: (data: Partial<Epic>) => apiClient.post<Epic>('/tasks/epics/', data),

  updateEpic: (id: string, data: Partial<Epic>) => apiClient.patch<Epic>(`/tasks/epics/${id}/`, data),

  deleteEpic: (id: string) => apiClient.delete(`/tasks/epics/${id}/`),

  // Tasks
  list: (params?: Record<string, string>) =>
    apiClient.get<PaginatedResponse<Task>>('/tasks/', { params }),

  get: (id: string) => apiClient.get<Task>(`/tasks/${id}/`),

  create: (data: Partial<Task>) => apiClient.post<Task>('/tasks/', data),

  update: (id: string, data: Partial<Task>) => apiClient.patch<Task>(`/tasks/${id}/`, data),

  delete: (id: string) => apiClient.delete(`/tasks/${id}/`),

  move: (id: string, data: { status?: string; epic_id?: string | null }) =>
    apiClient.post<Task>(`/tasks/${id}/move/`, data),

  board: (projectId: string) =>
    apiClient.get<Record<string, Task[]>>('/tasks/board/', { params: { project: projectId } }),

  // SubTasks
  createSubTask: (taskId: string, data: Partial<SubTask>) =>
    apiClient.post<SubTask>(`/tasks/${taskId}/subtasks/`, data),

  updateSubTask: (id: string, data: Partial<SubTask>) =>
    apiClient.patch<SubTask>(`/tasks/subtasks/${id}/`, data),

  // Comments
  addComment: (taskId: string, content: string) =>
    apiClient.post(`/tasks/${taskId}/comments/`, { content }),

  // Estimate management
  toggleEstimate: (taskId: string) =>
    apiClient.post<{ id: string; included_in_estimate: boolean }>(`/tasks/${taskId}/toggle-estimate/`),

  // AI split to subtasks — count: how many subtasks to generate (2–20)
  splitToSubtasks: (taskId: string, count: number = 5) =>
    apiClient.post<{ subtasks: SubTask[] }>(`/tasks/${taskId}/split-to-subtasks/`, { count }),

  // AI multi-step technical description (3 LLM calls: business → technical → implementation)
  generateDescription: (taskId: string) =>
    apiClient.post<{ status: string; task_id: string }>(`/tasks/${taskId}/generate-description/`),
}
