import { createSlice, PayloadAction } from '@reduxjs/toolkit'

interface UIState {
  sidebarOpen: boolean
  notification: { message: string; severity: 'success' | 'error' | 'info' | 'warning' } | null
}

const initialState: UIState = {
  sidebarOpen: true,
  notification: null,
}

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    toggleSidebar(state) {
      state.sidebarOpen = !state.sidebarOpen
    },
    showNotification(state, action: PayloadAction<UIState['notification']>) {
      state.notification = action.payload
    },
    clearNotification(state) {
      state.notification = null
    },
  },
})

export const { toggleSidebar, showNotification, clearNotification } = uiSlice.actions
export default uiSlice.reducer
