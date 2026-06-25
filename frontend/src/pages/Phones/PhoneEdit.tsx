import { useState, useEffect } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import {
  Box,
  Typography,
  Button,
  Card,
  CardContent,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Tab,
  Tabs,
  Stack,
  CircularProgress,
  Alert,
  InputAdornment,
  IconButton,
  Divider,
  Chip,
} from '@mui/material'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import SaveIcon from '@mui/icons-material/Save'
import VisibilityIcon from '@mui/icons-material/Visibility'
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import apiClient from '../../api/client'
import { phonesApi } from '../../api/phones'
import BLFEditor from '../../components/BLFEditor'
import XMLPreview from '../../components/XMLPreview'
import { useAppDispatch, useAppSelector } from '../../store'
import { showNotification } from '../../store/uiSlice'
import type { Phone, PhoneModel, PhoneStatus, BLFEntry, SpeedDial, SoftKey } from '../../types/phone'

const PHONE_MODELS: PhoneModel[] = ['VVX250', 'VVX350', 'VVX410', 'VVX450', 'VVX501', 'VVX601']
const PHONE_STATUSES: PhoneStatus[] = [
  'Discovered',
  'Staged',
  'Assigned',
  'Provisioned',
  'Deployed',
  'Retired',
]
const SIP_TRANSPORTS = ['UDP', 'TCP', 'TLS']
const TIMEZONES = [
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Phoenix',
  'America/Anchorage',
  'Pacific/Honolulu',
  'Europe/London',
  'Europe/Paris',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Asia/Shanghai',
  'Australia/Sydney',
]

interface TabPanelProps {
  children?: React.ReactNode
  index: number
  value: number
}

function TabPanel({ children, index, value }: TabPanelProps) {
  return (
    <div hidden={value !== index} role="tabpanel">
      {value === index && <Box sx={{ pt: 3 }}>{children}</Box>}
    </div>
  )
}

