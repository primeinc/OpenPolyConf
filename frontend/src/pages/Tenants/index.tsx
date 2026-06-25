import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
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
  Collapse,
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
  Alert,
  FormControlLabel,
  Switch,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import EditIcon from '@mui/icons-material/Edit'
import DeleteIcon from '@mui/icons-material/Delete'
import RefreshIcon from '@mui/icons-material/Refresh'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import PhoneIcon from '@mui/icons-material/Phone'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import apiClient from '../../api/client'
import type { Tenant } from '../../types/tenant'
import type { FirmwarePackage } from '../../types/api'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import StatusChip from '../../components/common/StatusChip'
import { useAppDispatch } from '../../store'
import { showNotification } from '../../store/uiSlice'
import type { PhoneStatus } from '../../types/phone'

function TenantPhoneList({ tenantId }: { tenantId: string }) {
  const navigate = useNavigate()
  const { data, isLoading } = useQuery({
    queryKey: ['phones', 'by-tenant', tenantId],
    queryFn: async () => {
      const res = await apiClient.get('/phones', { params: { tenant_id: tenantId, page_size: 100 } })
      return (res.data.items ?? res.data) as Array<{
        id: string; mac_address: string; model: string; extension?: string
        display_name?: string; status: string; sip_user?: string
      }>
    },
  })

  if (isLoading) {
    return (
      <Box sx={{ p: 2, display: 'flex', alignItems: 'center', gap: 1 }}>
        <CircularProgress size={16} />
        <Typography variant="body2" color="text.secondary">Loading phones...</Typography>
      </Box>
    )
  }

  if (!data || data.length === 0) {
    return (
      <Box sx={{ p: 2 }}>
        <Typography variant="body2" color="text.secondary">No phones assigned to this tenant.</Typography>
      </Box>
    )
  }

  return (
    <Table size="small">
      <TableHead>
        <TableRow sx={{ bgcolor: 'action.hover' }}>
          <TableCell>MAC Address</TableCell>
          <TableCell>Model</TableCell>
          <TableCell>Extension</TableCell>
          <TableCell>Display Name</TableCell>
          <TableCell>Status</TableCell>
          <TableCell align="right"></TableCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {data.map((phone) => (
          <TableRow key={phone.id} hover>
            <TableCell>
              <Typography variant="caption" fontFamily="monospace">{phone.mac_address}</Typography>
            </TableCell>
            <TableCell>
              <Chip label={phone.model} size="small" variant="outlined" />
            </TableCell>
            <TableCell>{phone.extension || '—'}</TableCell>
            <TableCell>{phone.display_name || '—'}</TableCell>
            <TableCell>
              <StatusChip status={phone.status as PhoneStatus} />
            </TableCell>
            <TableCell align="right">
              <Tooltip title="Edit Phone">
                <IconButton size="small" onClick={() => navigate(`/phones/${phone.id}/edit`)}>
                  <EditIcon fontSize="small" />
                </IconButton>
              </Tooltip>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

interface TenantWithCount extends Tenant {
  phone_count?: number
}

const tenantsApi = {
  async list(): Promise<TenantWithCount[]> {
    const res = await apiClient.get('/tenants')
    return res.data.items ?? res.data
  },
  async create(data: Partial<Tenant>): Promise<Tenant> {
    const res = await apiClient.post('/tenants', data)
    return res.data
  },
  async update(id: string, data: Partial<Tenant>): Promise<Tenant> {
    const res = await apiClient.put(`/tenants/${id}`, data)
    return res.data
  },
  async delete(id: string): Promise<void> {
    await apiClient.delete(`/tenants/${id}`)
  },
}

interface TenantFormState {
  slug: string
  name: string
  description: string
  default_sip_server: string
  default_sip_port: number
  default_transport: string
  is_active: boolean
  firmware_package_id: string
}

const defaultForm: TenantFormState = {
  slug: '',
  name: '',
  description: '',
  default_sip_server: '',
  default_sip_port: 5060,
  default_transport: 'UDP',
  is_active: true,
  firmware_package_id: '',
}

export default function TenantsPage() {
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editTarget, setEditTarget] = useState<TenantWithCount | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<TenantWithCount | null>(null)
  const [expandedTenantId, setExpandedTenantId] = useState<string | null>(null)
  const [form, setForm] = useState<TenantFormState>(defaultForm)

  const { data: tenants, isLoading, refetch } = useQuery({
    queryKey: ['tenants'],
    queryFn: tenantsApi.list,
  })

  const { data: firmwarePackages } = useQuery<FirmwarePackage[]>({
    queryKey: ['firmware-packages'],
    queryFn: async () => {
      const res = await apiClient.get('/firmware-packages')
      return res.data
    },
  })

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload: Partial<Tenant> = {
        slug: form.slug,
        name: form.name,
        description: form.description || null,
        default_sip_server: form.default_sip_server || null,
        default_sip_port: form.default_sip_port,
        default_transport: form.default_transport,
        is_active: form.is_active,
        firmware_package_id: form.firmware_package_id || null,
      }
      if (editTarget) return tenantsApi.update(editTarget.id, payload)
      return tenantsApi.create(payload)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenants'] })
      dispatch(
        showNotification({
          message: `Tenant ${editTarget ? 'updated' : 'created'} successfully.`,
          severity: 'success',
        }),
      )
      setDialogOpen(false)
    },
    onError: (err: any) => {
      dispatch(
        showNotification({
          message: err.response?.data?.detail || 'Failed to save tenant.',
          severity: 'error',
        }),
      )
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => tenantsApi.delete(deleteTarget!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenants'] })
      dispatch(showNotification({ message: 'Tenant deleted.', severity: 'success' }))
      setDeleteTarget(null)
    },
    onError: (err: any) => {
      dispatch(
        showNotification({
          message: err.response?.data?.detail || 'Failed to delete tenant.',
          severity: 'error',
        }),
      )
    },
  })

  const openCreate = () => {
    setEditTarget(null)
    setForm(defaultForm)
    setDialogOpen(true)
  }

  const openEdit = (t: TenantWithCount) => {
    setEditTarget(t)
    setForm({
      slug: t.slug,
      name: t.name,
      description: t.description || '',
      default_sip_server: t.default_sip_server || '',
      default_sip_port: t.default_sip_port,
      default_transport: t.default_transport,
      is_active: t.is_active,
      firmware_package_id: t.firmware_package_id || '',
    })
    setDialogOpen(true)
  }

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Typography variant="h5">Tenants</Typography>
        <Stack direction="row" spacing={2}>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={() => refetch()}>
            Refresh
          </Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>
            New Tenant
          </Button>
        </Stack>
      </Stack>

      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Slug</TableCell>
                <TableCell>Name</TableCell>
                <TableCell>Description</TableCell>
                <TableCell>Default SIP Server</TableCell>
                <TableCell>Phones</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Created</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 4 }}>
                    <CircularProgress size={32} />
                  </TableCell>
                </TableRow>
              ) : (tenants || []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    No tenants found.
                  </TableCell>
                </TableRow>
              ) : (
                (tenants || []).map((t) => (
                  <>
                    <TableRow key={t.id} hover>
                      <TableCell>
                        <Typography variant="caption" fontFamily="monospace" fontWeight={600}>
                          {t.slug}
                        </Typography>
                      </TableCell>
                      <TableCell>{t.name}</TableCell>
                      <TableCell>
                        <Typography variant="body2" color="text.secondary">
                          {t.description || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" fontFamily="monospace">
                          {t.default_sip_server || '—'}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Tooltip title={expandedTenantId === t.id ? 'Hide phones' : 'Show phones'}>
                          <Chip
                            icon={
                              expandedTenantId === t.id
                                ? <KeyboardArrowUpIcon />
                                : <KeyboardArrowDownIcon />
                            }
                            label={`${t.phone_count ?? 0} phone${t.phone_count !== 1 ? 's' : ''}`}
                            size="small"
                            variant={expandedTenantId === t.id ? 'filled' : 'outlined'}
                            color={expandedTenantId === t.id ? 'primary' : 'default'}
                            onClick={() => setExpandedTenantId(expandedTenantId === t.id ? null : t.id)}
                            clickable
                          />
                        </Tooltip>
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={t.is_active ? 'Active' : 'Inactive'}
                          size="small"
                          color={t.is_active ? 'success' : 'default'}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption">
                          {format(new Date(t.created_at), 'MMM d, yyyy')}
                        </Typography>
                      </TableCell>
                      <TableCell align="right">
                        <Tooltip title="Edit">
                          <IconButton size="small" onClick={() => openEdit(t)}>
                            <EditIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete">
                          <IconButton size="small" color="error" onClick={() => setDeleteTarget(t)}>
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                    <TableRow key={`${t.id}-phones`}>
                      <TableCell colSpan={8} sx={{ p: 0, border: expandedTenantId === t.id ? undefined : 0 }}>
                        <Collapse in={expandedTenantId === t.id} timeout="auto" unmountOnExit>
                          <Box sx={{ bgcolor: 'action.hover', borderLeft: 4, borderColor: 'primary.main' }}>
                            <Box sx={{ px: 2, py: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                              <PhoneIcon fontSize="small" color="primary" />
                              <Typography variant="subtitle2" color="primary">
                                Phones in {t.name}
                              </Typography>
                            </Box>
                            <TenantPhoneList tenantId={t.id} />
                          </Box>
                        </Collapse>
                      </TableCell>
                    </TableRow>
                  </>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>{editTarget ? 'Edit Tenant' : 'New Tenant'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {saveMutation.isError && (
              <Alert severity="error">
                {(saveMutation.error as any)?.response?.data?.detail || 'Save failed.'}
              </Alert>
            )}
            <Stack direction="row" spacing={2}>
              <TextField
                label="Slug"
                value={form.slug}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'),
                  }))
                }
                required
                helperText="Lowercase letters, numbers, and hyphens only"
                sx={{ flex: 1 }}
                disabled={!!editTarget}
              />
              <TextField
                label="Name"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                required
                sx={{ flex: 2 }}
              />
            </Stack>
            <TextField
              label="Description"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              fullWidth
              multiline
              rows={2}
            />
            <Stack direction="row" spacing={2}>
              <TextField
                label="Default SIP Server"
                value={form.default_sip_server}
                onChange={(e) => setForm((f) => ({ ...f, default_sip_server: e.target.value }))}
                sx={{ flex: 2 }}
              />
              <TextField
                label="SIP Port"
                type="number"
                value={form.default_sip_port}
                onChange={(e) =>
                  setForm((f) => ({ ...f, default_sip_port: Number(e.target.value) }))
                }
                sx={{ width: 110 }}
              />
            </Stack>
            <FormControl fullWidth>
              <InputLabel>Firmware Package</InputLabel>
              <Select
                value={form.firmware_package_id}
                label="Firmware Package"
                onChange={(e) => setForm((f) => ({ ...f, firmware_package_id: e.target.value }))}
              >
                <MenuItem value="">
                  <em>— None (no automatic firmware update) —</em>
                </MenuItem>
                {(firmwarePackages || []).map((pkg) => (
                  <MenuItem key={pkg.id} value={pkg.id}>
                    {pkg.name} — v{pkg.version}
                    {!pkg.sip_ld_exists && ' ⚠ missing sip.ld'}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <FormControlLabel
              control={
                <Switch
                  checked={form.is_active}
                  onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                />
              }
              label="Active"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending || !form.name || !form.slug}
          >
            {saveMutation.isPending ? <CircularProgress size={20} color="inherit" /> : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Tenant"
        message={`Delete tenant "${deleteTarget?.name}" (${deleteTarget?.slug})? All phones and configurations under this tenant will also be deleted. This cannot be undone.`}
        confirmLabel="Delete Tenant"
        confirmColor="error"
        onConfirm={() => deleteMutation.mutate()}
        onCancel={() => setDeleteTarget(null)}
      />
    </Box>
  )
}
