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
  IconButton,
  Tooltip,
  Stack,
  Chip,
  CircularProgress,
  Alert,
  TextField,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Autocomplete,
} from '@mui/material'
import RefreshIcon from '@mui/icons-material/Refresh'
import LinkIcon from '@mui/icons-material/Link'
import LinkOffIcon from '@mui/icons-material/LinkOff'
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import apiClient from '../../api/client'
import { phonesApi } from '../../api/phones'
import type { Phone } from '../../types/phone'

interface ACSDevice {
  _id: string
  _lastInform?: string
  _registered?: string
  DeviceID?: {
    Manufacturer?: string
    ProductClass?: string
    SerialNumber?: string
    OUI?: string
  }
  InternetGatewayDevice?: {
    DeviceInfo?: {
      SoftwareVersion?: { _value?: string }
      HardwareVersion?: { _value?: string }
    }
    ManagementServer?: {
      ConnectionRequestURL?: { _value?: string }
    }
  }
  Device?: {
    DeviceInfo?: {
      SoftwareVersion?: { _value?: string }
      HardwareVersion?: { _value?: string }
    }
    ManagementServer?: {
      ConnectionRequestURL?: { _value?: string }
    }
  }
}

function extractMac(device: ACSDevice): string {
  const serial = device.DeviceID?.SerialNumber || ''
  const cleaned = serial.replace(/[:\-.]/g, '').toUpperCase()
  if (/^[0-9A-F]{12}$/.test(cleaned)) return cleaned
  return serial
}

function extractModel(device: ACSDevice): string {
  const productClass = device.DeviceID?.ProductClass || ''
  const match = productClass.match(/VVX[_-]?(\d{3})/i)
  if (match) return `VVX${match[1]}`
  return productClass || 'Unknown'
}

function extractSwVersion(device: ACSDevice): string {
  return (
    device.InternetGatewayDevice?.DeviceInfo?.SoftwareVersion?._value ||
    device.Device?.DeviceInfo?.SoftwareVersion?._value ||
    '—'
  )
}

function extractConnectionUrl(device: ACSDevice): string | undefined {
  return (
    device.InternetGatewayDevice?.ManagementServer?.ConnectionRequestURL?._value ||
    device.Device?.ManagementServer?.ConnectionRequestURL?._value
  )
}

