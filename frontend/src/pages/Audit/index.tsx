import { useState } from 'react'
import {
  Box,
  Typography,
  Card,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableContainer,
  TablePagination,
  Stack,
  Chip,
  CircularProgress,
  TextField,
  Collapse,
  IconButton,
  Tooltip,
  Paper,
} from '@mui/material'
import RefreshIcon from '@mui/icons-material/Refresh'
import KeyboardArrowDownIcon from '@mui/icons-material/KeyboardArrowDown'
import KeyboardArrowUpIcon from '@mui/icons-material/KeyboardArrowUp'
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import apiClient from '../../api/client'
import type { AuditLog } from '../../types/api'
import { usePagination } from '../../hooks/usePagination'

interface AuditResponse {
  items: AuditLog[]
  total: number
  page: number
  page_size: number
  pages: number
}

const auditApi = {
  async list(params: {
    page: number
    page_size: number
    action?: string
    user_id?: string
    date_from?: string
    date_to?: string
  }): Promise<AuditResponse> {
    const res = await apiClient.get('/audit', { params })
    return res.data
  },
}

const actionColors: Record<string, 'default' | 'primary' | 'success' | 'error' | 'warning' | 'info'> = {
  create: 'success',
  update: 'primary',
  delete: 'error',
  login: 'info',
  logout: 'default',
  bulk_import: 'warning',
  rollback: 'warning',
}

function getActionColor(action: string): 'default' | 'primary' | 'success' | 'error' | 'warning' | 'info' {
  const key = Object.keys(actionColors).find((k) => action.toLowerCase().includes(k))
  return key ? actionColors[key] : 'default'
}

function AuditRow({ log }: { log: AuditLog }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <TableRow
        hover
        sx={{ cursor: log.details ? 'pointer' : 'default', '& > *': { borderBottom: 'unset' } }}
        onClick={() => log.details && setOpen(!open)}
      >
        <TableCell sx={{ width: 32 }}>
          {log.details && (
            <IconButton size="small">
              {open ? <KeyboardArrowUpIcon fontSize="small" /> : <KeyboardArrowDownIcon fontSize="small" />}
            </IconButton>
          )}
        </TableCell>
        <TableCell>
          <Typography variant="caption">
            {format(new Date(log.created_at), 'MMM d, yyyy HH:mm:ss')}
          </Typography>
        </TableCell>
        <TableCell>
          <Typography variant="body2">{log.user_id || '—'}</Typography>
        </TableCell>
        <TableCell>
          <Chip label={log.action} size="small" color={getActionColor(log.action)} />
        </TableCell>
        <TableCell>
          {log.resource_type && (
            <Stack direction="row" spacing={0.5} alignItems="center">
              <Typography variant="body2">{log.resource_type}</Typography>
              {log.resource_id && (
                <Typography variant="caption" color="text.secondary" fontFamily="monospace">
                  {log.resource_id.substring(0, 8)}…
                </Typography>
              )}
            </Stack>
          )}
        </TableCell>
        <TableCell>
          <Typography variant="caption" fontFamily="monospace">
            {log.ip_address || '—'}
          </Typography>
        </TableCell>
      </TableRow>
      {log.details && (
        <TableRow>
          <TableCell colSpan={6} sx={{ py: 0 }}>
            <Collapse in={open} timeout="auto" unmountOnExit>
              <Paper
                variant="outlined"
                sx={{
                  m: 1,
                  p: 2,
                  bgcolor: 'grey.50',
                  fontFamily: 'monospace',
                  fontSize: '0.75rem',
                  whiteSpace: 'pre-wrap',
                  overflowX: 'auto',
                  maxHeight: 300,
                }}
              >
                {JSON.stringify(log.details, null, 2)}
              </Paper>
            </Collapse>
          </TableCell>
        </TableRow>
      )}
    </>
  )
}

export default function AuditPage() {
  const { page, pageSize, setPage, setPageSize } = usePagination(50)
  const [actionFilter, setActionFilter] = useState('')
  const [userFilter, setUserFilter] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  const queryParams = {
    page,
    page_size: pageSize,
    ...(actionFilter ? { action: actionFilter } : {}),
    ...(userFilter ? { user_id: userFilter } : {}),
    ...(dateFrom ? { date_from: dateFrom } : {}),
    ...(dateTo ? { date_to: dateTo } : {}),
  }

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['audit', queryParams],
    queryFn: () => auditApi.list(queryParams),
  })

  const logs = data?.items || []
  const total = data?.total || 0

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Typography variant="h5">Audit Log</Typography>
        <Tooltip title="Refresh">
          <IconButton onClick={() => refetch()}>
            <RefreshIcon />
          </IconButton>
        </Tooltip>
      </Stack>

      {/* Filter Bar */}
      <Card sx={{ mb: 2, p: 2 }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} flexWrap="wrap" useFlexGap>
          <TextField
            size="small"
            label="Action"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value)
              setPage(1)
            }}
            placeholder="e.g. create, update, login"
            sx={{ minWidth: 200 }}
          />
          <TextField
            size="small"
            label="User ID"
            value={userFilter}
            onChange={(e) => {
              setUserFilter(e.target.value)
              setPage(1)
            }}
            placeholder="UUID or partial"
            sx={{ minWidth: 200 }}
          />
          <TextField
            size="small"
            label="From"
            type="datetime-local"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value)
              setPage(1)
            }}
            InputLabelProps={{ shrink: true }}
            sx={{ minWidth: 200 }}
          />
          <TextField
            size="small"
            label="To"
            type="datetime-local"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value)
              setPage(1)
            }}
            InputLabelProps={{ shrink: true }}
            sx={{ minWidth: 200 }}
          />
        </Stack>
      </Card>

      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: 32 }} />
                <TableCell>Timestamp</TableCell>
                <TableCell>User</TableCell>
                <TableCell>Action</TableCell>
                <TableCell>Resource</TableCell>
                <TableCell>IP Address</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                    <CircularProgress size={32} />
                  </TableCell>
                </TableRow>
              ) : logs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 4, color: 'text.secondary' }}>
                    No audit log entries found.
                  </TableCell>
                </TableRow>
              ) : (
                logs.map((log) => <AuditRow key={log.id} log={log} />)
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          component="div"
          count={total}
          page={page - 1}
          rowsPerPage={pageSize}
          onPageChange={(_, p) => setPage(p + 1)}
          onRowsPerPageChange={(e) => {
            setPageSize(Number(e.target.value))
            setPage(1)
          }}
          rowsPerPageOptions={[25, 50, 100]}
        />
      </Card>
    </Box>
  )
}
