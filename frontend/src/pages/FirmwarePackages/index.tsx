import { useState, useRef } from 'react'
import {
  Box, Typography, Button, Card, Table, TableHead, TableBody,
  TableRow, TableCell, TableContainer, IconButton, Tooltip, Stack,
  Chip, CircularProgress, Dialog, DialogTitle, DialogContent,
  DialogActions, TextField, Alert, LinearProgress,
} from '@mui/material'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import DeleteIcon from '@mui/icons-material/Delete'
import RefreshIcon from '@mui/icons-material/Refresh'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import FolderOpenIcon from '@mui/icons-material/FolderOpen'
import WarningAmberIcon from '@mui/icons-material/WarningAmber'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import apiClient from '../../api/client'
import type { FirmwarePackage } from '../../types/api'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { useAppDispatch } from '../../store'
import { showNotification } from '../../store/uiSlice'

const api = {
  async list(): Promise<FirmwarePackage[]> {
    const res = await apiClient.get('/firmware-packages')
    return res.data
  },
  async upload(name: string, version: string, notes: string | undefined, file: File, onProgress?: (p: number) => void): Promise<FirmwarePackage> {
    const form = new FormData()
    form.append('file', file)
    form.append('name', name)
    form.append('version', version)
    if (notes) form.append('notes', notes)
    const res = await apiClient.post('/firmware-packages/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 300000,
      onUploadProgress: onProgress
        ? (e) => { if (e.total) onProgress(Math.round((e.loaded * 100) / e.total)) }
        : undefined,
    })
    return res.data
  },
  async listFiles(id: string): Promise<string[]> {
    const res = await apiClient.get(`/firmware-packages/${id}/files`)
    return res.data.files
  },
  async delete(id: string): Promise<void> {
    await apiClient.delete(`/firmware-packages/${id}`)
  },
}

