import { useState } from 'react'
import {
  Box,
  Typography,
  Card,
  CardContent,
  Stack,
  Alert,
  Button,
  Divider,
  Chip,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableContainer,
  Paper,
} from '@mui/material'
import DownloadIcon from '@mui/icons-material/Download'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import CSVImporter from '../../components/CSVImporter'

const CSV_COLUMNS = [
  { field: 'mac_address', required: true, description: 'MAC address in format AA:BB:CC:DD:EE:FF' },
  { field: 'model', required: true, description: 'One of: VVX250, VVX350, VVX410, VVX450, VVX501, VVX601' },
  { field: 'sip_user', required: true, description: 'SIP username / extension number' },
  { field: 'sip_password', required: true, description: 'SIP account password' },
  { field: 'sip_domain', required: true, description: 'SIP domain or PBX hostname' },
  { field: 'display_name', required: false, description: 'Friendly name displayed on phone screen' },
  { field: 'extension', required: false, description: 'Extension number (may differ from sip_user)' },
  { field: 'sip_proxy', required: false, description: 'SIP proxy address (defaults to sip_domain)' },
  { field: 'sip_registrar', required: false, description: 'SIP registrar (defaults to sip_domain)' },
  { field: 'sip_port', required: false, description: 'SIP port (default: 5060)' },
  { field: 'sip_transport', required: false, description: 'UDP, TCP, or TLS (default: UDP)' },
  { field: 'timezone', required: false, description: 'IANA timezone string (default: America/New_York)' },
  { field: 'notes', required: false, description: 'Free-text notes about the phone' },
]

const EXAMPLE_CSV = [
  'mac_address,model,sip_user,sip_password,sip_domain,display_name,extension,sip_proxy,timezone',
  'AA:BB:CC:DD:EE:01,VVX350,1001,secret123,pbx.example.com,Alice Smith,1001,sip.example.com,America/New_York',
  'AA:BB:CC:DD:EE:02,VVX350,1002,secret456,pbx.example.com,Bob Jones,1002,sip.example.com,America/Chicago',
  'AA:BB:CC:DD:EE:03,VVX450,1003,secret789,pbx.example.com,Carol White,1003,,America/Los_Angeles',
].join('\n')

function downloadTemplate() {
  const blob = new Blob([EXAMPLE_CSV], { type: 'text/csv' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'openpolyconf-phones-template.csv'
  a.click()
  URL.revokeObjectURL(url)
}

export default function BulkImportPage() {
  const [importSuccess, setImportSuccess] = useState(false)

  return (
    <Box>
      <Stack direction="row" alignItems="center" spacing={1} sx={{ mb: 3 }}>
        <UploadFileIcon color="primary" />
        <Typography variant="h5">Bulk Import Phones</Typography>
      </Stack>

      {importSuccess && (
        <Alert
          severity="success"
          icon={<CheckCircleIcon />}
          sx={{ mb: 3 }}
          onClose={() => setImportSuccess(false)}
        >
          Phones imported successfully. They are now visible in the Phones list and will be
          provisioned on their next registration.
        </Alert>
      )}

      {/* Instructions */}
      <Card sx={{ mb: 3 }}>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            CSV Format Instructions
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Prepare a CSV file with a header row followed by one phone per row. Required columns are
            marked with an asterisk. Extra columns are ignored.
          </Typography>

          <TableContainer component={Paper} variant="outlined" sx={{ mb: 3 }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Column</TableCell>
                  <TableCell>Required</TableCell>
                  <TableCell>Description</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {CSV_COLUMNS.map((col) => (
                  <TableRow key={col.field}>
                    <TableCell>
                      <Typography variant="caption" fontFamily="monospace" fontWeight={600}>
                        {col.field}
                      </Typography>
                    </TableCell>
                    <TableCell>
                      {col.required ? (
                        <Chip label="Required" size="small" color="error" />
                      ) : (
                        <Chip label="Optional" size="small" variant="outlined" />
                      )}
                    </TableCell>
                    <TableCell>
                      <Typography variant="body2">{col.description}</Typography>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>

          <Stack direction="row" alignItems="center" spacing={2}>
            <Button
              variant="outlined"
              startIcon={<DownloadIcon />}
              onClick={downloadTemplate}
            >
              Download CSV Template
            </Button>
            <Typography variant="body2" color="text.secondary">
              The template includes 3 example rows with all available columns.
            </Typography>
          </Stack>

          <Divider sx={{ my: 3 }} />

          <Typography variant="subtitle2" gutterBottom>
            Import Process
          </Typography>
          <Stack spacing={1}>
            {[
              'Prepare your CSV file following the format above.',
              'Click "Validate (Dry Run)" to check for errors without importing.',
              'Review any validation errors and fix them in your CSV.',
              'Once validation passes with 0 errors, click "Import N Phones" to commit.',
              'Imported phones will appear in the Phones list immediately.',
            ].map((step, idx) => (
              <Stack key={idx} direction="row" spacing={1.5} alignItems="flex-start">
                <Chip label={idx + 1} size="small" color="primary" sx={{ minWidth: 32 }} />
                <Typography variant="body2">{step}</Typography>
              </Stack>
            ))}
          </Stack>
        </CardContent>
      </Card>

      {/* CSV Importer Component */}
      <Card>
        <CardContent>
          <Typography variant="h6" gutterBottom>
            Upload & Import
          </Typography>
          <CSVImporter onSuccess={() => setImportSuccess(true)} />
        </CardContent>
      </Card>
    </Box>
  )
}
