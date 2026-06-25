import { Chip } from '@mui/material'
import type { PhoneStatus } from '../../types/phone'

const statusColors: Record<PhoneStatus, 'default' | 'primary' | 'secondary' | 'error' | 'info' | 'success' | 'warning'> = {
  Discovered: 'default',
  Staged: 'info',
  Assigned: 'warning',
  Provisioned: 'primary',
  Deployed: 'success',
  Retired: 'error',
}

export default function StatusChip({ status }: { status: PhoneStatus }) {
  return <Chip label={status} color={statusColors[status] || 'default'} size="small" />
}
