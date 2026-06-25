export type Role = 'GLOBAL_ADMIN' | 'TENANT_ADMIN' | 'TECHNICIAN' | 'READ_ONLY'

export interface User {
  id: string
  email: string
  role: Role
  tenant_id: string | null
  is_active: boolean
  last_login_at: string | null
  created_at: string
  updated_at: string
}

export interface TokenResponse {
  access_token: string
  refresh_token: string
  token_type: string
}

export interface AuthState {
  user: User | null
  accessToken: string | null
  refreshToken: string | null
  isLoading: boolean
  error: string | null
}
