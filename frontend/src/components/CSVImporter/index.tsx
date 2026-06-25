import { useState, useCallback } from 'react'
import { useDropzone } from 'react-dropzone'
import {
  Box, Typography, Button, Alert, Table, TableHead, TableBody, TableRow, TableCell,
  TableContainer, Paper, CircularProgress, Chip, Stack,
} from '@mui/material'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import { phonesApi } from '../../api/phones'

interface CSVImporterProps {
  onSuccess?: () => void
}

export default function CSVImporter({ onSuccess }: CSVImporterProps) {
  const [file, setFile] = useState<File | null>(null)
  const [dryRunResult, setDryRunResult] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [committed, setCommitted] = useState(false)

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const f = acceptedFiles[0]
    if (f) {
      setFile(f)
      setDryRunResult(null)
      setCommitted(false)
      setError(null)
    }
  }, [])

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: { 'text/csv': ['.csv'] },
    maxFiles: 1,
  })

  const handleDryRun = async () => {
    if (!file) return
    setLoading(true)
    setError(null)
    try {
      const result = await phonesApi.bulkImport(file, true)
      setDryRunResult(result)
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Dry run failed')
    } finally {
      setLoading(false)
    }
  }

  const handleCommit = async () => {
    if (!file) return
    setLoading(true)
    setError(null)
    try {
      const result = await phonesApi.bulkImport(file, false)
      setDryRunResult(result)
      setCommitted(true)
      onSuccess?.()
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Import failed')
    } finally {
      setLoading(false)
    }
  }

  return (
    <Box>
      {/* Drop zone */}
      <Box
        {...getRootProps()}
        sx={{
          border: '2px dashed',
          borderColor: isDragActive ? 'primary.main' : 'grey.400',
          borderRadius: 2,
          p: 4,
          textAlign: 'center',
          cursor: 'pointer',
          bgcolor: isDragActive ? 'action.hover' : 'background.paper',
          mb: 2,
        }}
      >
        <input {...getInputProps()} />
        <UploadFileIcon sx={{ fontSize: 48, color: 'text.secondary', mb: 1 }} />
        <Typography>{isDragActive ? 'Drop CSV here' : 'Drag & drop a CSV file, or click to select'}</Typography>
        {file && <Chip label={file.name} color="primary" sx={{ mt: 1 }} />}
      </Box>

      <Stack direction="row" spacing={2}>
        <Button variant="outlined" onClick={handleDryRun} disabled={!file || loading}>
          {loading ? <CircularProgress size={20} /> : 'Validate (Dry Run)'}
        </Button>
        {dryRunResult && dryRunResult.invalid_rows === 0 && !committed && (
          <Button variant="contained" color="success" onClick={handleCommit} disabled={loading}>
            Import {dryRunResult.valid_rows} Phones
          </Button>
        )}
      </Stack>

      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}

      {dryRunResult && (
        <Box sx={{ mt: 3 }}>
          <Stack direction="row" spacing={2} sx={{ mb: 2 }}>
            <Chip label={`Total: ${dryRunResult.total_rows}`} />
            <Chip label={`Valid: ${dryRunResult.valid_rows}`} color="success" />
            <Chip label={`Errors: ${dryRunResult.invalid_rows}`} color={dryRunResult.invalid_rows > 0 ? 'error' : 'default'} />
            {committed && <Chip label={`Imported: ${dryRunResult.imported_count}`} color="primary" />}
          </Stack>

          {dryRunResult.errors.length > 0 && (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Row</TableCell>
                    <TableCell>MAC Address</TableCell>
                    <TableCell>Errors</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {dryRunResult.errors.map((err: any, idx: number) => (
                    <TableRow key={idx}>
                      <TableCell>{err.row}</TableCell>
                      <TableCell>{err.mac_address || '—'}</TableCell>
                      <TableCell>{err.errors.join(', ')}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Box>
      )}
    </Box>
  )
}
