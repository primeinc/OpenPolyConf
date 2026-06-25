import { createSlice, PayloadAction } from '@reduxjs/toolkit'
import type { Tenant } from '../types/tenant'

interface TenantState {
  currentTenantId: string | null
  tenants: Tenant[]
}

const initialState: TenantState = {
  currentTenantId: null,
  tenants: [],
}

const tenantSlice = createSlice({
  name: 'tenant',
  initialState,
  reducers: {
    setCurrentTenant(state, action: PayloadAction<string>) {
      state.currentTenantId = action.payload
    },
    setTenants(state, action: PayloadAction<Tenant[]>) {
      state.tenants = action.payload
    },
  },
})

export const { setCurrentTenant, setTenants } = tenantSlice.actions
export default tenantSlice.reducer
