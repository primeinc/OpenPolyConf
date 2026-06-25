import { createSlice, createAsyncThunk, PayloadAction } from '@reduxjs/toolkit'
import type { AuthState, User } from '../types/auth'
import { authApi } from '../api/auth'

const initialState: AuthState = {
  user: null,
  accessToken: null,
  refreshToken: null,
  isLoading: false,
  error: null,
}

export const loginThunk = createAsyncThunk(
  'auth/login',
  async (credentials: { email: string; password: string }, { rejectWithValue }) => {
    try {
      const tokens = await authApi.login(credentials.email, credentials.password)
      const user = await authApi.getMe(tokens.access_token)
      return { tokens, user }
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.detail || 'Login failed')
    }
  }
)

export const logoutThunk = createAsyncThunk('auth/logout', async (_, { getState }) => {
  const state = getState() as any
  if (state.auth.refreshToken) {
    try {
      await authApi.logout(state.auth.refreshToken)
    } catch (_) {}
  }
})

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setTokens(state, action: PayloadAction<{ accessToken: string; refreshToken: string }>) {
      state.accessToken = action.payload.accessToken
      state.refreshToken = action.payload.refreshToken
    },
    setUser(state, action: PayloadAction<User>) {
      state.user = action.payload
    },
    clearAuth(state) {
      state.user = null
      state.accessToken = null
      state.refreshToken = null
      state.error = null
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(loginThunk.pending, (state) => { state.isLoading = true; state.error = null })
      .addCase(loginThunk.fulfilled, (state, action) => {
        state.isLoading = false
        state.accessToken = action.payload.tokens.access_token
        state.refreshToken = action.payload.tokens.refresh_token
        state.user = action.payload.user
      })
      .addCase(loginThunk.rejected, (state, action) => {
        state.isLoading = false
        state.error = action.payload as string
      })
      .addCase(logoutThunk.fulfilled, (state) => {
        state.user = null
        state.accessToken = null
        state.refreshToken = null
      })
  },
})

export const { setTokens, setUser, clearAuth } = authSlice.actions
export default authSlice.reducer
