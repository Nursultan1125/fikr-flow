export interface User {
  id: number
  email: string
  username: string
  first_name: string
  last_name: string
  full_name: string
  role: 'admin' | 'pm' | 'developer' | 'client' | 'viewer'
  avatar: string | null
  bio: string
  hourly_rate: string | null
  skills: string[]
  timezone: string
  date_joined: string
  is_active: boolean
}

export interface Project {
  id: string
  name: string
  description: string
  status: 'draft' | 'active' | 'in_progress' | 'on_hold' | 'completed' | 'cancelled'
  priority: 'low' | 'medium' | 'high' | 'critical'
  owner: User
  members_count: number
  my_role: string | null
  is_partially_implemented: boolean
  completion_percentage: number
  tech_stack: string[]
  budget_min: string | null
  budget_max: string | null
  currency: string
  start_date: string | null
  end_date: string | null
  is_public: boolean
  technical_spec?: string
  share_token?: string
  members?: ProjectMember[]
  preferred_language: 'ru' | 'en'
  developer_rate: string | null
  hourly_rates_by_role: Record<string, number>
  created_at: string
  updated_at: string
}

export interface ProjectMember {
  id: number
  user: User
  role: string
  joined_at: string
  invited_by?: User
}

export type TaskStatus = 'backlog' | 'todo' | 'in_progress' | 'review' | 'testing' | 'done' | 'blocked'
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical'
export type TaskType = 'feature' | 'bug' | 'improvement' | 'research' | 'design' | 'devops' | 'documentation'

export interface Epic {
  id: string
  project: string
  title: string
  description: string
  status: 'todo' | 'in_progress' | 'done' | 'blocked'
  complexity_score: number
  estimated_hours: number
  start_date: string | null
  end_date: string | null
  order: number
  color: string
  tasks_count: number
  completed_tasks_count: number
  tasks?: Task[]
  created_at: string
  updated_at: string
}

export interface Task {
  id: string
  project: string
  epic: string | null
  title: string
  description: string
  task_type: TaskType
  status: TaskStatus
  priority: TaskPriority
  assigned_to: User | null
  complexity_score: number
  estimated_hours: number
  actual_hours: number
  story_points: number
  required_stack: string[]
  required_role: string
  start_date: string | null
  due_date: string | null
  order: number
  tags: string[]
  included_in_estimate: boolean
  description_status: 'idle' | 'processing' | 'completed' | 'failed'
  technical_description?: string
  subtasks_count: number
  completed_subtasks_count: number
  subtasks?: SubTask[]
  comments?: TaskComment[]
  created_at: string
  updated_at: string
}

export interface SubTask {
  id: string
  title: string
  description: string
  status: 'todo' | 'in_progress' | 'done'
  assigned_to: User | null
  estimated_hours: number
  order: number
  created_at: string
}

export interface TaskComment {
  id: string
  author: User
  content: string
  created_at: string
  updated_at: string
}

export interface ProjectAnalysis {
  id: string
  project: string
  status: 'pending' | 'processing' | 'completed' | 'failed'
  overall_complexity: number
  complexity_explanation: string
  complexity_breakdown: Record<string, number>
  total_hours_min: number
  total_hours_max: number
  hours_breakdown: Record<string, number>
  recommended_team_size_min: number
  recommended_team_size_max: number
  team_composition: TeamRole[]
  recommended_stack: string[]
  price_min: string
  price_max: string
  price_currency: string
  price_breakdown: Record<string, number>
  timeline_days_min: number
  timeline_days_max: number
  timeline_breakdown: Record<string, string>
  suggested_milestones: Milestone[]
  risks: Risk[]
  recommendations: string[]
  ai_model_used: string
  raw_analysis?: string
  created_at: string
  updated_at: string
  error_message?: string
}

export interface TeamRole {
  role: string
  count: number
  seniority: string
  hours: number
  rate_per_hour?: number
}

export interface Milestone {
  title: string
  week: number
  deliverables: string[]
}

export interface Risk {
  level: 'low' | 'medium' | 'high'
  description: string
  mitigation: string
}

export interface Contract {
  id: string
  project: string
  status: 'draft' | 'pending_review' | 'approved' | 'signed' | 'rejected' | 'expired' | 'failed'
  client_name: string
  client_email: string
  client_company: string
  developer_name: string
  developer_email: string
  developer_company: string
  content: string
  version: number
  client_signed_at: string | null
  developer_signed_at: string | null
  created_at: string
  updated_at: string
}

export interface AudioFile {
  id: string
  project: string
  file: string
  original_filename: string
  duration_seconds: number | null
  file_size_bytes: number | null
  processing_status: 'uploaded' | 'processing' | 'transcribed' | 'extracting' | 'completed' | 'failed'
  transcription_engine: 'whisper' | 'gemini'
  whisper_model: string
  detected_language: string
  transcript: string
  transcript_segments: TranscriptSegment[]
  extracted_tasks_data: Record<string, unknown>
  auto_create_tasks: boolean
  meeting_date: string | null
  meeting_title: string
  participants: string[]
  created_at: string
}

export interface TranscriptSegment {
  start: number
  end: number
  text: string
  speaker?: string
}

export interface ProjectDocument {
  id: string
  project: string
  file: string
  original_filename: string
  document_type: 'pdf' | 'docx' | 'doc' | 'txt' | 'other'
  file_size_bytes: number | null
  processing_status: 'uploaded' | 'processing' | 'completed' | 'failed'
  extracted_text?: string
  page_count: number | null
  word_count: number | null
  title: string
  description: string
  error_message?: string
  created_at: string
  updated_at: string
}

export interface ChatMessage {
  id: string
  project: string
  role: 'user' | 'assistant' | 'system'
  content: string
  user_name: string
  tokens_used: number
  created_at: string
}

export interface CostSummary {
  project_id: string
  developer_rate: number
  currency: string
  included_tasks_count: number
  excluded_tasks_count: number
  total_estimated_hours: number
  total_estimated_cost: number
  breakdown_by_type: Record<string, { hours: number; count: number }>
}

export interface PaginatedResponse<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

export interface AuthTokens {
  access: string
  refresh: string
}
