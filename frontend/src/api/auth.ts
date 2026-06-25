import axios from 'axios'
import type { TokenResponse, User } from '../types/auth'

const BASE = import.meta.env.VITE_API_BASE_URL || ''

export const authApi = {
  async login(email: string, password: string): Promise<TokenResponse> {
    const res = await axios.post(`${BASE}/api/v1/auth/login`, { email, password })
    return res.data
  },

  async logout(refreshToken: string): Promise<void> {
    await axios.post(`${BASE}/api/v1/auth/logout`, { refresh_token: refreshToken })
  },

  async getMe(accessToken: string): Promise<User> {
    const res = await axios.get(`${BASE}/api/v1/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    })
    return res.data
  },

  async refresh(refreshToken: string): Promise<TokenResponse> {
    const res = await axios.post(`${BASE}/api/v1/auth/refresh`, { refresh_token: refreshToken })
    return res.data
  },
}
