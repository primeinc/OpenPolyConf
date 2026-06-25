import { useState } from 'react'
import {
  Box,
  Typography,
  Card,
  CardContent,
  Tab,
  Tabs,
  Stack,
  Chip,
  Alert,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableContainer,
  Paper,
  Divider,
  IconButton,
  Tooltip,
  TextField,
} from '@mui/material'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import MenuBookIcon from '@mui/icons-material/MenuBook'
import type { PhoneModel } from '../../types/phone'

const MODELS: PhoneModel[] = ['VVX250', 'VVX350', 'VVX410', 'VVX450', 'VVX501', 'VVX601']

const MODEL_INFO: Record<
  PhoneModel,
  {
    lines: number
    blf_keys: number
    description: string
    admin_password: string
  }
> = {
  VVX250: {
    lines: 2,
    blf_keys: 0,
    description: '2-line IP phone, ideal for basic office use',
    admin_password: '456',
  },
  VVX350: {
    lines: 6,
    blf_keys: 6,
    description: '6-line business media phone with colour display',
    admin_password: '456',
  },
  VVX410: {
    lines: 12,
    blf_keys: 12,
    description: '12-line business IP phone, ideal for managers and power users',
    admin_password: '456',
  },
  VVX450: {
    lines: 12,
    blf_keys: 12,
    description: '12-line executive phone with built-in Bluetooth',
    admin_password: '456',
  },
  VVX501: {
    lines: 12,
    blf_keys: 12,
    description: '12-line unified communications phone with touch screen',
    admin_password: '456',
  },
  VVX601: {
    lines: 16,
    blf_keys: 16,
    description: '16-line flagship phone with large colour touch display',
    admin_password: '456',
  },
}

function CopySnippet({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Stack direction="row" alignItems="center" spacing={0.5}>
      <Typography
        variant="body2"
        fontFamily="monospace"
        sx={{
          bgcolor: 'grey.100',
          px: 1,
          py: 0.25,
          borderRadius: 1,
          border: '1px solid',
          borderColor: 'grey.300',
        }}
      >
        {value}
      </Typography>
      <Tooltip title={copied ? 'Copied!' : 'Copy'}>
        <IconButton
          size="small"
          onClick={() => {
            navigator.clipboard.writeText(value)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          }}
        >
          <ContentCopyIcon sx={{ fontSize: 14 }} />
        </IconButton>
      </Tooltip>
    </Stack>
  )
}

interface TabPanelProps {
  children?: React.ReactNode
  index: number
  value: number
}

function TabPanel({ children, index, value }: TabPanelProps) {
  return (
    <div hidden={value !== index} role="tabpanel">
      {value === index && <Box sx={{ pt: 2 }}>{children}</Box>}
    </div>
  )
}

