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
import MenuBookIcon from '@mui/icons-material/MenuBook'
import { useQuery } from '@tanstack/react-query'
import apiClient from '../../api/client'

interface ACSConfig {
  cwmp_url: string
  nbi_url: string
  username: string
  password: string
}

interface ProvCredentials {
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
  async getProvCredentials(): Promise<ProvCredentials> {
    const res = await apiClient.get('/acs/prov-credentials')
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
  helperText,
}: {
  label: string
  value: string
  secret?: boolean
  helperText?: string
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
      helperText={helperText}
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

function CopyPasswordCell({ password }: { password: string }) {
  const [copied, setCopied] = useState(false)
  const handleCopy = () => {
    navigator.clipboard.writeText(password)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <Stack direction="row" alignItems="center" spacing={0.5}>
      <Typography variant="caption" fontFamily="monospace">••••••••</Typography>
      <Tooltip title={copied ? 'Copied!' : 'Copy password'}>
        <IconButton size="small" onClick={handleCopy} color={copied ? 'success' : 'default'}>
          <ContentCopyIcon sx={{ fontSize: 14 }} />
        </IconButton>
      </Tooltip>
    </Stack>
  )
}

export default function SetupPage() {
  const { data: config, isLoading: configLoading } = useQuery({
    queryKey: ['acs-config'],
    queryFn: acsApi.getConfig,
  })

  const { data: provCreds } = useQuery({
    queryKey: ['prov-credentials'],
    queryFn: acsApi.getProvCredentials,
  })

  const { data: phoneCredentials, isLoading: credsLoading } = useQuery({
    queryKey: ['acs-phone-credentials'],
    queryFn: acsApi.getPhoneCredentials,
  })

  const httpProvUrl = config
    ? config.cwmp_url.replace('/api/v1', '').replace(/\/+$/, '').split('/polycom')[0] + '/polycom/{tenant-slug}'
    : ''

  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 3 }}>
        <MenuBookIcon color="primary" />
        <Typography variant="h5">Setup Guide</Typography>
      </Stack>

      {/* HTTP Provisioning */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>HTTP Provisioning</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Enter these settings on the phone under <strong>Settings → Provisioning Server</strong>.
            Set Server Type to <strong>HTTP</strong>.
          </Typography>
          {configLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
              <CircularProgress size={28} />
            </Box>
          ) : config ? (
            <Stack spacing={2}>
              <CopyField
                label="Server URL"
                value={`${config.cwmp_url.replace(/\/api\/v1.*/, '').replace(/\/$/, '')}/polycom/{tenant-slug}`}
                helperText="Replace {tenant-slug} with your tenant's URL slug"
              />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <CopyField label="Username" value={provCreds?.username ?? 'polycom'} />
                <CopyField label="Password" value={provCreds?.password ?? '…'} secret />
              </Stack>
            </Stack>
          ) : null}
        </CardContent>
      </Card>

      <Divider sx={{ mb: 3 }} />

      {/* TR-069 / ACS */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>TR-069 / ACS</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Enter these settings on the phone under <strong>Settings → TR-069 Client</strong> (or Advanced → Administration Settings → Network Configuration → Provisioning Server with Server Type set to <strong>FTP/TFTP/HTTP/HTTPS</strong>).
          </Typography>
          {configLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
              <CircularProgress size={28} />
            </Box>
          ) : config ? (
            <Stack spacing={2}>
              <CopyField label="ACS URL (CWMP endpoint)" value={config.cwmp_url} />
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
                <CopyField label="ACS Username" value={config.username} />
                <CopyField label="ACS Password" value={config.password} secret />
              </Stack>
              <Typography variant="caption" color="text.secondary">
                The per-phone ACS username is the GenieACS device ID (e.g. <code>0004F2-VVX%20410-0004F26F6821</code>).
                This is set automatically by the provision script — use the per-phone credentials table below.
              </Typography>
            </Stack>
          ) : null}
        </CardContent>
      </Card>

      <Divider sx={{ mb: 3 }} />

      {/* Per-Phone ACS Credentials */}
      <Card>
        <CardContent sx={{ pb: 1 }}>
          <Typography variant="h6" gutterBottom>Per-Phone ACS Credentials</Typography>
          <Typography variant="body2" color="text.secondary">
            Each phone has a unique ACS password generated at registration. Use these when manually configuring a phone.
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
                        <Tooltip title="Copy">
                          <IconButton
                            size="small"
                            onClick={() => navigator.clipboard.writeText(cred.acs_username)}
                          >
                            <ContentCopyIcon sx={{ fontSize: 14 }} />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <CopyPasswordCell password={cred.acs_password} />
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