export default function ACSDevicesPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [associateDevice, setAssociateDevice] = useState<ACSDevice | null>(null)
  const [selectedPhone, setSelectedPhone] = useState<Phone | null>(null)
  const [associateError, setAssociateError] = useState('')
  const [importingDevice, setImportingDevice] = useState<string | null>(null)

  const { data: devices, isLoading, isError, error, refetch } = useQuery<ACSDevice[]>({
    queryKey: ['acs-devices'],
    queryFn: async () => {
      const res = await apiClient.get('/acs/devices')
      return res.data as ACSDevice[]
    },
    retry: 1,
  })

  const { data: phonesData } = useQuery({
    queryKey: ['phones-all'],
    queryFn: () => phonesApi.list({ page_size: 500 }),
    enabled: !!associateDevice,
  })

  const associateMutation = useMutation({
    mutationFn: ({ phoneId, acsId }: { phoneId: string; acsId: string }) =>
      phonesApi.update(phoneId, { acs_device_id: acsId } as any),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['phones-all'] })
      queryClient.invalidateQueries({ queryKey: ['phones'] })
      setAssociateDevice(null)
      setSelectedPhone(null)
      setAssociateError('')
    },
    onError: (e: any) => {
      setAssociateError(e?.response?.data?.detail || e?.message || 'Association failed')
    },
  })

  const filtered = (devices || []).filter((d) => {
    if (!search) return true
    const mac = extractMac(d).toLowerCase()
    const model = extractModel(d).toLowerCase()
    const serial = (d.DeviceID?.SerialNumber || '').toLowerCase()
    const manufacturer = (d.DeviceID?.Manufacturer || '').toLowerCase()
    const q = search.toLowerCase()
    return mac.includes(q) || model.includes(q) || serial.includes(q) || manufacturer.includes(q)
  })

  // Build a set of already-associated ACS device IDs so we can show status
  const associatedAcsIds = new Set(
    (phonesData?.items || []).filter((p) => p.acs_device_id).map((p) => p.acs_device_id!)
  )

  const handleOpenAssociate = (device: ACSDevice) => {
    setAssociateDevice(device)
    setAssociateError('')
    // Pre-select phone if MAC matches
    const mac = extractMac(device)
    const match = (phonesData?.items || []).find((p) => p.mac_address === mac)
    setSelectedPhone(match || null)
  }

  const handleConfirmAssociate = () => {
    if (!selectedPhone || !associateDevice) return
    associateMutation.mutate({ phoneId: selectedPhone.id, acsId: associateDevice._id })
  }

  const handleImportFromACS = async (device: ACSDevice) => {
    setImportingDevice(device._id)
    const mac = extractMac(device)
    const model = extractModel(device)
    const qs = new URLSearchParams()
    if (mac) qs.set('mac', mac)
    if (model) qs.set('model', model)
    qs.set('acs_id', device._id)

    try {
      const res = await apiClient.get(`/acs/devices/${encodeURIComponent(device._id)}/params`)
      const p = res.data
      // SIP fields — password is intentionally excluded (TR-069 never exposes it)
      if (p.sip?.auth_user_name) qs.set('sip_user', p.sip.auth_user_name)
      if (p.sip?.user_agent_domain) qs.set('sip_domain', p.sip.user_agent_domain)
      else if (p.sip?.registrar_server) qs.set('sip_domain', p.sip.registrar_server)
      if (p.sip?.registrar_server) qs.set('sip_registrar', p.sip.registrar_server)
      if (p.sip?.proxy_server) qs.set('sip_proxy', p.sip.proxy_server)
      if (p.line?.caller_id_name) qs.set('display_name', p.line.caller_id_name)
      if (p.line?.directory_number) qs.set('extension', p.line.directory_number)
    } catch {
      // ACS params unavailable — navigate with just mac/model/acs_id pre-filled
    }

    navigate(`/phones/new?${qs.toString()}`)
    setImportingDevice(null)
  }

  const phones = phonesData?.items || []

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Box>
          <Typography variant="h5">ACS Discovered Devices</Typography>
          <Typography variant="body2" color="text.secondary">
            Phones that have connected to GenieACS via TR-069. Use the link icon to associate with a managed phone.
          </Typography>
        </Box>
        <Button variant="outlined" startIcon={<RefreshIcon />} onClick={() => refetch()}>
          Refresh
        </Button>
      </Stack>

      {isError && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Could not reach GenieACS. Make sure it is running. ({(error as any)?.response?.data?.detail || (error as any)?.message})
        </Alert>
      )}

      <Card>
        <Box sx={{ p: 2, borderBottom: '1px solid', borderColor: 'divider' }}>
          <TextField
            size="small"
            placeholder="Search by MAC, model, serial, or manufacturer..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            sx={{ width: 360 }}
          />
        </Box>

        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Serial / MAC</TableCell>
                <TableCell>Manufacturer</TableCell>
                <TableCell>Model</TableCell>
                <TableCell>Software Version</TableCell>
                <TableCell>Last Inform</TableCell>
                <TableCell>Status</TableCell>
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
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    {isError
                      ? 'GenieACS unavailable.'
                      : search
                      ? 'No devices match your search.'
                      : 'No devices discovered yet. Point a phone at the CWMP URL and it will appear here.'}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((device) => {
                  const mac = extractMac(device)
                  const model = extractModel(device)
                  const swVersion = extractSwVersion(device)
                  const connUrl = extractConnectionUrl(device)
                  const lastInform = device._lastInform
                    ? format(new Date(device._lastInform), 'MMM d, HH:mm')
                    : '—'
                  const isRecent = device._lastInform
                    ? Date.now() - new Date(device._lastInform).getTime() < 10 * 60 * 1000
                    : false
                  const isAssociated = associatedAcsIds.has(device._id)

                  return (
                    <TableRow key={device._id} hover>
                      <TableCell>
                        <Typography variant="caption" fontFamily="monospace">
                          {mac || device.DeviceID?.SerialNumber || device._id}
                        </Typography>
                      </TableCell>
                      <TableCell>{device.DeviceID?.Manufacturer || '—'}</TableCell>
                      <TableCell>
                        {model ? (
                          <Chip label={model} size="small" variant="outlined" />
                        ) : '—'}
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption">{swVersion}</Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption">{lastInform}</Typography>
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.5}>
                          <Chip
                            label={isRecent ? 'Online' : 'Seen'}
                            size="small"
                            color={isRecent ? 'success' : 'default'}
                          />
                          {isAssociated && (
                            <Chip label="Linked" size="small" color="info" />
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell align="right">
                        {!isAssociated && (
                          <Tooltip title="Import as new phone — pre-fills the Add Phone form with SIP config read from this device">
                            <span>
                              <IconButton
                                size="small"
                                color="success"
                                disabled={importingDevice === device._id}
                                onClick={() => handleImportFromACS(device)}
                              >
                                {importingDevice === device._id
                                  ? <CircularProgress size={16} />
                                  : <AddCircleOutlineIcon fontSize="small" />}
                              </IconButton>
                            </span>
                          </Tooltip>
                        )}
                        <Tooltip title={isAssociated ? 'Re-link to a different phone record' : 'Link to an existing phone record'}>
                          <IconButton
                            size="small"
                            color={isAssociated ? 'default' : 'primary'}
                            onClick={() => handleOpenAssociate(device)}
                          >
                            {isAssociated ? <LinkOffIcon fontSize="small" /> : <LinkIcon fontSize="small" />}
                          </IconButton>
                        </Tooltip>
                      </TableCell>
                    </TableRow>
                  )
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>

        {devices && (
          <Box sx={{ px: 2, py: 1, borderTop: '1px solid', borderColor: 'divider' }}>
            <Typography variant="caption" color="text.secondary">
              {filtered.length} device{filtered.length !== 1 ? 's' : ''} shown
              {search ? ` (filtered from ${devices.length})` : ''}
            </Typography>
          </Box>
        )}
      </Card>

      {/* Associate Dialog */}
      <Dialog
        open={!!associateDevice}
        onClose={() => { setAssociateDevice(null); setSelectedPhone(null); setAssociateError('') }}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle>Associate ACS Device with Phone</DialogTitle>
        <DialogContent sx={{ pt: 2 }}>
          {associateDevice && (
            <Box sx={{ mb: 2 }}>
              <Typography variant="body2" color="text.secondary" gutterBottom>
                ACS Device: <strong>{extractMac(associateDevice) || associateDevice._id}</strong>
                {' · '}{extractModel(associateDevice)}
                {' · '}{associateDevice.DeviceID?.Manufacturer}
              </Typography>
            </Box>
          )}
          <Autocomplete
            options={phones}
            getOptionLabel={(p) => `${p.mac_address} — ${p.display_name || p.sip_user || '(no name)'}`}
            value={selectedPhone}
            onChange={(_, val) => setSelectedPhone(val)}
            renderInput={(params) => (
              <TextField
                {...params}
                label="Select phone by MAC or name"
                size="small"
                autoFocus
              />
            )}
            renderOption={(props, p) => (
              <li {...props} key={p.id}>
                <Box>
                  <Typography variant="body2" fontFamily="monospace">{p.mac_address}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {p.display_name || p.sip_user || '—'} · {p.model}
                    {p.acs_device_id ? ' · already linked' : ''}
                  </Typography>
                </Box>
              </li>
            )}
          />
          {associateError && (
            <Alert severity="error" sx={{ mt: 2 }}>{associateError}</Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => { setAssociateDevice(null); setSelectedPhone(null); setAssociateError('') }}>
            Cancel
          </Button>
          <Button
            variant="contained"
            disabled={!selectedPhone || associateMutation.isPending}
            onClick={handleConfirmAssociate}
          >
            {associateMutation.isPending ? 'Linking…' : 'Link'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
