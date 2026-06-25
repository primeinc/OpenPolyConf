import { Box, Typography } from '@mui/material'
import type { BLFEntry, SoftKey } from '../../types/phone'

// Button placement pending — user will direct coordinates.

interface Props {
  entries:           Partial<BLFEntry>[]
  onChange:          (entries: Partial<BLFEntry>[]) => void
  softKeys?:         Partial<SoftKey>[]
  onSoftKeysChange?: (sks: Partial<SoftKey>[]) => void
  phoneExtension?:   string | null
  phoneDisplayName?: string | null
}

export default function VVX450Visual({ }: Props) {
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
      <Box sx={{ position: 'relative', display: 'inline-block', maxWidth: 452, width: '100%', lineHeight: 0, userSelect: 'none' }}>
        <img
          src="/phones/vvx450-white-fixed.png"
          alt="Polycom VVX 450"
          style={{ display: 'block', width: '100%', height: 'auto' }}
          draggable={false}
        />
      </Box>
      <Typography variant="caption" color="text.disabled" sx={{ mt: 1 }}>
        VVX 450 — button layout coming soon
      </Typography>
    </Box>
  )
}
