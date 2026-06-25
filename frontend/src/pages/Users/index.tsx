import { useState } from 'react'
import {
  Box,
  Typography,
  Button,
  Card,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableContainer,
  IconButton,
  Tooltip,
  Stack,
  Chip,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Alert,
  FormControlLabel,
  Switch,
  InputAdornment,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import EditIcon from '@mui/icons-material/Edit'
import PersonOffIcon from '@mui/icons-material/PersonOff'
import RefreshIcon from '@mui/icons-material/Refresh'
import VisibilityIcon from '@mui/icons-material/Visibility'
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import apiClient from '../../api/client'
import type { User, Role } from '../../types/auth'
import type { Tenant } from '../../types/tenant'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { useAppDispatch } from '../../store'
import { showNotification } from '../../store/uiSlice'

const ROLES: Role[] = ['GLOBAL_ADMIN', 'TENANT_ADMIN', 'TECHNICIAN', 'READ_ONLY']

const roleColors: Record<Role, 'error' | 'warning' | 'info' | 'default'> = {
  GLOBAL_ADMIN: 'error',
  TENANT_ADMIN: 'warning',
  TECHNICIAN: 'info',
  READ_ONLY: 'default',
}

const usersApi = {
  async list(): Promise<User[]> {
    const res = await apiClient.get('/users')
    return res.data.items ?? res.data
  },
  async create(data: {
    email: string
    password: string
    role: Role
    tenant_id: string | null
  }): Promise<User> {
    const res = await apiClient.post('/users', data)
    return res.data
  },
  async update(id: string, data: Partial<User & { password?: string }>): Promise<User> {
    const res = await apiClient.put(`/users/${id}`, data)
    return res.data
  },
  async deactivate(id: string): Promise<User> {
    const res = await apiClient.post(`/users/${id}/deactivate`)
    return res.data
  },
}

const tenantsApi = {
  async list(): Promise<Tenant[]> {
    const res = await apiClient.get('/tenants')
    return res.data.items ?? res.data
  },
}

interface UserFormState {
  email: string
  password: string
  role: Role
  tenant_id: string
  is_active: boolean
}

const defaultForm: UserFormState = {
  email: '',
  password: '',
  role: 'TECHNICIAN',
  tenant_id: '',
  is_active: true,
}

export default function UsersPage() {
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<User | null>(null)
  const [deactivateTarget, setDeactivateTarget] = useState<User | null>(null)
  const [form, setForm] = useState<UserFormState>(defaultForm)
  const [showPassword, setShowPassword] = useState(false)

  const { data: users, isLoading, refetch } = useQuery({
    queryKey: ['users'],
    queryFn: usersApi.list,
  })

  const { data: tenants } = useQuery({
    queryKey: ['tenants'],
    queryFn: tenantsApi.list,
  })

  const tenantMap = new Map((tenants || []).map((t) => [t.id, t]))

  const saveMutation = useMutation({
    mutationFn: () => {
      if (editTarget) {
        const payload: Partial<User & { password?: string }> = {
          role: form.role,
          tenant_id: form.tenant_id || null,
          is_active: form.is_active,
        }
        if (form.password) payload.password = form.password
        return usersApi.update(editTarget.id, payload)
      }
      return usersApi.create({
        email: form.email,
        password: form.password,
        role: form.role,
        tenant_id: form.tenant_id || null,
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] })
      dispatch(
        showNotification({
          message: `User ${editTarget ? 'updated' : 'created'} successfully.`,
          severity: 'success',
        }),
      )
      setDialogOpen(false)
    },
    onError: (err: any) => {
      dispatch(
        showNotification({
          message: err.response?.data?.detail || 'Failed to save user.',
          severity: 'error',
        }),
      )
    },
  })

  const deactivateMutation = useMutation({
    mutationFn: () => usersApi.deactivate(deactivateTarget!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] })
      dispatch(showNotification({ message: 'User deactivated.', severity: 'success' }))
      setDeactivateTarget(null)
    },
    onError: (err: any) => {
      dispatch(
        showNotification({
          message: err.response?.data?.detail || 'Failed to deactivate user.',
          severity: 'error',
        }),
      )
    },
  })

  const openCreate = () => {
    setEditTarget(null)
    setForm(defaultForm)
    setShowPassword(false)
    setDialogOpen(true)
  }

  const openEdit = (u: User) => {
    setEditTarget(u)
    setForm({
      email: u.email,
      password: '',
      role: u.role as Role,
      tenant_id: u.tenant_id || '',
      is_active: u.is_active,
    })
    setShowPassword(false)
    setDialogOpen(true)
  }

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Typography variant="h5">Users</Typography>
        <Stack direction="row" spacing={2}>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={() => refetch()}>
            Refresh
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
            New User
          </Button>
        </Stack>
      </Stack>

      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Email</TableCell>
                <TableCell>Role</TableCell>
                <TableCell>Tenant</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Last Login</TableCell>
                <TableCell>Created</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                    <CircularProgress size={32} />
                  </TableCell>
                </TableRow>
              ) : (users || []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    No users found.
                  </TableCell>
                </TableRow>
              ) : (
                (users || []).map((u) => (
                  <TableRow key={u.id} hover sx={{ opacity: u.is_active ? 1 : 0.5 }}>
                    <TableCell>{u.email}</TableCell>
                    <TableCell>
                      <Chip
                        label={u.role}
                        size="small"
                        color={roleColors[u.role as Role] || 'default'}
                      />
                    </TableCell>
                    <TableCell>
                      {u.tenant_id ? (
                        <Typography variant="body2">
                          {tenantMap.get(u.tenant_id)?.name || u.tenant_id}
                        </Typography>
                      ) : (
                        <Typography variant="caption" color="text.secondary">
                          Global
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Chip
                        label={u.is_active ? 'Active' : 'Inactive'}
                        size="small"
                        color={u.is_active ? 'success' : 'default'}
                      />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">
                        {u.last_login_at
                          ? format(new Date(u.last_login_at), 'MMM d, HH:mm')
                          : 'Never'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">
                        {format(new Date(u.created_at), 'MMM d, yyyy')}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={() => openEdit(u)}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      {u.is_active && (
                        <Tooltip title="Deactivate">
                          <IconButton
                            size="small"
                            color="warning"
                            onClick={() => setDeactivateTarget(u)}
                          >
                            <PersonOffIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editTarget ? 'Edit User' : 'New User'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {saveMutation.isError && (
              <Alert severity="error">
                {(saveMutation.error as any)?.response?.data?.detail || 'Save failed.'}
              </Alert>
            )}
            <TextField
              label="Email"
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              required
              fullWidth
              disabled={!!editTarget}
            />
            <TextField
              label={editTarget ? 'New Password (leave blank to keep)' : 'Password'}
              type={showPassword ? 'text' : 'password'}
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              required={!editTarget}
              fullWidth
              InputProps={{
                endAdornment: (
                  <InputAdornment position="end">
                    <IconButton onClick={() => setShowPassword(!showPassword)} edge="end">
                      {showPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                    </IconButton>
                  </InputAdornment>
                ),
              }}
            />
            <FormControl fullWidth required>
              <InputLabel>Role</InputLabel>
              <Select
                value={form.role}
                label="Role"
                onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as Role }))}
              >
                {ROLES.map((r) => (
                  <MenuItem key={r} value={r}>
                    <Stack direction="row" alignItems="center" spacing={1}>
                      <Chip label={r} size="small" color={roleColors[r]} />
                    </Stack>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControl fullWidth>
              <InputLabel>Tenant</InputLabel>
              <Select
                value={form.tenant_id}
                label="Tenant"
                onChange={(e) => setForm((f) => ({ ...f, tenant_id: e.target.value }))}
              >
                <MenuItem value="">— Global (no tenant) —</MenuItem>
                {(tenants || []).map((t) => (
                  <MenuItem key={t.id} value={t.id}>
                    {t.name} ({t.slug})
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            {editTarget && (
              <FormControlLabel
                control={
                  <Switch
                    checked={form.is_active}
                    onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                  />
                }
                label="Active"
              />
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => saveMutation.mutate()}
            disabled={
              saveMutation.isPending ||
              !form.email ||
              (!editTarget && !form.password)
            }
          >
            {saveMutation.isPending ? <CircularProgress size={20} color="inherit" /> : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Deactivate Confirmation */}
      <ConfirmDialog
        open={!!deactivateTarget}
        title="Deactivate User"
        message={`Deactivate user "${deactivateTarget?.email}"? They will no longer be able to sign in.`}
        confirmLabel="Deactivate"
        confirmColor="warning"
        onConfirm={() => deactivateMutation.mutate()}
        onCancel={() => setDeactivateTarget(null)}
      />
    </Box>
  )
}
