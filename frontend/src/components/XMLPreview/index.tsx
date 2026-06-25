import { useState } from 'react'
import Editor, { DiffEditor } from '@monaco-editor/react'
import { Box, Button, Stack, Select, MenuItem, FormControl, InputLabel, Typography, CircularProgress } from '@mui/material'
import DownloadIcon from '@mui/icons-material/Download'

interface XMLPreviewProps {
  xmlContent: string
  revisions?: Array<{ revision_number: number; created_at: string; change_summary?: string }>
  onRevisionSelect?: (rev: number) => Promise<string>
}

export default function XMLPreview({ xmlContent, revisions = [], onRevisionSelect }: XMLPreviewProps) {
  const [compareRev, setCompareRev] = useState<number | ''>('')
  const [compareXml, setCompareXml] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleCompare = async (rev: number) => {
    setCompareRev(rev)
    if (onRevisionSelect) {
      setLoading(true)
      try {
        const xml = await onRevisionSelect(rev)
        setCompareXml(xml)
      } finally {
        setLoading(false)
      }
    }
  }

  const handleDownload = () => {
    const blob = new Blob([xmlContent], { type: 'text/xml' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'config.cfg'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Box>
      <Stack direction="row" spacing={2} alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="subtitle2">XML Configuration Preview</Typography>
        <Box sx={{ flexGrow: 1 }} />
        {revisions.length > 0 && (
          <FormControl size="small" sx={{ minWidth: 200 }}>
            <InputLabel>Compare with revision</InputLabel>
            <Select
              value={compareRev}
              label="Compare with revision"
              onChange={(e) => handleCompare(Number(e.target.value))}
            >
              <MenuItem value="">— None —</MenuItem>
              {revisions.map((r) => (
                <MenuItem key={r.revision_number} value={r.revision_number}>
                  Rev {r.revision_number} — {new Date(r.created_at).toLocaleDateString()}
                </MenuItem>
              ))}
            </Select>
          </FormControl>
        )}
        <Button size="small" startIcon={<DownloadIcon />} onClick={handleDownload}>Download</Button>
      </Stack>

      {loading && <CircularProgress size={24} />}

      {compareXml ? (
        <DiffEditor
          height="500px"
          language="xml"
          original={compareXml}
          modified={xmlContent}
          options={{ readOnly: true, minimap: { enabled: false }, wordWrap: 'on' }}
        />
      ) : (
        <Editor
          height="500px"
          language="xml"
          value={xmlContent}
          options={{ readOnly: true, minimap: { enabled: false }, wordWrap: 'on', scrollBeyondLastLine: false }}
        />
      )}
    </Box>
  )
}
