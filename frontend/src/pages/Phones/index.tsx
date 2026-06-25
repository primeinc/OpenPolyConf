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
  TablePagination,
  IconButton,
  Tooltip,
  TextField,
  Stack,
  Chip,
  CircularProgress,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import EditIcon from '@mui/icons-material/Edit'
import DeleteIcon from '@mui/icons-material/Delete'
import RefreshIcon from '@mui/icons-material/Refresh'
import SyncIcon from '@mui/icons-material/Sync'
import SystemUpdateAltIcon from '@mui/icons-material/SystemUpdateAlt'
import RestartAltIcon from '@mui/icons-material/RestartAlt'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import ManageSearchIcon from '@mui/icons-material/ManageSearch'
import PhoneCallbackIcon from '@mui/icons-material/PhoneCallback'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { phonesApi } from '../../api/phones'
import apiClient from '../../api/client'
import StatusChip from '../../components/common/StatusChip'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import type { Phone, PhoneStatus } from '../../types/phone'
import { usePagination } from '../../hooks/usePagination'
import { useAppDispatch } from '../../store'
import { showNotification } from '../../store/uiSlice'

export default function PhonesPage() {
  const navigate = useNavigate()
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const { page, pageSize, setPage, setPageSize } = usePagination(25)
  const [search, setSearch] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<Phone | null>(null)
  const [pushingFirmware, setPushingFirmware] = useState<string | null>(null)
  const [rebootingPhone, setRebootingPhone] = useState<string | null>(null)

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['phones', page, pageSize],
    queryFn: () => phonesApi.list({ page, page_size: pageSize }),
  })

  const deleteMutation = useMutation({
    mutationFn: (id: string) => phonesApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['phones'] })
      dispatch(showNotification({ message: 'Phone deleted.', severity: 'success' }))
      setDeleteTarget(null)
    },
    onError: (err: any) => {
      dispatch(showNotification({ message: err.response?.data?.detail || 'Failed to delete phone.', severity: 'error' }))
    },
  })

  const walkAllParamsMutation = useMutation({
    mutationFn: () => apiClient.post('/acs/refresh-all-params').then(r => r.data),
    onSuccess: (result: any) => {
      dispatch(showNotification({
        message: `Parameter walk queued: ${result.tasks_queued} tasks across ${result.phones} phones.${result.failed ? ` (${result.failed} failed)` : ''}`,
        severity: result.failed ? 'warning' : 'success',
      }))
    },
    onError: (err: any) => {
      dispatch(showNotification({ message: err.response?.data?.detail || 'Parameter walk failed.', severity: 'error' }))
    },
  })

  const syncMutation = useMutation({
    mutationFn: () => apiClient.post('/acs/sync').then(r => r.data),
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ['phones'] })
      dispatch(showNotification({
        message: `ACS sync complete: ${result.created} new, ${result.linked} linked, ${result.skipped} skipped.`,
        severity: result.created > 0 ? 'success' : 'info',
      }))
    },
    onError: (err: any) => {
      dispatch(showNotification({ message: err.response?.data?.detail || 'ACS sync failed.', severity: 'error' }))
    },
  })

  const summonAllMutation = useMutation({
    mutationFn: () => apiClient.post('/acs/summon-all').then(r => r.data),
    onSuccess: (result: any) => {
      const msg = result.failed > 0
        ? `Summoned ${result.summoned}/${result.phones} phones. ${result.failed} failed.`
        : `Summoned ${result.summoned} phone${result.summoned !== 1 ? 's' : ''}.`
      dispatch(showNotification({ message: msg, severity: result.failed > 0 ? 'warning' : 'success' }))
    },
    onError: (err: any) => {
      dispatch(showNotification({ message: err.response?.data?.detail || 'Summon all failed.', severity: 'error' }))
    },
  })

  const handleReboot = async (phone: Phone) => {
    if (!phone.acs_device_id) {
      dispatch(showNotification({ message: 'Phone has no ACS device ID — not yet registered via TR-069.', severity: 'warning' }))
      return
    }
    setRebootingPhone(phone.id)
    try {
      await apiClient.post(`/acs/devices/${encodeURIComponent(phone.acs_device_id)}/reboot`)
      dispatch(showNotification({ message: `Reboot queued for ${phone.display_name || phone.mac_address}.`, severity: 'success' }))
    } catch (err: any) {
      dispatch(showNotification({ message: err.response?.data?.detail || 'Reboot failed.', severity: 'error' }))
    } finally {
      setRebootingPhone(null)
    }
  }

  const handlePushFirmware = async (phone: Phone) => {
    if (!phone.acs_device_id) {
      dispatch(showNotification({ message: 'Phone has no ACS device ID — not yet registered via TR-069.', severity: 'warning' }))
      return
    }
    setPushingFirmware(phone.id)
    try {
      const result = await phonesApi.pushFirmware(phone.id)
      dispatch(showNotification({ message: `Firmware push queued: ${result.file}`, severity: 'success' }))
    } catch (err: any) {
      dispatch(showNotification({ message: err.response?.data?.detail || 'Firmware push failed.', severity: 'error' }))
    } finally {
      setPushingFirmware(null)
    }
  }

  const phones = data?.items || []
  const total = data?.total || 0

  const filteredPhones = phones.filter(
    (p) =>
      !search ||
      p.mac_address.includes(search.toUpperCase()) ||
      (p.display_name || '').toLowerCase().includes(search.toLowerCase()) ||
      (p.extension || '').includes(search) ||
      (p.model || '').toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Typography variant="h5">Phones</Typography>
        <Stack direction="row" spacing={2}>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={() => refetch()}>
            Refresh
          </Button>
          <Button
            variant="outlined"
            startIcon={summonAllMutation.isPending ? <CircularProgress size={16} /> : <PhoneCallbackIcon />}
            onClick={() => summonAllMutation.mutate()}
            disabled={summonAllMutation.isPending}
          >
            Summon All
          </Button>
          <Button
            variant="outlined"
            startIcon={walkAllParamsMutation.isPending ? <CircularProgress size={16} /> : <ManageSearchIcon />}
            onClick={() => walkAllParamsMutation.mutate()}
            disabled={walkAllParamsMutation.isPending}
          >
            Walk All Params
          </Button>
          <Button
            variant="outlined"
            startIcon={syncMutation.isPending ? <RefreshIcon /> : <SyncIcon />}
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
          >
            Sync from ACS
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => navigate('/phones/new')}
          >
            Add Phone
          </Button>
        </Stack>
      </Stack>

      <Card>
        <Box sx={{ p: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
          <TextField
            size="small"
            placeholder="Search by MAC, name, extension, or model..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ width: 360 }}
          />
        </Box>

        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>MAC Address</TableCell>
                <TableCell>Tenant</TableCell>
                <TableCell>Model</TableCell>
                <TableCell>Extension</TableCell>
                <TableCell>Display Name</TableCell>
                <TableCell>SIP Domain</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Last Provision</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 4 }}>
                    <CircularProgress size={32} />
                  </TableCell>
                </TableRow>
              ) : filteredPhones.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    {search ? 'No phones match your search.' : 'No phones found.'}
                  </TableCell>
                </TableRow>
              ) : (
                filteredPhones.map((phone) => (
                  <TableRow key={phone.id} hover>
                    <TableCell>
                      <Stack direction="row" alignItems="center" spacing={0.5}>
                        <Typography variant="caption" fontFamily="monospace">
                          {phone.mac_address}
                        </Typography>
                        {!phone.sip_user && (
                          <Tooltip title="No SIP config — click Edit to complete setup">
                            <WarningAmberIcon fontSize="inherit" color="warning" />
                          </Tooltip>
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2" color="text.secondary">
                        {phone.tenant_name || '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Chip label={phone.model} size="small" variant="outlined" />
                    </TableCell>
                    <TableCell>{phone.extension || '—'}</TableCell>
                    <TableCell>{phone.display_name || '—'}</TableCell>
                    <TableCell>{phone.sip_domain || <Typography variant="caption" color="text.disabled">not configured</Typography>}</TableCell>
                    <TableCell>
                      <StatusChip status={phone.status as PhoneStatus} />
                    </TableCell>
                    <TableCell>
                      {phone.last_provision_at
                        ? format(new Date(phone.last_provision_at), 'MMM d, HH:mm')
                        : '—'}
                    </TableCell>
                    <TableCell align="right">
                      <Tooltip title={phone.acs_device_id ? 'Reboot via TR-069' : 'No ACS link — phone not registered via TR-069'}>
                        <span>
                          <IconButton
                            size="small"
                            color="warning"
                            disabled={rebootingPhone === phone.id || !phone.acs_device_id}
                            onClick={() => handleReboot(phone)}
                          >
                            {rebootingPhone === phone.id
                              ? <CircularProgress size={16} />
                              : <RestartAltIcon fontSize="small" />}
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title={phone.acs_device_id ? 'Push Firmware via TR-069' : 'No ACS device ID — phone not registered via TR-069'}>
                        <span>
                          <IconButton
                            size="small"
                            color="primary"
                            disabled={pushingFirmware === phone.id}
                            onClick={() => handlePushFirmware(phone)}
                          >
                            {pushingFirmware === phone.id
                              ? <CircularProgress size={16} />
                              : <SystemUpdateAltIcon fontSize="small" />}
                          </IconButton>
                        </span>
                      </Tooltip>
                      <Tooltip title="Edit">
                        <IconButton size="small" onClick={() => navigate(`/phones/${phone.id}/edit`)}>
                          <EditIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton size="small" color="error" onClick={() => setDeleteTarget(phone)}>
                          <DeleteIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>

        <TablePagination
          component="div"
          count={total}
          page={page - 1}
          rowsPerPage={pageSize}
          onPageChange={(_, p) => setPage(p + 1)}
          onRowsPerPageChange={(e) => {
            setPageSize(Number(e.target.value))
            setPage(1)
          }}
          rowsPerPageOptions={[10, 25, 50, 100]}
        />
      </Card>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Phone"
        message={`Delete ${deleteTarget?.display_name || deleteTarget?.mac_address}? This will remove all BLF keys, speed dials, and config history for this phone and cannot be undone.`}
        confirmLabel="Delete"
        confirmColor="error"
        onConfirm={() => deleteMutation.mutate(deleteTarget!.id)}
        onCancel={() => setDeleteTarget(null)}
      />
    </Box>
  )
}
