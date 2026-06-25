import { useState } from 'react'
import {
  Box,
  Typography,
  Card,
  CardContent,
  Stack,
  TextField,
  IconButton,
  Tooltip,
  Divider,
  Alert,
  Chip,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableContainer,
  CircularProgress,
  InputAdornment,
} from '@mui/material'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import VisibilityIcon from '@mui/icons-material/Visibility'
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff'
import RouterIcon from '@mui/icons-material/Router'
import { useQuery } from '@tanstack/react-query'
import apiClient from '../../api/client'
import QRCodeDisplay from '../../components/QRCode'

interface ACSConfig {
  cwmp_url: string
  nbi_url: string
  username: string
  password: string
}

interface PhoneACSCredential {
  phone_id: string
  mac_address: string
  display_name: string | null
  extension: string | null
  acs_username: string
  acs_password: string
  acs_device_id: string | null
}

const acsApi = {
  async getConfig(): Promise<ACSConfig> {
    const res = await apiClient.get('/acs/config')
    return res.data
  },
  async getPhoneCredentials(): Promise<PhoneACSCredential[]> {
    const res = await apiClient.get('/acs/phone-credentials')
    return res.data
  },
}

function CopyField({
  label,
  value,
  secret = false,
}: {
  label: string
  value: string
  secret?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const [revealed, setRevealed] = useState(false)

  const handleCopy = () => {
    navigator.clipboard.writeText(value)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <TextField
      label={label}
      value={secret && !revealed ? '••••••••••••' : value}
      fullWidth
      size="small"
      InputProps={{
        readOnly: true,
        endAdornment: (
          <InputAdornment position="end">
            {secret && (
              <IconButton size="small" onClick={() => setRevealed(!revealed)}>
                {revealed ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
              </IconButton>
            )}
            <Tooltip title={copied ? 'Copied!' : 'Copy'}>
              <IconButton size="small" onClick={handleCopy} color={copied ? 'success' : 'default'}>
                <ContentCopyIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </InputAdornment>
        ),
        sx: { fontFamily: 'monospace', fontSize: '0.875rem' },
      }}
    />
  )
}

function copyText(text: string): Promise<void> {
  if (navigator.clipboard) {
    return navigator.clipboard.writeText(text)
  }
  const el = document.createElement('textarea')
  el.value = text
  el.style.position = 'fixed'
  el.style.opacity = '0'
  document.body.appendChild(el)
  el.select()
  document.execCommand('copy')
  document.body.removeChild(el)
  return Promise.resolve()
}

export default function ACSSetupPage() {
  const [copiedField, setCopiedField] = useState<string | null>(null)

  const handleTableCopy = (id: string, text: string) => {
    copyText(text).catch(() => {})
    setCopiedField(id)
    setTimeout(() => setCopiedField(null), 2000)
  }

  const { data: config, isLoading: configLoading } = useQuery({
    queryKey: ['acs-config'],
    queryFn: acsApi.getConfig,
  })

  const { data: phoneCredentials, isLoading: credsLoading } = useQuery({
    queryKey: ['acs-phone-credentials'],
    queryFn: acsApi.getPhoneCredentials,
  })

  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 3 }}>
        <RouterIcon color="primary" />
        <Typography variant="h5">ACS Setup (TR-069 / CWMP)</Typography>
      </Stack>

      <Alert severity="info" sx={{ mb: 3 }}>
        These settings configure the TR-069 Auto Configuration Server (ACS) connection. Enter the
        CWMP URL and credentials on each Polycom VVX phone under <strong>Settings &rarr; Advanced
        &rarr; Administration Settings &rarr; Network Configuration &rarr; Provisioning Server</strong>.
      </Alert>

      {/* Global ACS Configuration Card */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            CWMP / ACS Server Settings
          </Typography>

          {configLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
              <CircularProgress />
            </Box>
          ) : config ? (
            <Stack spacing={3}>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} alignItems="flex-start">
                <Stack spacing={2} sx={{ flex: 1 }}>
                  <CopyField label="CWMP URL (TR-069 endpoint)" value={config.cwmp_url} />
                  <CopyField label="NBI URL (GenieACS NBI)" value={config.nbi_url} />
                  <CopyField label="ACS Username" value={config.username} />
                  <CopyField label="ACS Password" value={config.password} secret />
                </Stack>
                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
                  <Typography variant="subtitle2" color="text.secondary" gutterBottom>
                    Scan QR to copy CWMP URL
                  </Typography>
                  <QRCodeDisplay value={config.cwmp_url} size={160} />
                </Box>
              </Stack>

              <Divider />

              <Box>
                <Typography variant="subtitle2" gutterBottom>
                  Phone Configuration Path
                </Typography>
                <Stack spacing={1}>
                  {[
                    'Press the Home button on the phone',
                    'Navigate to Settings',
                    'Select Advanced (password: 456)',
                    'Select Administration Settings',
                    'Select Network Configuration',
                    'Select Provisioning Server',
                    'Set Server Type to "HTTP"',
                    `Set Server Address to: ${config.cwmp_url}`,
                    `Set Server Username to: ${config.username}`,
                    'Set Server Password (as provided)',
                    'Save and reboot the phone',
                  ].map((step, idx) => (
                    <Stack key={idx} direction="row" spacing={1.5} alignItems="flex-start">
                      <Chip
                        label={idx + 1}
                        size="small"
                        color="primary"
                        sx={{ minWidth: 32, fontWeight: 700 }}
                      />
                      <Typography variant="body2">{step}</Typography>
                    </Stack>
                  ))}
                </Stack>
              </Box>
            </Stack>
          ) : (
            <Alert severity="warning">
              ACS configuration not available. Ensure GenieACS is running and the API is configured
              correctly.
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Per-Phone ACS Credentials */}
      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Per-Phone ACS Credentials
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Each phone has unique ACS credentials for secure individual identification. Use these
            when configuring a specific phone manually.
          </Typography>
        </CardContent>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>MAC Address</TableCell>
                <TableCell>Name / Extension</TableCell>
                <TableCell>ACS Username</TableCell>
                <TableCell>ACS Password</TableCell>
                <TableCell>Device ID</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {credsLoading ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4 }}>
                    <CircularProgress size={32} />
                  </TableCell>
                </TableRow>
              ) : (phoneCredentials || []).length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    No phones with ACS credentials found.
                  </TableCell>
                </TableRow>
              ) : (
                (phoneCredentials || []).map((cred) => (
                  <TableRow key={cred.phone_id} hover>
                    <TableCell>
                      <Typography variant="caption" fontFamily="monospace">
                        {cred.mac_address}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">
                        {cred.display_name || cred.extension || '—'}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" alignItems="center" spacing={0.5}>
                        <Typography variant="caption" fontFamily="monospace">
                          {cred.acs_username}
                        </Typography>
                        <Tooltip title={copiedField === `user-${cred.phone_id}` ? 'Copied!' : 'Copy'}>
                          <IconButton
                            size="small"
                            color={copiedField === `user-${cred.phone_id}` ? 'success' : 'default'}
                            onClick={() => handleTableCopy(`user-${cred.phone_id}`, cred.acs_username)}
                          >
                            <ContentCopyIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" alignItems="center" spacing={0.5}>
                        <Typography variant="caption" fontFamily="monospace">
                          ••••••••
                        </Typography>
                        <Tooltip title={copiedField === `pass-${cred.phone_id}` ? 'Copied!' : 'Copy password'}>
                          <IconButton
                            size="small"
                            color={copiedField === `pass-${cred.phone_id}` ? 'success' : 'default'}
                            onClick={() => handleTableCopy(`pass-${cred.phone_id}`, cred.acs_password)}
                          >
                            <ContentCopyIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" fontFamily="monospace" color="text.secondary">
                        {cred.acs_device_id || '—'}
                      </Typography>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>
    </Box>
  )
}
