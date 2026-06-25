import { Grid, Card, CardContent, Typography, Box, Stack, CircularProgress } from '@mui/material'
import PhoneIcon from '@mui/icons-material/Phone'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import HelpIcon from '@mui/icons-material/Help'
import LayersIcon from '@mui/icons-material/Layers'
import { useQuery } from '@tanstack/react-query'
import { phonesApi } from '../api/phones'
import StatusChip from '../components/common/StatusChip'
import type { PhoneStatus } from '../types/phone'

function StatCard({
  title,
  value,
  icon,
  color,
}: {
  title: string
  value: number | string
  icon: React.ReactNode
  color: string
}) {
  return (
    <Card sx={{ height: '100%' }}>
      <CardContent>
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Box>
            <Typography variant="h4" fontWeight={700} color={color}>{value}</Typography>
            <Typography variant="body2" color="text.secondary">{title}</Typography>
          </Box>
          <Box sx={{ color, opacity: 0.8 }}>{icon}</Box>
        </Stack>
      </CardContent>
    </Card>
  )
}

export default function Dashboard() {
  const { data: phonesData, isLoading } = useQuery({
    queryKey: ['phones', 'dashboard'],
    queryFn: () => phonesApi.list({ page: 1, page_size: 10 }),
  })

  const phones = phonesData?.items || []
  const total = phonesData?.total || 0
  const provisioned = phones.filter(
    (p) => p.status === 'Provisioned' || p.status === 'Deployed',
  ).length
  const unassigned = phones.filter(
    (p) => p.status === 'Discovered' || p.status === 'Staged',
  ).length
  const pages = phonesData?.pages || 1
  const page = phonesData?.page || 1

  return (
    <Box>
      <Typography variant="h5" gutterBottom>
        Dashboard
      </Typography>

      {isLoading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', mt: 6 }}>
          <CircularProgress />
        </Box>
      ) : (
        <>
          <Grid container spacing={3} sx={{ mb: 4 }}>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard
                title="Total Phones"
                value={total}
                icon={<PhoneIcon sx={{ fontSize: 40 }} />}
                color="primary.main"
              />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard
                title="Provisioned / Deployed"
                value={provisioned}
                icon={<CheckCircleIcon sx={{ fontSize: 40 }} />}
                color="success.main"
              />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard
                title="Unassigned"
                value={unassigned}
                icon={<HelpIcon sx={{ fontSize: 40 }} />}
                color="warning.main"
              />
            </Grid>
            <Grid item xs={12} sm={6} md={3}>
              <StatCard
                title="Pages (current/total)"
                value={`${page} / ${pages}`}
                icon={<LayersIcon sx={{ fontSize: 40 }} />}
                color="info.main"
              />
            </Grid>
          </Grid>

          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>
                Recent Phones
              </Typography>
              {phones.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No phones found. Add your first phone to get started.
                </Typography>
              ) : (
                phones.map((phone) => (
                  <Stack
                    key={phone.id}
                    direction="row"
                    spacing={2}
                    alignItems="center"
                    sx={{
                      py: 1,
                      borderBottom: '1px solid',
                      borderColor: 'divider',
                      '&:last-child': { borderBottom: 'none' },
                    }}
                  >
                    <Typography variant="body2" fontFamily="monospace" sx={{ minWidth: 140 }}>
                      {phone.mac_address}
                    </Typography>
                    <Typography variant="body2" sx={{ minWidth: 80 }}>
                      {phone.model}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ flex: 1 }}>
                      {phone.display_name || phone.extension || '—'}
                    </Typography>
                    <StatusChip status={phone.status as PhoneStatus} />
                  </Stack>
                ))
              )}
            </CardContent>
          </Card>
        </>
      )}
    </Box>
  )
}
