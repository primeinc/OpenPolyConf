import { useState } from 'react'
import {
  Box,
  Typography,
  Button,
  Card,
  CardContent,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableContainer,
  Stack,
  Chip,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  FormControl,
  InputLabel,
  Select,
  MenuItem,
  Alert,
  TextField,
  Divider,
  IconButton,
  Tooltip,
  LinearProgress,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import RefreshIcon from '@mui/icons-material/Refresh'
import DownloadIcon from '@mui/icons-material/Download'
import RestoreIcon from '@mui/icons-material/Restore'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import apiClient from '../../api/client'
import type { BackupJob } from '../../types/api'
import { useAppDispatch } from '../../store'
import { showNotification } from '../../store/uiSlice'

const backupApi = {
  async list(): Promise<BackupJob[]> {
    const res = await apiClient.get('/backups')
    return res.data.items ?? res.data
  },
  async create(type: string, tenantId?: string): Promise<BackupJob> {
    const res = await apiClient.post('/backups', { backup_type: type, tenant_id: tenantId })
    return res.data
  },
  async restore(archivePath: string): Promise<{ message: string }> {
    const res = await apiClient.post('/backups/restore', { archive_path: archivePath })
    return res.data
  },
  downloadUrl(job: BackupJob): string {
    return `/api/v1/backups/${job.id}/download`
  },
}

const BACKUP_TYPES = [
  { value: 'full', label: 'Full Backup', description: 'All data: phones, templates, firmware, users' },
  { value: 'tenant', label: 'Tenant Backup', description: 'Single tenant data only' },
  { value: 'phones', label: 'Phones Only', description: 'Phone configurations and assignments' },
]

const statusColors: Record<BackupJob['status'], 'default' | 'info' | 'success' | 'error'> = {
  pending: 'default',
  running: 'info',
  completed: 'success',
  failed: 'error',
}

function formatBytes(bytes: number | null): string {
  if (bytes == null) return '—'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export default function BackupPage() {
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const [createOpen, setCreateOpen] = useState(false)
  const [backupType, setBackupType] = useState('full')
  const [restorePath, setRestorePath] = useState('')
  const [restoreError, setRestoreError] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)

  const { data: jobs, isLoading, refetch } = useQuery({
    queryKey: ['backup-jobs'],
    queryFn: backupApi.list,
    refetchInterval: (data) => {
      const running = (data?.state?.data || []).some(
        (j: BackupJob) => j.status === 'pending' || j.status === 'running',
      )
      return running ? 5000 : false
    },
  })

  const createMutation = useMutation({
    mutationFn: () => backupApi.create(backupType),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['backup-jobs'] })
      dispatch(showNotification({ message: 'Backup job created and queued.', severity: 'success' }))
      setCreateOpen(false)
    },
    onError: (err: any) => {
      dispatch(
        showNotification({
          message: err.response?.data?.detail || 'Failed to create backup job.',
          severity: 'error',
        }),
      )
    },
  })

  const handleRestore = async () => {
    if (!restorePath) return
    setRestoring(true)
    setRestoreError(null)
    try {
      const result = await backupApi.restore(restorePath)
      dispatch(showNotification({ message: result.message || 'Restore initiated.', severity: 'success' }))
      setRestorePath('')
    } catch (err: any) {
      setRestoreError(err.response?.data?.detail || 'Restore failed.')
    } finally {
      setRestoring(false)
    }
  }

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Typography variant="h5">Backup & Restore</Typography>
        <Stack direction="row" spacing={2}>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={() => refetch()}>
            Refresh
          </Button>
          <Button
            variant="contained"
            startIcon={<AddIcon />}
            onClick={() => setCreateOpen(true)}
          >
            Create Backup
          </Button>
        </Stack>
      </Stack>

      {/* Backup Jobs Table */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Backup Jobs
          </Typography>
        </CardContent>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Type</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Size</TableCell>
                <TableCell>Archive Path</TableCell>
                <TableCell>Started</TableCell>
                <TableCell>Completed</TableCell>
                <TableCell>Created By</TableCell>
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
              ) : (jobs || []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    No backup jobs yet. Click "Create Backup" to start.
                  </TableCell>
                </TableRow>
              ) : (
                (jobs || []).map((job) => (
                  <TableRow key={job.id} hover>
                    <TableCell>
                      <Chip label={job.backup_type} size="small" variant="outlined" />
                    </TableCell>
                    <TableCell>
                      <Stack spacing={0.5}>
                        <Chip
                          label={job.status}
                          size="small"
                          color={statusColors[job.status]}
                        />
                        {job.status === 'running' && (
                          <LinearProgress sx={{ width: 80 }} />
                        )}
                      </Stack>
                    </TableCell>
                    <TableCell>{formatBytes(job.file_size)}</TableCell>
                    <TableCell>
                      <Tooltip title={job.archive_path || ''}>
                        <Typography variant="caption" fontFamily="monospace" noWrap sx={{ maxWidth: 200, display: 'block' }}>
                          {job.archive_path || '—'}
                        </Typography>
                      </Tooltip>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">
                        {job.started_at
                          ? format(new Date(job.started_at), 'MMM d, HH:mm:ss')
                          : '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">
                        {job.completed_at
                          ? format(new Date(job.completed_at), 'MMM d, HH:mm:ss')
                          : '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">{job.created_by || '—'}</Typography>
                    </TableCell>
                    <TableCell align="right">
                      {job.status === 'completed' && job.archive_path && (
                        <Tooltip title="Download">
                          <IconButton
                            size="small"
                            component="a"
                            href={backupApi.downloadUrl(job)}
                            download
                          >
                            <DownloadIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      )}
                      {job.status === 'failed' && (
                        <Tooltip title={job.error_message || 'Failed'}>
                          <Typography variant="caption" color="error" sx={{ px: 1 }}>
                            Error
                          </Typography>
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

      {/* Restore Section */}
      <Card>
        <CardContent>
          <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 2 }}>
            <RestoreIcon color="warning" />
            <Typography variant="h6">Restore from Backup</Typography>
          </Stack>

          <Alert severity="warning" sx={{ mb: 2 }}>
            Restoring will overwrite existing data. This action cannot be undone. Ensure you have a
            recent backup before proceeding.
          </Alert>

          {restoreError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {restoreError}
            </Alert>
          )}

          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="flex-start">
            <TextField
              label="Archive file path"
              value={restorePath}
              onChange={(e) => setRestorePath(e.target.value)}
              placeholder="/backups/openpolyconf-20260616-120000.tar.gz"
              fullWidth
              size="small"
              helperText="Enter the server-side path to the backup archive file."
            />
            <Button
              variant="contained"
              color="warning"
              startIcon={
                restoring ? <CircularProgress size={18} color="inherit" /> : <RestoreIcon />
              }
              onClick={handleRestore}
              disabled={restoring || !restorePath}
              sx={{ whiteSpace: 'nowrap', minWidth: 140 }}
            >
              {restoring ? 'Restoring…' : 'Restore'}
            </Button>
          </Stack>

          <Divider sx={{ my: 3 }} />

          <Typography variant="body2" color="text.secondary">
            Alternatively, use the download link on a completed backup job to obtain the archive,
            then place it on the server and enter the path above.
          </Typography>
        </CardContent>
      </Card>

      {/* Create Backup Dialog */}
      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Create Backup</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <FormControl fullWidth required>
              <InputLabel>Backup Type</InputLabel>
              <Select
                value={backupType}
                label="Backup Type"
                onChange={(e) => setBackupType(e.target.value)}
              >
                {BACKUP_TYPES.map((bt) => (
                  <MenuItem key={bt.value} value={bt.value}>
                    <Stack>
                      <Typography variant="body2" fontWeight={600}>
                        {bt.label}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {bt.description}
                      </Typography>
                    </Stack>
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
            <Alert severity="info">
              The backup job will run in the background. You can monitor its status in the table
              above.
            </Alert>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)}>Cancel</Button>
          <Button
            variant="contained"
            onClick={() => createMutation.mutate()}
            disabled={createMutation.isPending}
          >
            {createMutation.isPending ? <CircularProgress size={20} color="inherit" /> : 'Create'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