function formatBytes(bytes: number | null): string {
  if (bytes == null) return '—'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export default function FirmwarePackagesPage() {
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [uploadOpen, setUploadOpen] = useState(false)
  const [deleteTarget, setDeleteTarget] = useState<FirmwarePackage | null>(null)
  const [filesTarget, setFilesTarget] = useState<FirmwarePackage | null>(null)
  const [filesLoading, setFilesLoading] = useState(false)
  const [filesList, setFilesList] = useState<string[]>([])

  const [uploadName, setUploadName] = useState('')
  const [uploadVersion, setUploadVersion] = useState('')
  const [uploadNotes, setUploadNotes] = useState('')
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)

  const { data: packages, isLoading, refetch } = useQuery({
    queryKey: ['firmware-packages'],
    queryFn: api.list,
  })

  const deleteMutation = useMutation({
    mutationFn: () => api.delete(deleteTarget!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['firmware-packages'] })
      queryClient.invalidateQueries({ queryKey: ['tenants'] })
      dispatch(showNotification({ message: 'Package deleted.', severity: 'success' }))
      setDeleteTarget(null)
    },
    onError: (err: any) => {
      dispatch(showNotification({ message: err.response?.data?.detail || 'Delete failed.', severity: 'error' }))
    },
  })

  const handleUpload = async () => {
    if (!uploadFile || !uploadName || !uploadVersion) return
    setUploading(true)
    setUploadProgress(0)
    setUploadError(null)
    try {
      await api.upload(uploadName, uploadVersion, uploadNotes || undefined, uploadFile, setUploadProgress)
      queryClient.invalidateQueries({ queryKey: ['firmware-packages'] })
      dispatch(showNotification({ message: 'Firmware package uploaded and extracted.', severity: 'success' }))
      setUploadOpen(false)
      setUploadFile(null)
      setUploadName('')
      setUploadVersion('')
      setUploadNotes('')
    } catch (err: any) {
      setUploadError(err.response?.data?.detail || err.message || 'Upload failed.')
    } finally {
      setUploading(false)
      setUploadProgress(0)
    }
  }

  const openFiles = async (pkg: FirmwarePackage) => {
    setFilesTarget(pkg)
    setFilesLoading(true)
    try {
      const files = await api.listFiles(pkg.id)
      setFilesList(files)
    } catch {
      setFilesList([])
    } finally {
      setFilesLoading(false)
    }
  }

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h5">Firmware Packages</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
            Upload Poly VVX split-firmware ZIP packages. Assign a package to each tenant — all phones
            in the tenant will self-update using the included sip.ld / sip.ver files.
          </Typography>
        </Box>
        <Stack direction="row" spacing={2}>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={() => refetch()}>Refresh</Button>
          <Button variant="contained" startIcon={<UploadFileIcon />} onClick={() => { setUploadOpen(true); setUploadError(null) }}>
            Upload Package
          </Button>
        </Stack>
      </Stack>

      <Alert severity="info" sx={{ mb: 3 }}>
        <strong>Split Firmware Architecture:</strong> Upload the full Poly firmware ZIP (e.g.{' '}
        <code>UC_Software_6.4.6_release_sig_split.zip</code>). The vendor's{' '}
        <code>000000000000.cfg</code> inside the ZIP maps each phone model to its firmware file —
        phones self-select the correct image. Assign a package to a tenant via{' '}
        <strong>Tenants → Edit Tenant → Firmware Package</strong>.
      </Alert>

      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Version</TableCell>
                <TableCell>Files</TableCell>
                <TableCell>Bootstrap cfg</TableCell>
                <TableCell>sip.ver</TableCell>
                <TableCell>Size</TableCell>
                <TableCell>Uploaded</TableCell>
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
              ) : (packages || []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    No firmware packages uploaded yet.
                  </TableCell>
                </TableRow>
              ) : (packages || []).map((pkg) => (
                <TableRow key={pkg.id} hover>
                  <TableCell>
                    <Typography variant="body2" fontWeight={600}>{pkg.name}</Typography>
                    {pkg.notes && (
                      <Typography variant="caption" color="text.secondary" display="block">
                        {pkg.notes}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell>
                    <Chip label={pkg.version} size="small" color="primary" variant="outlined" />
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2">{pkg.file_count} files</Typography>
                  </TableCell>
                  <TableCell>
                    {pkg.bootstrap_cfg_exists
                      ? <CheckCircleIcon color="success" fontSize="small" />
                      : <WarningAmberIcon color="warning" fontSize="small" />}
                  </TableCell>
                  <TableCell>
                    {pkg.sip_ver_exists
                      ? <CheckCircleIcon color="success" fontSize="small" />
                      : <WarningAmberIcon color="warning" fontSize="small" />}
                  </TableCell>
                  <TableCell>{formatBytes(pkg.zip_size)}</TableCell>
                  <TableCell>
                    <Typography variant="caption">
                      {format(new Date(pkg.created_at), 'MMM d, yyyy')}
                    </Typography>
                  </TableCell>
                  <TableCell align="right">
                    <Tooltip title="View extracted files">
                      <IconButton size="small" onClick={() => openFiles(pkg)}>
                        <FolderOpenIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                    <Tooltip title="Delete package">
                      <IconButton size="small" color="error" onClick={() => setDeleteTarget(pkg)}>
                        <DeleteIcon fontSize="small" />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      {/* Upload Dialog */}
      <Dialog open={uploadOpen} onClose={() => !uploading && setUploadOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Upload Firmware Package</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {uploadError && <Alert severity="error">{uploadError}</Alert>}
            <Alert severity="info" sx={{ py: 0.5 }}>
              Upload the official Poly firmware ZIP file. The server will extract{' '}
              <code>sip.ld</code>, <code>sip.ver</code>, and all <code>*.sip.ld</code> model images.
            </Alert>
            <TextField label="Package Name" value={uploadName} onChange={(e) => setUploadName(e.target.value)}
              required fullWidth placeholder="e.g. Poly UC Software 6.4.7" />
            <TextField label="Version" value={uploadVersion} onChange={(e) => setUploadVersion(e.target.value)}
              required fullWidth placeholder="e.g. 6.4.7" />
            <TextField label="Notes (optional)" value={uploadNotes} onChange={(e) => setUploadNotes(e.target.value)}
              fullWidth multiline rows={2} />
            <Box>
              <input ref={fileInputRef} type="file" accept=".zip" style={{ display: 'none' }}
                onChange={(e) => setUploadFile(e.target.files?.[0] || null)} />
              <Button variant="outlined" startIcon={<UploadFileIcon />} fullWidth
                onClick={() => fileInputRef.current?.click()}>
                {uploadFile ? uploadFile.name : 'Select firmware ZIP file'}
              </Button>
              {uploadFile && (
                <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5, display: 'block' }}>
                  {formatBytes(uploadFile.size)}
                </Typography>
              )}
            </Box>
            {uploading && (
              <Box>
                <LinearProgress variant={uploadProgress > 0 ? 'determinate' : 'indeterminate'} value={uploadProgress} />
                <Typography variant="caption" color="text.secondary">
                  {uploadProgress > 0 ? `Uploading & extracting… ${uploadProgress}%` : 'Processing…'}
                </Typography>
              </Box>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setUploadOpen(false)} disabled={uploading}>Cancel</Button>
          <Button variant="contained" onClick={handleUpload}
            disabled={uploading || !uploadFile || !uploadName || !uploadVersion}>
            {uploading ? 'Uploading…' : 'Upload & Extract'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Files Dialog */}
      <Dialog open={!!filesTarget} onClose={() => setFilesTarget(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Extracted Files — {filesTarget?.name}</DialogTitle>
        <DialogContent>
          {filesLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}>
              <CircularProgress size={28} />
            </Box>
          ) : filesList.length === 0 ? (
            <Alert severity="warning">No files found in this package directory.</Alert>
          ) : (
            <Box component="ul" sx={{ pl: 2, mt: 1 }}>
              {filesList.map((f) => (
                <li key={f}>
                  <Typography variant="body2" fontFamily="monospace">{f}</Typography>
                </li>
              ))}
            </Box>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setFilesTarget(null)}>Close</Button>
        </DialogActions>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Firmware Package"
        message={`Delete "${deleteTarget?.name} v${deleteTarget?.version}"? All extracted files will be permanently removed. Tenants currently using this package will lose firmware provisioning.`}
        confirmLabel="Delete"
        confirmColor="error"
        onConfirm={() => deleteMutation.mutate()}
        onCancel={() => setDeleteTarget(null)}
      />
    </Box>
  )
}
