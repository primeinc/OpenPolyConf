import { useAppSelector, useAppDispatch } from '../store'
import { loginThunk, logoutThunk } from '../store/authSlice'
import type { Role } from '../types/auth'

const ROLE_HIERARCHY: Record<Role, number> = {
  GLOBAL_ADMIN: 4,
  TENANT_ADMIN: 3,
  TECHNICIAN: 2,
  READ_ONLY: 1,
}

export function useAuth() {
  const dispatch = useAppDispatch()
  const { user, accessToken, isLoading, error } = useAppSelector((s) => s.auth)

  const login = (email: string, password: string) =>
    dispatch(loginThunk({ email, password }))

  const logout = () => dispatch(logoutThunk())

  const hasRole = (minRole: Role): boolean => {
    if (!user) return false
    return ROLE_HIERARCHY[user.role as Role] >= ROLE_HIERARCHY[minRole]
  }

  const isGlobalAdmin = user?.role === 'GLOBAL_ADMIN'
  const isTenantAdmin = hasRole('TENANT_ADMIN')
  const isTechnician = hasRole('TECHNICIAN')

  return {
    user,
    accessToken,
    isLoading,
    error,
    isAuthenticated: !!accessToken,
    login,
    logout,
    hasRole,
    isGlobalAdmin,
    isTenantAdmin,
    isTechnician,
  }
}
