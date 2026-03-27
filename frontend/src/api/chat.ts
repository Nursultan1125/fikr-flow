import client from './client'
import type { ChatMessage } from '../types'

export const chatApi = {
  list: (projectId: string) =>
    client.get<ChatMessage[]>(`/projects/${projectId}/chat/`),

  send: (projectId: string, message: string) =>
    client.post<{ user_message: ChatMessage; assistant_message: ChatMessage }>(
      `/projects/${projectId}/chat/`,
      { message }
    ),

  clear: (projectId: string) =>
    client.delete(`/projects/${projectId}/chat/clear/`),
}