function ACSParamTab({ phone, acsParams, acsParamsLoading, summonMutation, rebootMutation, onRefreshAllParams }: {
  phone: any
  acsParams: any
  acsParamsLoading: boolean
  summonMutation: any
  rebootMutation: any
  onRefreshAllParams: () => Promise<Array<{ path: string; value: unknown; type: string }>>
}) {
  const [paramSearch, setParamSearch] = useState('')
  const [allParams, setAllParams] = useState<Array<{ path: string; value: unknown; type: string }> | null>(null)
  const [loadingAll, setLoadingAll] = useState(false)
  const [allParamsError, setAllParamsError] = useState('')

  const loadAll = async () => {
    setLoadingAll(true)
    setAllParamsError('')
    try {
      const params = await onRefreshAllParams()
      setAllParams(params)
    } catch (e: any) {
      setAllParamsError(e?.response?.data?.detail || e?.message || 'Failed to load parameters')
    } finally {
      setLoadingAll(false)
    }
  }

  const filteredParams = (allParams || []).filter(
    (p) => !paramSearch || p.path.toLowerCase().includes(paramSearch.toLowerCase()) ||
      String(p.value ?? '').toLowerCase().includes(paramSearch.toLowerCase())
  )

  return (
    <Stack spacing={3}>
      <Stack direction="row" alignItems="center" spacing={1}>
        <Typography variant="subtitle2" color="text.secondary">ACS Device ID:</Typography>
        <Typography variant="body2" fontFamily="monospace">{phone.acs_device_id}</Typography>
      </Stack>

      <Stack direction="row" spacing={2}>
        <Button variant="contained" size="small"
          disabled={summonMutation.isPending}
          onClick={() => summonMutation.mutate()}
          startIcon={summonMutation.isPending ? <CircularProgress size={16} /> : undefined}>
          Summon
        </Button>
        <Button variant="outlined" size="small" color="warning"
          disabled={rebootMutation.isPending}
          onClick={() => rebootMutation.mutate()}
          startIcon={rebootMutation.isPending ? <CircularProgress size={16} /> : undefined}>
          Reboot
        </Button>
        <Button variant="outlined" size="small"
          disabled={loadingAll}
          onClick={loadAll}
          startIcon={loadingAll ? <CircularProgress size={16} /> : undefined}>
          {allParams ? 'Refresh All Parameters' : 'Load All Parameters'}
        </Button>
      </Stack>

      {acsParamsLoading ? (
        <CircularProgress size={24} />
      ) : acsParams ? (
        <Box>
          <Typography variant="subtitle2" gutterBottom>Device Info (from last Inform)</Typography>
          <Stack spacing={0.5}>
            {([
              ['Manufacturer', acsParams.manufacturer],
              ['Model', acsParams.product_class],
              ['Serial', acsParams.serial_number],
              ['Software Version', acsParams.software_version],
              ['Hardware Version', acsParams.hardware_version],
              ['Uptime', acsParams.uptime_seconds != null
                ? `${Math.floor(acsParams.uptime_seconds / 3600)}h ${Math.floor((acsParams.uptime_seconds % 3600) / 60)}m`
                : null],
              ['Last Inform', acsParams.last_inform ? format(new Date(acsParams.last_inform), 'PPpp') : null],
              ['Connection Request URL', acsParams.connection_request_url],
              ['Periodic Inform', acsParams.periodic_inform_enabled != null
                ? `${acsParams.periodic_inform_enabled ? 'On' : 'Off'} (${acsParams.periodic_inform_interval}s)`
                : null],
            ] as [string, string | null][]).map(([label, value]) => (
              <Stack key={label} direction="row" spacing={2}>
                <Typography variant="body2" color="text.secondary" sx={{ minWidth: 160 }}>{label}:</Typography>
                <Typography variant="body2" fontFamily={label.includes('URL') ? 'monospace' : undefined}>{value || '—'}</Typography>
              </Stack>
            ))}
          </Stack>
        </Box>
      ) : (
        <Alert severity="info">
          No parameter data received yet — use "Load All Parameters" below to walk the full TR-069 tree,
          or wait for the phone's next periodic inform.
        </Alert>
      )}

      <Divider />

      {allParamsError && <Alert severity="error">{allParamsError}</Alert>}

      {allParams !== null && (
        <Box>
          <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 1 }}>
            <Typography variant="subtitle2">
              All TR-069 Parameters ({filteredParams.length}{paramSearch ? ` of ${allParams.length}` : ''})
            </Typography>
            <TextField
              size="small"
              placeholder="Filter parameters…"
              value={paramSearch}
              onChange={(e) => setParamSearch(e.target.value)}
              sx={{ width: 280 }}
            />
          </Stack>
          <Box sx={{ maxHeight: 500, overflow: 'auto', border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
              <thead>
                <tr style={{ position: 'sticky', top: 0, background: 'var(--mui-palette-background-paper, #fff)', zIndex: 1 }}>
                  <th style={{ textAlign: 'left', padding: '6px 12px', borderBottom: '1px solid #ddd', width: '65%' }}>Parameter Path</th>
                  <th style={{ textAlign: 'left', padding: '6px 12px', borderBottom: '1px solid #ddd' }}>Value</th>
                </tr>
              </thead>
              <tbody>
                {filteredParams.map((p, i) => (
                  <tr key={p.path} style={{ background: i % 2 === 0 ? 'transparent' : 'rgba(0,0,0,0.02)' }}>
                    <td style={{ padding: '4px 12px', fontFamily: 'monospace', color: '#555', wordBreak: 'break-all' }}>
                      {p.path}
                    </td>
                    <td style={{ padding: '4px 12px', wordBreak: 'break-all' }}>
                      {p.value != null && p.value !== '' ? String(p.value) : <span style={{ color: '#aaa' }}>—</span>}
                    </td>
                  </tr>
                ))}
                {filteredParams.length === 0 && (
                  <tr>
                    <td colSpan={2} style={{ padding: '16px 12px', color: '#aaa', textAlign: 'center' }}>
                      {paramSearch ? 'No parameters match your filter.' : 'No parameters found.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Box>
        </Box>
      )}
    </Stack>
  )
}

export default function PhoneEdit() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const isNew = !id || id === 'new'
  const authUser = useAppSelector((state: any) => state.auth?.user)
  const isGlobalAdmin = authUser?.role === 'GLOBAL_ADMIN'
  const [selectedTenantId, setSelectedTenantId] = useState<string>('')

  const { data: tenantsData } = useQuery({
    queryKey: ['tenants-for-phone'],
    queryFn: async () => {
      const res = await import('../../api/client').then(m => m.default.get('/tenants'))
      return (res.data.items ?? res.data) as Array<{ id: string; name: string }>
    },
  })

  const { data: firmwareList } = useQuery({
    queryKey: ['firmware-packages'],
    queryFn: async () => {
      const res = await import('../../api/client').then(m => m.default.get('/firmware-packages'))
      return res.data as Array<{ id: string; name: string; version: string }>
    },
  })

  const [tab, setTab] = useState(0)
  const [showSipPassword, setShowSipPassword] = useState(false)

  // Form state — pre-fill from URL params when coming from ACS import or discovery
  const acsImport = searchParams.get('acs_id') !== null  // true when navigated from ACS import
  const [form, setForm] = useState<Partial<Phone> & { sip_password: string }>({
    mac_address: searchParams.get('mac') || '',
    model: (searchParams.get('model') as PhoneModel) || 'VVX350',
    display_name: searchParams.get('display_name') || '',
    extension: searchParams.get('extension') || '',
    sip_user: searchParams.get('sip_user') || '',
    sip_password: '',
    sip_domain: searchParams.get('sip_domain') || '',
    sip_proxy: searchParams.get('sip_proxy') || '',
    sip_registrar: searchParams.get('sip_registrar') || '',
    sip_port: 5060,
    sip_transport: 'UDP',
    timezone: 'America/New_York',
    status: acsImport ? 'Deployed' : 'Discovered',
    notes: '',
    acs_device_id: searchParams.get('acs_id') || '',
  })

  const [blfEntries, setBlfEntries] = useState<Partial<BLFEntry>[]>([])
  const [speedDials, setSpeedDials] = useState<Partial<SpeedDial>[]>([])
  const [softKeyEntries, setSoftKeyEntries] = useState<Partial<SoftKey>[]>([])
  const [configOverrides, setConfigOverrides] = useState<Record<string, string | number>>({})

  const getCfg = (key: string): string =>
    configOverrides[key] !== undefined ? String(configOverrides[key]) : ''

  const setCfg = (key: string, value: string | number | null) =>
    setConfigOverrides((prev) => {
      if (value === '' || value === null) {
        const next = { ...prev }
        delete next[key]
        return next
      }
      return { ...prev, [key]: value }
    })

  // Load existing phone
  const { data: phone, isLoading: phoneLoading } = useQuery({
    queryKey: ['phones', id],
    queryFn: () => phonesApi.get(id!),
    enabled: !isNew,
  })

  // Pre-populate tenant selector when editing an existing phone
  useEffect(() => {
    if (phone?.tenant_id && !isNew) {
      setSelectedTenantId(phone.tenant_id)
    }
  }, [phone?.tenant_id, isNew])

  // Auto-select first tenant when creating a new phone as GlobalAdmin
  useEffect(() => {
    if (isNew && isGlobalAdmin && tenantsData && tenantsData.length > 0 && !selectedTenantId) {
      setSelectedTenantId(tenantsData[0].id)
    }
  }, [tenantsData, isNew, isGlobalAdmin])

  const { data: templatesData } = useQuery({
    queryKey: ['templates-for-phone'],
    queryFn: async () => {
      const res = await import('../../api/client').then(m => m.default.get('/templates'))
      return (res.data.items ?? res.data) as Array<{ id: string; name: string; config_data: Record<string, unknown> }>
    },
  })

  const { data: blfData, isLoading: blfLoading } = useQuery({
    queryKey: ['phones', id, 'blf'],
    queryFn: () => phonesApi.getBLF(id!),
    enabled: !isNew,
  })

  const { data: speedDialData, isLoading: speedDialLoading } = useQuery({
    queryKey: ['phones', id, 'speed-dials'],
    queryFn: () => phonesApi.getSpeedDials(id!),
    enabled: !isNew,
  })

  const { data: softKeyData } = useQuery({
    queryKey: ['phones', id, 'soft-keys'],
    queryFn: async () => {
      const res = await apiClient.get(`/phones/${id}/soft-keys`)
      return res.data as SoftKey[]
    },
    enabled: !isNew,
  })

  const { data: acsParams, isLoading: acsParamsLoading } = useQuery({
    queryKey: ['phones', id, 'acs-params'],
    queryFn: async () => {
      if (!phone?.acs_device_id) return null
      const res = await import('../../api/client').then(m =>
        m.default.get(`/acs/devices/${encodeURIComponent(phone.acs_device_id!)}/params`)
      )
      return res.data
    },
    enabled: !isNew && !!phone?.acs_device_id && tab === 11,
    retry: false,
  })

  const summonMutation = useMutation({
    mutationFn: async () => {
      const apiClient = await import('../../api/client').then(m => m.default)
      return apiClient.post(`/acs/devices/${encodeURIComponent(phone!.acs_device_id!)}/summon`)
    },
    onSuccess: () => {
      dispatch(showNotification({ message: 'Connection Request sent — phone is opening a new TR-069 session.', severity: 'success' }))
    },
    onError: (err: any) => {
      dispatch(showNotification({
        message: err.response?.data?.detail || 'Summon failed.',
        severity: 'error',
      }))
    },
  })

  const rebootMutation = useMutation({
    mutationFn: async () => {
      const apiClient = await import('../../api/client').then(m => m.default)
      return apiClient.post(`/acs/devices/${encodeURIComponent(phone!.acs_device_id!)}/reboot`)
    },
    onSuccess: () => {
      dispatch(showNotification({ message: 'Reboot task queued — phone will restart on next TR-069 session.', severity: 'success' }))
    },
    onError: (err: any) => {
      dispatch(showNotification({
        message: err.response?.data?.detail || 'Reboot failed.',
        severity: 'error',
      }))
    },
  })

  const { data: revisionsData } = useQuery({
    queryKey: ['phones', id, 'revisions'],
    queryFn: () => phonesApi.getRevisions(id!),
    enabled: !isNew,
  })

  const { data: previewData } = useQuery({
    queryKey: ['phones', id, 'config-preview'],
    queryFn: () => phonesApi.previewConfig(id!),
    enabled: !isNew && tab === 10,
  })

  useEffect(() => {
    if (phone) {
      setForm({
        ...phone,
        sip_password: '',
      })
      if (phone.config_overrides) {
        setConfigOverrides(phone.config_overrides as Record<string, string | number>)
      }
    }
  }, [phone])

  useEffect(() => {
    if (blfData) setBlfEntries(blfData)
  }, [blfData])

  useEffect(() => {
    if (speedDialData) setSpeedDials(speedDialData)
  }, [speedDialData])

  useEffect(() => {
    if (softKeyData) setSoftKeyEntries(softKeyData)
  }, [softKeyData])

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (isNew) {
        const tenantId = isGlobalAdmin
          ? selectedTenantId || tenantsData?.[0]?.id
          : authUser?.tenant_id
        if (!tenantId) throw new Error('No tenant selected. Please select a tenant first.')
        return phonesApi.create({
          ...form,
          tenant_id: tenantId,
          config_overrides: Object.keys(configOverrides).length > 0 ? configOverrides : undefined,
        } as Partial<Phone> & { sip_password: string; tenant_id?: string })
      }
      // For existing phones, allow GlobalAdmin to reassign tenant
      const updatePayload: Partial<Phone> & { sip_password: string; tenant_id?: string } = {
        ...form,
        config_overrides: Object.keys(configOverrides).length > 0 ? configOverrides : null,
      }
      if (isGlobalAdmin && selectedTenantId && selectedTenantId !== phone?.tenant_id) {
        updatePayload.tenant_id = selectedTenantId
      }
      return phonesApi.update(id!, updatePayload)
    },
    onSuccess: (saved) => {
      queryClient.invalidateQueries({ queryKey: ['phones'] })
      dispatch(showNotification({ message: `Phone ${isNew ? 'created' : 'updated'} successfully.`, severity: 'success' }))
      if (isNew) {
        navigate(`/phones/${saved.id}/edit`)
      }
    },
    onError: (err: any) => {
      dispatch(
        showNotification({
          message: err.response?.data?.detail || err.message || 'Failed to save phone.',
          severity: 'error',
        }),
      )
    },
  })

  const saveBlfMutation = useMutation({
    mutationFn: (entries?: Partial<BLFEntry>[]) => phonesApi.updateBLF(id!, (entries ?? blfEntries) as BLFEntry[]),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['phones', id, 'blf'] })
      dispatch(showNotification({ message: 'BLF keys saved.', severity: 'success' }))
    },
    onError: (err: any) => {
      dispatch(
        showNotification({
          message: err.response?.data?.detail || 'Failed to save BLF keys.',
          severity: 'error',
        }),
      )
    },
  })

  const saveSpeedDialMutation = useMutation({
    mutationFn: () => phonesApi.updateSpeedDials(id!, speedDials as SpeedDial[]),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['phones', id, 'speed-dials'] })
      dispatch(showNotification({ message: 'Speed dials saved.', severity: 'success' }))
    },
    onError: (err: any) => {
      dispatch(
        showNotification({
          message: err.response?.data?.detail || 'Failed to save speed dials.',
          severity: 'error',
        }),
      )
    },
  })

  const saveSoftKeysMutation = useMutation({
    mutationFn: (keys?: Partial<SoftKey>[]) =>
      apiClient.put(`/phones/${id}/soft-keys`, {
        soft_keys: (keys ?? softKeyEntries).map((sk) => ({
          slot_index: sk.slot_index ?? 0,
          phone_state: sk.phone_state ?? 'onhook',
          label: sk.label || '',
          action: sk.action || '',
          enabled: sk.enabled !== false,
        })),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['phones', id, 'soft-keys'] })
      dispatch(showNotification({ message: 'Soft keys saved.', severity: 'success' }))
    },
    onError: (err: any) => {
      dispatch(
        showNotification({
          message: err.response?.data?.detail || 'Failed to save soft keys.',
          severity: 'error',
        }),
      )
    },
  })

  const setField = (field: string, value: unknown) => {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  const handleTemplateChange = (templateId: string) => {
    if (!templateId) {
      setField('template_id', null)
      return
    }
    const tmpl = (templatesData || []).find((t) => t.id === templateId)
    const cd = tmpl?.config_data ?? {}
    // Fill SIP fields from template's SIP profile — only overwrite if the field is blank
    setForm((prev) => ({
      ...prev,
      template_id: templateId,
      sip_domain: prev.sip_domain || (cd.sip_domain ? String(cd.sip_domain) : ''),
      sip_proxy: prev.sip_proxy || (cd.default_proxy ? String(cd.default_proxy) : ''),
      sip_registrar: prev.sip_registrar || (cd.default_registrar ? String(cd.default_registrar) : ''),
      sip_port: prev.sip_port || (cd.sip_port ? Number(cd.sip_port) : 5060),
      sip_transport: prev.sip_transport || (cd.sip_transport ? String(cd.sip_transport) : 'UDP'),
    }))
  }

  const handleSave = () => {
    if (isNew && !form.sip_password) {
      dispatch(showNotification({ message: 'SIP password is required.', severity: 'error' }))
      setTab(1) // switch to SIP Settings tab
      return
    }
    if (isNew && !form.mac_address) {
      dispatch(showNotification({ message: 'MAC address is required.', severity: 'error' }))
      setTab(0)
      return
    }
    saveMutation.mutate()
  }

  const addSpeedDial = () => {
    setSpeedDials((prev) => [
      ...prev,
      { position: prev.length + 1, label: '', number: '' },
    ])
  }

  const removeSpeedDial = (idx: number) => {
    setSpeedDials((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((sd, i) => ({ ...sd, position: i + 1 })),
    )
  }

  const updateSpeedDial = (idx: number, field: string, value: string) => {
    setSpeedDials((prev) =>
      prev.map((sd, i) => (i === idx ? { ...sd, [field]: value } : sd)),
    )
  }

  const handleRevisionSelect = async (rev: number): Promise<string> => {
    const data = await phonesApi.getRevision(id!, rev)
    return data.xml_content
  }

  if (!isNew && phoneLoading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', mt: 8 }}>
        <CircularProgress />
      </Box>
    )
  }

  const acsDevice = (phone as any)?.acs_device

  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={2} sx={{ mb: 3 }}>
        <IconButton onClick={() => navigate('/phones')}>
          <ArrowBackIcon />
        </IconButton>
        <Typography variant="h5" sx={{ flex: 1 }}>
          {isNew ? 'Add Phone' : `Edit Phone — ${phone?.mac_address || ''}`}
        </Typography>
        <Button
          variant="contained"
          startIcon={
            saveMutation.isPending ? <CircularProgress size={18} color="inherit" /> : <SaveIcon />
          }
          onClick={handleSave}
          disabled={saveMutation.isPending}
        >
          Save
        </Button>
      </Stack>

      {saveMutation.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {(saveMutation.error as any)?.response?.data?.detail || (saveMutation.error as any)?.message || 'Save failed.'}
        </Alert>
      )}

      {isNew && acsImport && (
        <Alert severity="info" sx={{ mb: 2 }}>
          SIP config pre-filled from ACS device. Enter the SIP password to complete — the phone will
          keep its current settings once OpenPolyConf starts provisioning it.
        </Alert>
      )}

      <Card>
        <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" scrollButtons="auto">
            <Tab label="Basic Info" />
            <Tab label="SIP Settings" />
            <Tab label="Audio & Codecs" />
            <Tab label="Features" />
            <Tab label="Network & QoS" />
            <Tab label="Security" />
            <Tab label="BLF Keys" disabled={isNew} />
            <Tab label="Speed Dials" disabled={isNew} />
            <Tab label="Soft Keys" disabled={isNew} />
            <Tab label="Directory" disabled={isNew} />
            <Tab label="Config / History" disabled={isNew} />
            <Tab label="ACS Status" disabled={isNew} />
          </Tabs>
        </Box>

        <CardContent>
          {/* Tab 0 — Basic Info */}
          <TabPanel value={tab} index={0}>
            <Stack spacing={3}>
              {isGlobalAdmin ? (
                <FormControl fullWidth required={isNew}>
                  <InputLabel>Tenant</InputLabel>
                  <Select
                    value={selectedTenantId}
                    label="Tenant"
                    onChange={(e) => setSelectedTenantId(e.target.value)}
                  >
                    {(tenantsData || []).map((t) => (
                      <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>
                    ))}
                  </Select>
                </FormControl>
              ) : (
                <TextField
                  label="Tenant"
                  value={tenantsData?.[0]?.name || 'Loading...'}
                  InputProps={{ readOnly: true }}
                  fullWidth
                  helperText="Phones are automatically assigned to your tenant"
                />
              )}
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="MAC Address"
                  value={form.mac_address || ''}
                  onChange={(e) => setField('mac_address', e.target.value.toUpperCase())}
                  required
                  inputProps={{ maxLength: 17 }}
                  helperText="Format: AA:BB:CC:DD:EE:FF"
                  sx={{ flex: 1 }}
                />
                <FormControl sx={{ flex: 1 }}>
                  <InputLabel>Model</InputLabel>
                  <Select
                    value={form.model || 'VVX350'}
                    label="Model"
                    onChange={(e) => setField('model', e.target.value)}
                  >
                    {PHONE_MODELS.map((m) => (
                      <MenuItem key={m} value={m}>
                        {m}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Stack>

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="Display Name"
                  value={form.display_name || ''}
                  onChange={(e) => setField('display_name', e.target.value)}
                  sx={{ flex: 1 }}
                />
                <TextField
                  label="Extension"
                  value={form.extension || ''}
                  onChange={(e) => setField('extension', e.target.value)}
                  sx={{ flex: 1 }}
                />
              </Stack>

              <FormControl sx={{ maxWidth: 300 }}>
                <InputLabel>Status</InputLabel>
                <Select
                  value={form.status || 'Discovered'}
                  label="Status"
                  onChange={(e) => setField('status', e.target.value)}
                >
                  {PHONE_STATUSES.map((s) => (
                    <MenuItem key={s} value={s}>
                      {s}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <FormControl fullWidth>
                <InputLabel>Template</InputLabel>
                <Select
                  value={form.template_id || ''}
                  label="Template"
                  onChange={(e) => handleTemplateChange(e.target.value)}
                >
                  <MenuItem value="">— None —</MenuItem>
                  {(templatesData || []).map((t) => (
                    <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>
                  ))}
                </Select>
              </FormControl>

              <FormControl fullWidth>
                <InputLabel>Firmware Package</InputLabel>
                <Select
                  value={(form as any).firmware_package_id || ''}
                  label="Firmware Package"
                  onChange={(e) => setField('firmware_package_id' as any, e.target.value || null)}
                >
                  <MenuItem value="">— None (use tenant's firmware package) —</MenuItem>
                  {(firmwareList || []).map((fw) => (
                    <MenuItem key={fw.id} value={fw.id}>{fw.name} — v{fw.version}</MenuItem>
                  ))}
                </Select>
              </FormControl>

              <TextField
                label="Notes"
                value={form.notes || ''}
                onChange={(e) => setField('notes', e.target.value)}
                multiline
                rows={4}
                fullWidth
              />

              {!isNew && phone && (
                <Box>
                  <Divider sx={{ my: 1 }} />
                  <Stack direction="row" spacing={3} flexWrap="wrap" useFlexGap>
                    <Typography variant="caption" color="text.secondary">
                      <b>ID:</b> {phone.id}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      <b>Provision count:</b> {phone.provision_count}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      <b>Created:</b> {format(new Date(phone.created_at), 'PPpp')}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      <b>Updated:</b> {format(new Date(phone.updated_at), 'PPpp')}
                    </Typography>
                  </Stack>
                </Box>
              )}
            </Stack>
          </TabPanel>

          {/* Tab 1 — SIP Settings */}
          <TabPanel value={tab} index={1}>
            <Stack spacing={3}>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="SIP Username"
                  value={form.sip_user || ''}
                  onChange={(e) => setField('sip_user', e.target.value)}
                  sx={{ flex: 1 }}
                />
                <TextField
                  label={isNew ? 'SIP Password (required)' : 'SIP Password (leave blank to keep)'}
                  type={showSipPassword ? 'text' : 'password'}
                  value={form.sip_password || ''}
                  onChange={(e) => setField('sip_password', e.target.value)}
                  required={isNew}
                  sx={{ flex: 1 }}
                  InputProps={{
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          onClick={() => setShowSipPassword(!showSipPassword)}
                          edge="end"
                        >
                          {showSipPassword ? <VisibilityOffIcon /> : <VisibilityIcon />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  }}
                />
              </Stack>

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="SIP Domain"
                  value={form.sip_domain || ''}
                  onChange={(e) => setField('sip_domain', e.target.value)}
                  sx={{ flex: 1 }}
                />
                <TextField
                  label="SIP Proxy"
                  value={form.sip_proxy || ''}
                  onChange={(e) => setField('sip_proxy', e.target.value)}
                  sx={{ flex: 1 }}
                />
              </Stack>

              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <TextField
                  label="SIP Registrar"
                  value={form.sip_registrar || ''}
                  onChange={(e) => setField('sip_registrar', e.target.value)}
                  sx={{ flex: 1 }}
                />
                <TextField
                  label="SIP Port"
                  type="number"
                  value={form.sip_port || 5060}
                  onChange={(e) => setField('sip_port', Number(e.target.value))}
                  inputProps={{ min: 1, max: 65535 }}
                  sx={{ width: 150 }}
                />
                <FormControl sx={{ minWidth: 140 }}>
                  <InputLabel>Transport</InputLabel>
                  <Select
                    value={form.sip_transport || 'UDP'}
                    label="Transport"
                    onChange={(e) => setField('sip_transport', e.target.value)}
                  >
                    {SIP_TRANSPORTS.map((t) => (
                      <MenuItem key={t} value={t}>
                        {t}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Stack>

              <FormControl sx={{ maxWidth: 320 }}>
                <InputLabel>Timezone</InputLabel>
                <Select
                  value={form.timezone || 'America/New_York'}
                  label="Timezone"
                  onChange={(e) => setField('timezone', e.target.value)}
                >
                  {TIMEZONES.map((tz) => (
                    <MenuItem key={tz} value={tz}>
                      {tz}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>

              <Divider />
              <Typography variant="subtitle2" color="text.secondary">Advanced SIP (per-phone overrides)</Typography>
              <Alert severity="info" icon={false} sx={{ py: 0 }}>
                Leave blank to use the template default.
              </Alert>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField label="Voicemail Number" value={getCfg('voicemail_number')} onChange={(e) => setCfg('voicemail_number', e.target.value || null)} helperText="Default: *98" sx={{ width: 180 }} />
                <TextField label="Ring Type" type="number" value={getCfg('ring_type')} onChange={(e) => setCfg('ring_type', e.target.value === '' ? null : Number(e.target.value))} helperText="1–24, Default: 2" inputProps={{ min: 1, max: 24 }} sx={{ width: 150 }} />
                <TextField label="Calls/Line Key" type="number" value={getCfg('calls_per_line_key')} onChange={(e) => setCfg('calls_per_line_key', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 4" inputProps={{ min: 1, max: 8 }} sx={{ width: 150 }} />
                <TextField label="Reg Expires (sec)" type="number" value={getCfg('reg_expires')} onChange={(e) => setCfg('reg_expires', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 120" sx={{ width: 170 }} />
              </Stack>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField label="Outbound Proxy" value={getCfg('outbound_proxy')} onChange={(e) => setCfg('outbound_proxy', e.target.value || null)} helperText="Extra proxy addr (blank = none)" sx={{ width: 280 }} />
                <TextField label="Proxy Port" type="number" value={getCfg('outbound_proxy_port')} onChange={(e) => setCfg('outbound_proxy_port', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 5060" sx={{ width: 150 }} />
                <TextField label="Failover Timeout" type="number" value={getCfg('failover_timeout')} onChange={(e) => setCfg('failover_timeout', e.target.value === '' ? null : Number(e.target.value))} helperText="Seconds, Default: 120" sx={{ width: 180 }} />
              </Stack>
              <Divider />
              <Typography variant="subtitle2" color="text.secondary">DTMF</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <FormControl sx={{ width: 220 }}>
                  <InputLabel>RFC 2833 DTMF</InputLabel>
                  <Select value={getCfg('dtmf_rfc2833')} label="RFC 2833 DTMF" onChange={(e) => setCfg('dtmf_rfc2833', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Out-of-band</MenuItem>
                    <MenuItem value="2">2 — Both in-band and OOB</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="DTMF Payload Type" type="number" value={getCfg('dtmf_payload')} onChange={(e) => setCfg('dtmf_payload', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 101" inputProps={{ min: 96, max: 127 }} sx={{ width: 180 }} />
              </Stack>
              <Divider />
              <Typography variant="subtitle2" color="text.secondary">Call Control</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <FormControl sx={{ width: 210 }}>
                  <InputLabel>Call Waiting</InputLabel>
                  <Select value={getCfg('call_waiting')} label="Call Waiting" onChange={(e) => setCfg('call_waiting', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 210 }}>
                  <InputLabel>Call Waiting Ring</InputLabel>
                  <Select value={getCfg('call_waiting_ring')} label="Call Waiting Ring" onChange={(e) => setCfg('call_waiting_ring', e.target.value || null)}>
                    <MenuItem value="">— default (beep) —</MenuItem>
                    <MenuItem value="beep">beep</MenuItem>
                    <MenuItem value="ring">ring</MenuItem>
                    <MenuItem value="silent">silent</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 230 }}>
                  <InputLabel>Server DND Sync</InputLabel>
                  <Select value={getCfg('server_dnd')} label="Server DND Sync" onChange={(e) => setCfg('server_dnd', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (0 = local) —</MenuItem>
                    <MenuItem value="1">1 — Sync with call server</MenuItem>
                    <MenuItem value="0">0 — Local only</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 230 }}>
                  <InputLabel>Server CF Sync</InputLabel>
                  <Select value={getCfg('server_cf')} label="Server CF Sync" onChange={(e) => setCfg('server_cf', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (0 = local) —</MenuItem>
                    <MenuItem value="1">1 — Sync with call server</MenuItem>
                    <MenuItem value="0">0 — Local only</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Divider />
              <Typography variant="subtitle2" color="text.secondary">Call Park / Hold / MOH</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField label="Park Star Code" value={getCfg('park_string')} onChange={(e) => setCfg('park_string', e.target.value || null)} helperText="e.g. *68" sx={{ width: 150 }} />
                <TextField label="Park Retrieve Code" value={getCfg('park_retrieve_string')} onChange={(e) => setCfg('park_retrieve_string', e.target.value || null)} helperText="e.g. *88" sx={{ width: 170 }} />
                <TextField label="Last Call Return" value={getCfg('lcr_string')} onChange={(e) => setCfg('lcr_string', e.target.value || null)} helperText="e.g. *69" sx={{ width: 150 }} />
                <TextField label="Music On Hold URI" value={getCfg('moh_uri')} onChange={(e) => setCfg('moh_uri', e.target.value || null)} helperText="sip:moh@server" sx={{ width: 260 }} />
              </Stack>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Hold Reminder</InputLabel>
                  <Select value={getCfg('hold_reminder')} label="Hold Reminder" onChange={(e) => setCfg('hold_reminder', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="Reminder Period (sec)" type="number" value={getCfg('hold_reminder_period')} onChange={(e) => setCfg('hold_reminder_period', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 60" sx={{ width: 180 }} />
                <TextField label="Reminder Start Delay" type="number" value={getCfg('hold_reminder_delay')} onChange={(e) => setCfg('hold_reminder_delay', e.target.value === '' ? null : Number(e.target.value))} helperText="Seconds, Default: 90" sx={{ width: 180 }} />
              </Stack>
            </Stack>
          </TabPanel>

          {/* Tab 2 — Audio & Codecs */}
          <TabPanel value={tab} index={2}>
            <Stack spacing={3}>
              <Alert severity="info" icon={false}>
                Codec priority: 1 = highest, 2 = second, 0 = disabled. Leave blank to use template default.
              </Alert>
              <Typography variant="subtitle2">Codec Priorities</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                {([
                  { key: 'codec_g711u', label: 'G.711 μ-law', def: 1 },
                  { key: 'codec_g711a', label: 'G.711 A-law', def: 2 },
                  { key: 'codec_g722', label: 'G.722 HD', def: 0 },
                  { key: 'codec_g729', label: 'G.729AB', def: 0 },
                  { key: 'codec_g7221_32', label: 'G.722.1 32k', def: 0 },
                  { key: 'codec_g7221c_48', label: 'G.722.1C 48k', def: 0 },
                  { key: 'codec_siren14', label: 'Siren14 48k', def: 0 },
                  { key: 'codec_siren22', label: 'Siren22 64k', def: 0 },
                ] as { key: string; label: string; def: number }[]).map(({ key, label, def }) => (
                  <TextField key={key} label={label} type="number" value={getCfg(key)}
                    onChange={(e) => setCfg(key, e.target.value === '' ? null : Number(e.target.value))}
                    helperText={`Default: ${def}`} inputProps={{ min: 0, max: 9 }} sx={{ width: 155 }} />
                ))}
              </Stack>
              <Divider />
              <Typography variant="subtitle2">Extended Codecs (0 = disabled)</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                {([
                  { key: 'codec_g719_32', label: 'G.719 32k' },
                  { key: 'codec_g719_48', label: 'G.719 48k' },
                  { key: 'codec_g719_64', label: 'G.719 64k' },
                  { key: 'codec_ilbc_13', label: 'iLBC 13.33k' },
                  { key: 'codec_ilbc_15', label: 'iLBC 15.2k' },
                  { key: 'codec_siren7_16', label: 'Siren7 16k' },
                  { key: 'codec_siren7_24', label: 'Siren7 24k' },
                  { key: 'codec_siren7_32', label: 'Siren7 32k' },
                  { key: 'codec_silk_8', label: 'SILK 8k' },
                  { key: 'codec_silk_12', label: 'SILK 12k' },
                  { key: 'codec_silk_16', label: 'SILK 16k' },
                  { key: 'codec_silk_24', label: 'SILK 24k' },
                ] as { key: string; label: string }[]).map(({ key, label }) => (
                  <TextField key={key} label={label} type="number" value={getCfg(key)}
                    onChange={(e) => setCfg(key, e.target.value === '' ? null : Number(e.target.value))}
                    helperText="Default: 0" inputProps={{ min: 0, max: 9 }} sx={{ width: 130 }} />
                ))}
              </Stack>
            </Stack>
          </TabPanel>

          {/* Tab 3 — Features */}
          <TabPanel value={tab} index={3}>
            <Stack spacing={3}>
              <Alert severity="info" icon={false}>
                Select 1 to enable, 0 to disable, or leave blank to use template default.
              </Alert>
              <Typography variant="subtitle2">Call Features</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                {([
                  { key: 'presence_enable', label: 'Presence / BLF', def: 1 },
                  { key: 'group_pickup', label: 'Group Pickup', def: 1 },
                  { key: 'forward_enable', label: 'Call Forward', def: 1 },
                  { key: 'dnd_enable', label: 'Do Not Disturb', def: 1 },
                  { key: 'auto_answer', label: 'Auto Answer', def: 0 },
                  { key: 'mwi_enable', label: 'Message Waiting', def: 1 },
                  { key: 'power_saving', label: 'Power Saving', def: 1 },
                  { key: 'one_touch_vm', label: 'One Touch Voicemail', def: 1 },
                ] as { key: string; label: string; def: number }[]).map(({ key, label, def }) => (
                  <FormControl key={key} sx={{ width: 210 }}>
                    <InputLabel>{label}</InputLabel>
                    <Select
                      value={getCfg(key)}
                      label={label}
                      onChange={(e) => setCfg(key, e.target.value === '' ? null : Number(e.target.value))}
                    >
                      <MenuItem value="">— template default ({def}) —</MenuItem>
                      <MenuItem value="1">1 — Enabled</MenuItem>
                      <MenuItem value="0">0 — Disabled</MenuItem>
                    </Select>
                  </FormControl>
                ))}
              </Stack>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <FormControl sx={{ width: 220 }}>
                  <InputLabel>Transfer Mode</InputLabel>
                  <Select value={getCfg('default_transfer')} label="Transfer Mode" onChange={(e) => setCfg('default_transfer', e.target.value || null)}>
                    <MenuItem value="">— template default (Blind) —</MenuItem>
                    <MenuItem value="Blind">Blind</MenuItem>
                    <MenuItem value="Consultive">Consultive</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 230 }}>
                  <InputLabel>Persistent Mute</InputLabel>
                  <Select value={getCfg('persistent_mute')} label="Persistent Mute" onChange={(e) => setCfg('persistent_mute', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Stays muted across calls</MenuItem>
                    <MenuItem value="0">0 — Unmutes on new call</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Divider />
              <Typography variant="subtitle2">Voicemail & MWI</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Voicemail</InputLabel>
                  <Select value={getCfg('voicemail_enable')} label="Voicemail" onChange={(e) => setCfg('voicemail_enable', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>MWI Visible</InputLabel>
                  <Select value={getCfg('mwi_visible')} label="MWI Visible" onChange={(e) => setCfg('mwi_visible', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Show MWI</MenuItem>
                    <MenuItem value="0">0 — Hide MWI</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 230 }}>
                  <InputLabel>MWI Backlight in PSM</InputLabel>
                  <Select value={getCfg('mwi_backlight_disable')} label="MWI Backlight in PSM" onChange={(e) => setCfg('mwi_backlight_disable', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Disable in power save</MenuItem>
                    <MenuItem value="0">0 — Keep on in power save</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Divider />
              <Typography variant="subtitle2">Push-to-Talk / Group Paging</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Push-to-Talk</InputLabel>
                  <Select value={getCfg('ptt_enable')} label="Push-to-Talk" onChange={(e) => setCfg('ptt_enable', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="PTT Multicast Address" value={getCfg('ptt_address')} onChange={(e) => setCfg('ptt_address', e.target.value || null)} helperText="Default: 224.0.1.116" sx={{ width: 220 }} />
                <TextField label="PTT Port" type="number" value={getCfg('ptt_port')} onChange={(e) => setCfg('ptt_port', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 5001" sx={{ width: 130 }} />
                <TextField label="PTT Channels" type="number" value={getCfg('ptt_channels')} onChange={(e) => setCfg('ptt_channels', e.target.value === '' ? null : Number(e.target.value))} helperText="1–25, Default: 1" inputProps={{ min: 1, max: 25 }} sx={{ width: 140 }} />
              </Stack>
              <Divider />
              <Typography variant="subtitle2">Call Forwarding</Typography>
              <Alert severity="info" icon={false}>
                Pre-configure call forward targets. These are set in the phone config; the user can still change them on the phone.
              </Alert>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField
                  label="Forward All To"
                  value={getCfg('cfwd_all')}
                  onChange={(e) => setCfg('cfwd_all', e.target.value || null)}
                  helperText="E.164 number or SIP URI"
                  sx={{ width: 240 }}
                />
                <TextField
                  label="Forward Busy To"
                  value={getCfg('cfwd_busy')}
                  onChange={(e) => setCfg('cfwd_busy', e.target.value || null)}
                  helperText="E.164 number or SIP URI"
                  sx={{ width: 240 }}
                />
                <TextField
                  label="Forward No Answer To"
                  value={getCfg('cfwd_na')}
                  onChange={(e) => setCfg('cfwd_na', e.target.value || null)}
                  helperText="E.164 number or SIP URI"
                  sx={{ width: 240 }}
                />
                <TextField
                  label="No Answer Timeout (sec)"
                  type="number"
                  value={getCfg('cfwd_na_timeout')}
                  onChange={(e) => setCfg('cfwd_na_timeout', e.target.value === '' ? null : Number(e.target.value))}
                  helperText="Default: 20"
                  inputProps={{ min: 5, max: 120 }}
                  sx={{ width: 200 }}
                />
              </Stack>
            </Stack>
          </TabPanel>

          {/* Tab 4 — Network & QoS */}
          <TabPanel value={tab} index={4}>
            <Stack spacing={3}>
              <Alert severity="info" icon={false}>
                VLAN ID and QoS DSCP are stored per-phone. Other fields override the template default.
              </Alert>
              <Typography variant="subtitle2">VLAN</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField
                  label="VLAN ID"
                  type="number"
                  value={form.vlan_id ?? ''}
                  onChange={(e) => setField('vlan_id', e.target.value === '' ? null : Number(e.target.value))}
                  helperText="0 or blank = no VLAN tagging"
                  inputProps={{ min: 0, max: 4094 }}
                  sx={{ width: 160 }}
                />
                <TextField
                  label="VLAN Priority"
                  type="number"
                  value={getCfg('vlan_priority')}
                  onChange={(e) => setCfg('vlan_priority', e.target.value === '' ? null : Number(e.target.value))}
                  helperText="802.1p, Default: 5"
                  inputProps={{ min: 0, max: 7 }}
                  sx={{ width: 160 }}
                />
              </Stack>
              <Divider />
              <Typography variant="subtitle2">QoS / DSCP</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField
                  label="QoS DSCP"
                  type="number"
                  value={form.qos_dscp ?? 46}
                  onChange={(e) => setField('qos_dscp', Number(e.target.value))}
                  helperText="EF=46 (default)"
                  inputProps={{ min: 0, max: 63 }}
                  sx={{ width: 160 }}
                />
                <TextField
                  label="SIP DSCP"
                  type="number"
                  value={getCfg('sip_dscp')}
                  onChange={(e) => setCfg('sip_dscp', e.target.value === '' ? null : Number(e.target.value))}
                  helperText="Default: 26"
                  inputProps={{ min: 0, max: 63 }}
                  sx={{ width: 160 }}
                />
                <TextField label="RTP Port Start" type="number" value={getCfg('rtp_port_start')} onChange={(e) => setCfg('rtp_port_start', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 10000" sx={{ width: 175 }} />
                <TextField label="RTP Port End" type="number" value={getCfg('rtp_port_end')} onChange={(e) => setCfg('rtp_port_end', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 10999" sx={{ width: 160 }} />
                <TextField label="NAT Keepalive (sec)" type="number" value={getCfg('nat_keepalive')} onChange={(e) => setCfg('nat_keepalive', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 30" sx={{ width: 180 }} />
              </Stack>
              <Divider />
              <Typography variant="subtitle2">Time</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField
                  label="NTP Server"
                  value={getCfg('ntp_server')}
                  onChange={(e) => setCfg('ntp_server', e.target.value || null)}
                  helperText="Default: pool.ntp.org"
                  sx={{ width: 240 }}
                />
                <TextField
                  label="GMT Offset (sec)"
                  type="number"
                  value={getCfg('gmt_offset')}
                  onChange={(e) => setCfg('gmt_offset', e.target.value === '' ? null : Number(e.target.value))}
                  helperText="e.g. -18000 for UTC-5"
                  sx={{ width: 200 }}
                />
              </Stack>
              <Divider />
              <Typography variant="subtitle2">Locale / Display</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>24-Hour Clock</InputLabel>
                  <Select value={getCfg('time_24hour')} label="24-Hour Clock" onChange={(e) => setCfg('time_24hour', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — 24-hour</MenuItem>
                    <MenuItem value="0">0 — 12-hour AM/PM</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 220 }}>
                  <InputLabel>Date Format</InputLabel>
                  <Select value={getCfg('date_format')} label="Date Format" onChange={(e) => setCfg('date_format', e.target.value || null)}>
                    <MenuItem value="">— default (D,MDY) —</MenuItem>
                    <MenuItem value="D,MDY">D, Month Day Year</MenuItem>
                    <MenuItem value="D,DMY">D, Day Month Year</MenuItem>
                    <MenuItem value="D,YMD">D, Year Month Day</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 260 }}>
                  <InputLabel>Language</InputLabel>
                  <Select value={getCfg('phone_language')} label="Language" onChange={(e) => setCfg('phone_language', e.target.value || null)}>
                    <MenuItem value="">— default (English US) —</MenuItem>
                    <MenuItem value="English_United_States">English (US)</MenuItem>
                    <MenuItem value="English_United_Kingdom">English (UK)</MenuItem>
                    <MenuItem value="French_France">French</MenuItem>
                    <MenuItem value="German_Germany">German</MenuItem>
                    <MenuItem value="Spanish_Spain">Spanish</MenuItem>
                    <MenuItem value="Italian_Italy">Italian</MenuItem>
                    <MenuItem value="Portuguese_Portugal">Portuguese</MenuItem>
                    <MenuItem value="Dutch_Netherlands">Dutch</MenuItem>
                    <MenuItem value="Japanese_Japan">Japanese</MenuItem>
                    <MenuItem value="Chinese_China">Chinese (Simplified)</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Divider />
              <Typography variant="subtitle2">Provisioning Polling</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField label="Poll Interval (sec)" type="number" value={getCfg('prov_polling_period')} onChange={(e) => setCfg('prov_polling_period', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 3600" sx={{ width: 200 }} />
              </Stack>
            </Stack>
          </TabPanel>

          {/* Tab 5 — Security */}
          <TabPanel value={tab} index={5}>
            <Stack spacing={3}>
              <Alert severity="info" icon={false}>
                Security settings override template defaults for this phone only.
              </Alert>
              <Typography variant="subtitle2">Media Encryption (SRTP)</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>SRTP Accept</InputLabel>
                  <Select value={getCfg('srtp_enable')} label="SRTP Accept" onChange={(e) => setCfg('srtp_enable', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— template default (0) —</MenuItem>
                    <MenuItem value="1">1 — Accept SRTP offers</MenuItem>
                    <MenuItem value="0">0 — Decline SRTP offers</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>SRTP Offer</InputLabel>
                  <Select value={getCfg('srtp_offer')} label="SRTP Offer" onChange={(e) => setCfg('srtp_offer', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Include in SDP offer</MenuItem>
                    <MenuItem value="0">0 — Don't offer</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>SRTP Require</InputLabel>
                  <Select value={getCfg('srtp_require')} label="SRTP Require" onChange={(e) => setCfg('srtp_require', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Reject non-SRTP calls</MenuItem>
                    <MenuItem value="0">0 — Allow unencrypted</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <FormControl sx={{ width: 230 }}>
                  <InputLabel>Offer HMAC-SHA1-80</InputLabel>
                  <Select value={getCfg('srtp_hmac80')} label="Offer HMAC-SHA1-80" onChange={(e) => setCfg('srtp_hmac80', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Include AES-128-HMAC-SHA1-80</MenuItem>
                    <MenuItem value="0">0 — Exclude</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 230 }}>
                  <InputLabel>Offer HMAC-SHA1-32</InputLabel>
                  <Select value={getCfg('srtp_hmac32')} label="Offer HMAC-SHA1-32" onChange={(e) => setCfg('srtp_hmac32', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Include AES-128-HMAC-SHA1-32</MenuItem>
                    <MenuItem value="0">0 — Exclude</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Divider />
              <Typography variant="subtitle2">Web Interface</Typography>
              <FormControl sx={{ width: 200 }}>
                <InputLabel>HTTP Access</InputLabel>
                <Select value={getCfg('http_enabled')} label="HTTP Access" onChange={(e) => setCfg('http_enabled', e.target.value === '' ? null : e.target.value)}>
                  <MenuItem value="">— template default (1) —</MenuItem>
                  <MenuItem value="1">1 — Enabled</MenuItem>
                  <MenuItem value="0">0 — Disabled</MenuItem>
                </Select>
              </FormControl>
              <Divider />
              <Typography variant="subtitle2">Admin Password</Typography>
              <Alert severity="warning" icon={false} sx={{ py: 0.5 }}>
                Setting this will overwrite the phone's admin password on next provision. Leave blank to keep current password.
              </Alert>
              <TextField label="Admin Password Override" type="password" value={getCfg('admin_password')} onChange={(e) => setCfg('admin_password', e.target.value || null)} helperText="Pushed via device.auth.localAdminPassword" sx={{ width: 280 }} />
              <Divider />
              <Typography variant="subtitle2">Syslog & Logging</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField label="Syslog Server" value={getCfg('syslog_server')} onChange={(e) => setCfg('syslog_server', e.target.value || null)} helperText="Hostname or IP (blank = disabled)" sx={{ width: 260 }} />
                <TextField label="Syslog Port" type="number" value={getCfg('syslog_port')} onChange={(e) => setCfg('syslog_port', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 514" sx={{ width: 150 }} />
                <FormControl sx={{ width: 160 }}>
                  <InputLabel>Syslog Transport</InputLabel>
                  <Select value={getCfg('syslog_transport')} label="Syslog Transport" onChange={(e) => setCfg('syslog_transport', e.target.value || null)}>
                    <MenuItem value="">— default (UDP) —</MenuItem>
                    <MenuItem value="UDP">UDP</MenuItem>
                    <MenuItem value="TCP">TCP</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Log Level</InputLabel>
                  <Select value={getCfg('log_level')} label="Log Level" onChange={(e) => setCfg('log_level', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (4) —</MenuItem>
                    {['0','1','2','3','4','5','6'].map(v => <MenuItem key={v} value={v}>{v}</MenuItem>)}
                  </Select>
                </FormControl>
                <TextField label="Log File Size (KB)" type="number" value={getCfg('log_file_size')} onChange={(e) => setCfg('log_file_size', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 512" sx={{ width: 180 }} />
              </Stack>
              <Divider />
              <Typography variant="subtitle2">802.1X Authentication</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>802.1X</InputLabel>
                  <Select value={getCfg('dot1x_enabled')} label="802.1X" onChange={(e) => setCfg('dot1x_enabled', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— template default (0) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 220 }}>
                  <InputLabel>EAP Method</InputLabel>
                  <Select value={getCfg('dot1x_eap')} label="EAP Method" onChange={(e) => setCfg('dot1x_eap', e.target.value || null)}>
                    <MenuItem value="">— template default —</MenuItem>
                    <MenuItem value="EAP-NONE">EAP-NONE</MenuItem>
                    <MenuItem value="EAP-TLS">EAP-TLS</MenuItem>
                    <MenuItem value="EAP-PEAP">EAP-PEAP</MenuItem>
                    <MenuItem value="EAP-FAST">EAP-FAST</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="EAP Identity" value={getCfg('dot1x_identity')} onChange={(e) => setCfg('dot1x_identity', e.target.value || null)} helperText="Username for EAP auth" sx={{ width: 220 }} />
                <TextField label="EAP Password" type="password" value={getCfg('dot1x_password')} onChange={(e) => setCfg('dot1x_password', e.target.value || null)} sx={{ width: 200 }} />
              </Stack>
            </Stack>
          </TabPanel>

          {/* Tab 6 — BLF Keys */}
          <TabPanel value={tab} index={6}>
            {blfLoading ? (
              <CircularProgress />
            ) : (
              <Stack spacing={2}>
                <BLFEditor
                  entries={blfEntries as BLFEntry[]}
                  onChange={(entries) => setBlfEntries(entries)}
                  onAutoSaveBLF={(entries) => saveBlfMutation.mutate(entries)}
                  onAutoSaveSoftKeys={(sks) => {
                    setSoftKeyEntries(sks as any)
                    saveSoftKeysMutation.mutate(sks as Partial<SoftKey>[])
                  }}
                  phoneModel={phone?.model}
                  phoneExtension={phone?.extension}
                  phoneDisplayName={phone?.display_name}
                  softKeys={softKeyEntries}
                  onSoftKeysChange={(sks) => setSoftKeyEntries(sks as any)}
                />
                <Box>
                  <Button
                    variant="contained"
                    onClick={() => saveBlfMutation.mutate()}
                    disabled={saveBlfMutation.isPending}
                    startIcon={
                      saveBlfMutation.isPending ? (
                        <CircularProgress size={18} color="inherit" />
                      ) : (
                        <SaveIcon />
                      )
                    }
                  >
                    Save BLF Keys
                  </Button>
                </Box>
              </Stack>
            )}
          </TabPanel>

          {/* Tab 7 — Speed Dials */}
          <TabPanel value={tab} index={7}>
            {speedDialLoading ? (
              <CircularProgress />
            ) : (
              <Stack spacing={2}>
                <Typography variant="subtitle2">Speed Dials ({speedDials.length})</Typography>

                {speedDials.map((sd, idx) => (
                  <Stack key={idx} direction="row" spacing={2} alignItems="center">
                    <Typography variant="caption" sx={{ minWidth: 24, color: 'text.secondary' }}>
                      {idx + 1}
                    </Typography>
                    <TextField
                      size="small"
                      label="Number"
                      value={sd.number || ''}
                      onChange={(e) => updateSpeedDial(idx, 'number', e.target.value)}
                      sx={{ flex: 1 }}
                    />
                    <TextField
                      size="small"
                      label="Label"
                      value={sd.label || ''}
                      onChange={(e) => updateSpeedDial(idx, 'label', e.target.value)}
                      sx={{ flex: 1 }}
                    />
                    <Button
                      size="small"
                      color="error"
                      onClick={() => removeSpeedDial(idx)}
                    >
                      Remove
                    </Button>
                  </Stack>
                ))}

                <Stack direction="row" spacing={2}>
                  <Button variant="outlined" onClick={addSpeedDial}>
                    Add Speed Dial
                  </Button>
                  <Button
                    variant="contained"
                    onClick={() => saveSpeedDialMutation.mutate()}
                    disabled={saveSpeedDialMutation.isPending}
                    startIcon={
                      saveSpeedDialMutation.isPending ? (
                        <CircularProgress size={18} color="inherit" />
                      ) : (
                        <SaveIcon />
                      )
                    }
                  >
                    Save Speed Dials
                  </Button>
                </Stack>
              </Stack>
            )}
          </TabPanel>

          {/* Tab 8 — Soft Keys (EFK) */}
          <TabPanel value={tab} index={8}>
            <Stack spacing={2}>
              <Alert severity="info" icon={false}>
                Soft keys appear on the phone's idle screen. EFK must be enabled via the Features tab
                (efk_enabled=1). Common actions: <code>$FTransfer$</code> | <code>$FConference$</code> |
                <code>$FHold$</code> | <code>$FEndCall$</code> | <code>$FSpeedDial$\n$T1$\nLabel\n$T2$\n1000\n$Tend$</code>
              </Alert>
              <FormControl sx={{ alignSelf: 'flex-start' }}>
                <InputLabel>Disable default soft keys</InputLabel>
                <Select
                  value={getCfg('efk_disable_defaults') || '0'}
                  label="Disable default soft keys"
                  onChange={(e) => setCfg('efk_disable_defaults', e.target.value === '0' ? null : e.target.value)}
                  sx={{ width: 220 }}
                  size="small"
                >
                  <MenuItem value="0">No — keep defaults</MenuItem>
                  <MenuItem value="1">Yes — remove defaults</MenuItem>
                </Select>
              </FormControl>
              {softKeyEntries.map((sk, idx) => (
                <Stack key={idx} direction="row" spacing={1} alignItems="flex-start"
                  sx={{ p: 1.5, border: '1px solid', borderColor: 'divider', borderRadius: 1 }}>
                  <Typography variant="caption" sx={{ minWidth: 20, color: 'text.secondary', pt: 1 }}>
                    {idx + 1}
                  </Typography>
                  <TextField
                    size="small"
                    label="Label"
                    value={sk.label || ''}
                    onChange={(e) => setSoftKeyEntries((prev) =>
                      prev.map((s, i) => i === idx ? { ...s, label: e.target.value } : s)
                    )}
                    sx={{ width: 130 }}
                  />
                  <TextField
                    size="small"
                    label="Action / Macro"
                    value={sk.action || ''}
                    onChange={(e) => setSoftKeyEntries((prev) =>
                      prev.map((s, i) => i === idx ? { ...s, action: e.target.value } : s)
                    )}
                    sx={{ flex: 1 }}
                    multiline
                    maxRows={3}
                    placeholder="e.g. $FTransfer$"
                  />
                  <FormControl size="small" sx={{ width: 140 }}>
                    <InputLabel>Preset</InputLabel>
                    <Select
                      value=""
                      label="Preset"
                      onChange={(e) => {
                        if (!e.target.value) return
                        setSoftKeyEntries((prev) =>
                          prev.map((s, i) => i === idx ? { ...s, action: e.target.value as string } : s)
                        )
                      }}
                    >
                      <MenuItem value="">— insert —</MenuItem>
                      <MenuItem value="$FTransfer$">Transfer</MenuItem>
                      <MenuItem value="$FConference$">Conference</MenuItem>
                      <MenuItem value="$FHold$">Hold</MenuItem>
                      <MenuItem value="$FEndCall$">End Call</MenuItem>
                      <MenuItem value="$FSpeedDial$\n$T1$\nLabel\n$T2$\n1000\n$Tend$">Speed Dial</MenuItem>
                    </Select>
                  </FormControl>
                  <FormControl size="small" sx={{ width: 110 }}>
                    <InputLabel>Enabled</InputLabel>
                    <Select
                      value={sk.enabled !== false ? '1' : '0'}
                      label="Enabled"
                      onChange={(e) => setSoftKeyEntries((prev) =>
                        prev.map((s, i) => i === idx ? { ...s, enabled: e.target.value === '1' } : s)
                      )}
                    >
                      <MenuItem value="1">Yes</MenuItem>
                      <MenuItem value="0">No</MenuItem>
                    </Select>
                  </FormControl>
                  <IconButton
                    size="small"
                    color="error"
                    onClick={() => setSoftKeyEntries((prev) => prev.filter((_, i) => i !== idx))}
                    sx={{ mt: 0.5 }}
                  >
                    ✕
                  </IconButton>
                  <Stack direction="column" spacing={0.5}>
                    <IconButton
                      size="small"
                      disabled={idx === 0}
                      onClick={() => setSoftKeyEntries((prev) => {
                        const a = [...prev]; [a[idx - 1], a[idx]] = [a[idx], a[idx - 1]]; return a
                      })}
                    >▲</IconButton>
                    <IconButton
                      size="small"
                      disabled={idx === softKeyEntries.length - 1}
                      onClick={() => setSoftKeyEntries((prev) => {
                        const a = [...prev]; [a[idx], a[idx + 1]] = [a[idx + 1], a[idx]]; return a
                      })}
                    >▼</IconButton>
                  </Stack>
                </Stack>
              ))}
              <Stack direction="row" spacing={2}>
                <Button
                  variant="outlined"
                  size="small"
                  onClick={() => setSoftKeyEntries((prev) => [
                    ...prev,
                    { slot_index: prev.length, label: '', action: '', enabled: true },
                  ])}
                >
                  Add Soft Key
                </Button>
                <Button
                  variant="contained"
                  size="small"
                  startIcon={saveSoftKeysMutation.isPending ? <CircularProgress size={16} color="inherit" /> : <SaveIcon />}
                  disabled={saveSoftKeysMutation.isPending}
                  onClick={() => saveSoftKeysMutation.mutate()}
                >
                  Save Soft Keys
                </Button>
              </Stack>
            </Stack>
          </TabPanel>

          {/* Tab 9 — Directory (LDAP) */}
          <TabPanel value={tab} index={9}>
            <Stack spacing={3}>
              <Alert severity="info" icon={false}>
                Configure the phone's corporate LDAP directory. Leave "LDAP Server" blank to disable.
                Fields override the template default.
              </Alert>
              <Typography variant="subtitle2">LDAP Server</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField label="LDAP Server" value={getCfg('ldap_server')} onChange={(e) => setCfg('ldap_server', e.target.value || null)} helperText="Hostname or IP (blank = disabled)" sx={{ width: 280 }} />
                <TextField label="Port" type="number" value={getCfg('ldap_port')} onChange={(e) => setCfg('ldap_port', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 389" sx={{ width: 120 }} />
                <FormControl sx={{ width: 160 }}>
                  <InputLabel>Transport</InputLabel>
                  <Select value={getCfg('ldap_transport')} label="Transport" onChange={(e) => setCfg('ldap_transport', e.target.value || null)}>
                    <MenuItem value="">— default (TCP) —</MenuItem>
                    <MenuItem value="TCP">TCP</MenuItem>
                    <MenuItem value="TLS">TLS (LDAPS)</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField label="Base DN" value={getCfg('ldap_base_dn')} onChange={(e) => setCfg('ldap_base_dn', e.target.value || null)} helperText="e.g. dc=example,dc=com" sx={{ width: 320 }} />
                <FormControl sx={{ width: 160 }}>
                  <InputLabel>Scope</InputLabel>
                  <Select value={getCfg('ldap_scope')} label="Scope" onChange={(e) => setCfg('ldap_scope', e.target.value || null)}>
                    <MenuItem value="">— default (sub) —</MenuItem>
                    <MenuItem value="sub">sub — entire tree</MenuItem>
                    <MenuItem value="one">one — one level</MenuItem>
                    <MenuItem value="base">base — base object</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Typography variant="subtitle2">Authentication</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField label="Bind User (DN)" value={getCfg('ldap_user')} onChange={(e) => setCfg('ldap_user', e.target.value || null)} helperText="Leave blank for anonymous" sx={{ width: 300 }} />
                <TextField label="Bind Password" type="password" value={getCfg('ldap_password')} onChange={(e) => setCfg('ldap_password', e.target.value || null)} sx={{ width: 220 }} />
              </Stack>
              <Typography variant="subtitle2">Search</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField label="Filter Prefix" value={getCfg('ldap_filter')} onChange={(e) => setCfg('ldap_filter', e.target.value || null)} helperText="e.g. (objectClass=person)" sx={{ width: 280 }} />
                <TextField label="Page Size" type="number" value={getCfg('ldap_page_size')} onChange={(e) => setCfg('ldap_page_size', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 32" sx={{ width: 130 }} />
              </Stack>
              <Typography variant="subtitle2">Local Directory</Typography>
              <Stack direction="row" flexWrap="wrap" gap={2}>
                <TextField label="Max Local Contacts" type="number" value={getCfg('local_contacts_max')} onChange={(e) => setCfg('local_contacts_max', e.target.value === '' ? null : Number(e.target.value))} helperText="Default: 200" sx={{ width: 180 }} />
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Local Dir Read-Only</InputLabel>
                  <Select value={getCfg('local_dir_readonly')} label="Local Dir Read-Only" onChange={(e) => setCfg('local_dir_readonly', e.target.value === '' ? null : e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Read only</MenuItem>
                    <MenuItem value="0">0 — Editable</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
            </Stack>
          </TabPanel>

          {/* Tab 10 — Config / History */}
          <TabPanel value={tab} index={10}>
            <Stack spacing={3}>
              {previewData ? (
                <XMLPreview
                  xmlContent={previewData.xml_content}
                  revisions={revisionsData || []}
                  onRevisionSelect={handleRevisionSelect}
                />
              ) : (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                  <CircularProgress />
                </Box>
              )}

              {revisionsData && revisionsData.length > 0 && (
                <Box>
                  <Typography variant="subtitle2" gutterBottom>
                    Config Revision History
                  </Typography>
                  <Stack spacing={1}>
                    {revisionsData.map((rev) => (
                      <Stack
                        key={rev.revision_number}
                        direction="row"
                        spacing={2}
                        alignItems="center"
                        sx={{
                          p: 1.5,
                          border: '1px solid',
                          borderColor: 'divider',
                          borderRadius: 1,
                        }}
                      >
                        <Chip label={`Rev ${rev.revision_number}`} size="small" />
                        <Typography variant="body2" sx={{ flex: 1 }}>
                          {rev.change_summary || 'No summary'}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {format(new Date(rev.created_at), 'MMM d, yyyy HH:mm')}
                        </Typography>
                        <Button
                          size="small"
                          variant="outlined"
                          onClick={async () => {
                            await phonesApi.rollback(id!, rev.revision_number, `Rollback to rev ${rev.revision_number}`)
                            queryClient.invalidateQueries({ queryKey: ['phones', id, 'config-preview'] })
                            queryClient.invalidateQueries({ queryKey: ['phones', id, 'revisions'] })
                            dispatch(
                              showNotification({
                                message: `Rolled back to revision ${rev.revision_number}.`,
                                severity: 'success',
                              }),
                            )
                          }}
                        >
                          Rollback
                        </Button>
                      </Stack>
                    ))}
                  </Stack>
                </Box>
              )}
            </Stack>
          </TabPanel>

          {/* Tab 11 — ACS Status */}
          <TabPanel value={tab} index={11}>
            {phone?.acs_device_id ? (
              <ACSParamTab
                phone={phone}
                acsParams={acsParams}
                acsParamsLoading={acsParamsLoading}
                summonMutation={summonMutation}
                rebootMutation={rebootMutation}
                onRefreshAllParams={async () => {
                  const res = await apiClient.get(`/acs/devices/${encodeURIComponent(phone.acs_device_id!)}/all-params`)
                  return res.data as Array<{ path: string; value: unknown; type: string }>
                }}
              />
            ) : (
              <Alert severity="warning">
                No ACS device is linked to this phone yet. Once the phone connects to the CWMP
                server and sends an Inform, it will be automatically associated and appear here.
              </Alert>
            )}
          </TabPanel>
        </CardContent>
      </Card>
    </Box>
  )
}
