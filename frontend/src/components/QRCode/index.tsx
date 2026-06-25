import { QRCodeSVG } from 'qrcode.react'
import { Box, Typography, IconButton, Tooltip } from '@mui/material'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'

interface QRCodeDisplayProps {
  value: string
  label?: string
  size?: number
}

export default function QRCodeDisplay({ value, label, size = 128 }: QRCodeDisplayProps) {
  const handleCopy = () => {
    navigator.clipboard.writeText(value)
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1 }}>
      <QRCodeSVG value={value} size={size} level="M" />
      {label && <Typography variant="caption" color="text.secondary">{label}</Typography>}
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
        <Typography variant="caption" sx={{ maxWidth: 250, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {value}
        </Typography>
        <Tooltip title="Copy">
          <IconButton size="small" onClick={handleCopy}>
            <ContentCopyIcon fontSize="small" />
          </IconButton>
        </Tooltip>
      </Box>
    </Box>
  )
}