function ModelGuide({ model, serverHost, tenantSlug }: { model: PhoneModel; serverHost: string; tenantSlug: string }) {
  const [tab, setTab] = useState(0)
  const info = MODEL_INFO[model]

  const provisioningUrl = `http://${serverHost}/polycom/${tenantSlug || '{tenant-slug}'}`
  const cwmpUrl = `http://${serverHost}:7548`

  return (
    <Card>
      <CardContent>
        <Stack direction="row" alignItems="center" spacing={2} sx={{ mb: 1 }}>
          <Typography variant="h6">{model}</Typography>
          <Chip label={`${info.lines} lines`} size="small" color="primary" />
          {info.blf_keys > 0 && (
            <Chip label={`${info.blf_keys} BLF keys`} size="small" color="secondary" />
          )}
        </Stack>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {info.description}
        </Typography>

        <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Tabs value={tab} onChange={(_, v) => setTab(v)}>
            <Tab label="Provisioning Server" />
            <Tab label="Phone Menu Path" />
            <Tab label="TR-069 / ACS" />
            <Tab label="Sample Values" />
          </Tabs>
        </Box>

        {/* Tab 0 — Provisioning Server */}
        <TabPanel value={tab} index={0}>
          <Stack spacing={2}>
            <Alert severity="info">
              Configure these settings in the phone's web interface at{' '}
              <strong>http://&lt;phone-ip&gt;</strong> or via the phone's keypad menu.
            </Alert>
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Setting</TableCell>
                    <TableCell>Value</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <TableRow>
                    <TableCell>Server Type</TableCell>
                    <TableCell>
                      <CopySnippet value="HTTP" />
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Server Address</TableCell>
                    <TableCell>
                      <CopySnippet value={provisioningUrl} />
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Server Username</TableCell>
                    <TableCell>
                      <Typography variant="body2" color="text.secondary">(leave blank)</Typography>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Server Password</TableCell>
                    <TableCell>
                      <Typography variant="body2" color="text.secondary">(leave blank)</Typography>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Polling Interval</TableCell>
                    <TableCell>
                      <CopySnippet value="3600" />
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          </Stack>
        </TabPanel>

        {/* Tab 1 — Phone Menu Path */}
        <TabPanel value={tab} index={1}>
          <Stack spacing={2}>
            <Typography variant="subtitle2">Via Phone Keypad</Typography>
            <Stack spacing={1}>
              {[
                'Press the Home button (house icon)',
                'Select "Settings"',
                'Select "Advanced"',
                `Enter admin password: ${info.admin_password}`,
                'Select "Administration Settings"',
                'Select "Network Configuration"',
                'Select "Provisioning Server"',
                'Set Server Type to HTTP, enter Server Address (no username/password needed)',
                'Press "Save" then select "Reboot Phone"',
              ].map((step, idx) => (
                <Stack key={idx} direction="row" spacing={1.5} alignItems="flex-start">
                  <Chip label={idx + 1} size="small" color="primary" sx={{ minWidth: 32 }} />
                  <Typography variant="body2">{step}</Typography>
                </Stack>
              ))}
            </Stack>

            <Divider />

            <Typography variant="subtitle2">Via Web Interface</Typography>
            <Stack spacing={1}>
              {[
                'Open a browser and navigate to http://<phone-ip>',
                'Log in with username "Polycom", password "456" (or admin password)',
                'Go to Settings → Provisioning Server',
                'Set Server Type to HTTP, enter Server Address — no username or password needed',
                'Click "Save" and then "Reboot"',
              ].map((step, idx) => (
                <Stack key={idx} direction="row" spacing={1.5} alignItems="flex-start">
                  <Chip label={idx + 1} size="small" color="secondary" sx={{ minWidth: 32 }} />
                  <Typography variant="body2">{step}</Typography>
                </Stack>
              ))}
            </Stack>
          </Stack>
        </TabPanel>

        {/* Tab 2 — TR-069 / ACS */}
        <TabPanel value={tab} index={2}>
          <Stack spacing={2}>
            <Alert severity="info">
              TR-069 (CWMP) provides automated remote management and configuration. When enabled,
              the phone checks in with the ACS server and receives its configuration automatically.
            </Alert>
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Setting</TableCell>
                    <TableCell>Value</TableCell>
                    <TableCell>Location on Phone</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  <TableRow>
                    <TableCell>ACS URL</TableCell>
                    <TableCell>
                      <CopySnippet value={cwmpUrl} />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">
                        Settings → Advanced → Admin → Network → CWMP → ACS URL
                      </Typography>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>ACS Username</TableCell>
                    <TableCell>
                      <CopySnippet value="<per-phone username>" />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">CWMP → ACS Username</Typography>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>ACS Password</TableCell>
                    <TableCell>
                      <Typography variant="body2" color="text.secondary">
                        See ACS Setup page for per-phone credentials
                      </Typography>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">CWMP → ACS Password</Typography>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Connection Request Username</TableCell>
                    <TableCell>
                      <CopySnippet value="<mac_address>" />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">CWMP → CR Username</Typography>
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Inform Interval</TableCell>
                    <TableCell>
                      <CopySnippet value="86400" />
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption">CWMP → Inform Interval (seconds)</Typography>
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </TableContainer>
          </Stack>
        </TabPanel>

        {/* Tab 3 — Sample Values */}
        <TabPanel value={tab} index={3}>
          <Stack spacing={2}>
            <Alert severity="success">
              The values below are representative examples. Replace italicised values with your
              actual environment details.
            </Alert>
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Parameter</TableCell>
                    <TableCell>Example Value</TableCell>
                    <TableCell>Notes</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {[
                    {
                      param: 'Provisioning URL',
                      value: provisioningUrl,
                      note: 'http://{server}/polycom/{tenant-slug}',
                    },
                    {
                      param: 'SIP Domain',
                      value: 'pbx.example.com',
                      note: 'Your SIP server domain',
                    },
                    {
                      param: 'SIP Proxy',
                      value: 'sip.example.com:5060',
                      note: 'Usually same as registrar',
                    },
                    {
                      param: 'SIP Registrar',
                      value: 'sip.example.com',
                      note: 'Your SIP registrar',
                    },
                    {
                      param: 'SIP Port',
                      value: '5060',
                      note: '5061 for TLS',
                    },
                    {
                      param: 'Transport',
                      value: 'UDP',
                      note: 'UDP, TCP, or TLS',
                    },
                    {
                      param: 'Extension',
                      value: '1001',
                      note: 'Matches SIP username',
                    },
                    {
                      param: 'Timezone',
                      value: 'America/New_York',
                      note: 'IANA timezone string',
                    },
                    {
                      param: 'Admin Password',
                      value: info.admin_password,
                      note: 'Default — change after setup',
                    },
                  ].map((row) => (
                    <TableRow key={row.param}>
                      <TableCell>
                        <Typography variant="body2" fontWeight={600}>
                          {row.param}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <CopySnippet value={row.value} />
                      </TableCell>
                      <TableCell>
                        <Typography variant="caption" color="text.secondary">
                          {row.note}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </Stack>
        </TabPanel>
      </CardContent>
    </Card>
  )
}

export default function SetupGuidesPage() {
  const [modelTab, setModelTab] = useState(0)
  const [serverHost, setServerHost] = useState(window.location.hostname)
  const [tenantSlug, setTenantSlug] = useState('')

  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 3 }}>
        <MenuBookIcon color="primary" />
        <Typography variant="h5">Setup Guides</Typography>
      </Stack>

      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="subtitle2" gutterBottom>Provisioning Server Details</Typography>
          <Stack direction="row" spacing={2}>
            <TextField
              label="Server Host"
              size="small"
              value={serverHost}
              onChange={(e) => setServerHost(e.target.value)}
              placeholder="172.16.1.67"
              sx={{ width: 220 }}
            />
            <TextField
              label="Tenant Slug"
              size="small"
              value={tenantSlug}
              onChange={(e) => setTenantSlug(e.target.value)}
              placeholder="e.g. test"
              sx={{ width: 180 }}
            />
          </Stack>
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: 'block' }}>
            Provisioning URL: <strong>http://{serverHost}/polycom/{tenantSlug || '{tenant-slug}'}</strong>
            {' · '}CWMP URL: <strong>http://{serverHost}:7548</strong>
          </Typography>
        </CardContent>
      </Card>

      <Box sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tabs
          value={modelTab}
          onChange={(_, v) => setModelTab(v)}
          variant="scrollable"
          scrollButtons="auto"
        >
          {MODELS.map((m) => (
            <Tab key={m} label={m} />
          ))}
        </Tabs>
      </Box>

      {MODELS.map((model, idx) => (
        <Box key={model} hidden={modelTab !== idx}>
          {modelTab === idx && <ModelGuide model={model} serverHost={serverHost} tenantSlug={tenantSlug} />}
        </Box>
      ))}
    </Box>
  )
}
