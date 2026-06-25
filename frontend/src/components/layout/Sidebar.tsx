import { useNavigate, useLocation } from 'react-router-dom'
import {
  Box, List, ListItem, ListItemButton, ListItemIcon, ListItemText,
  Divider, Typography, Toolbar,
} from '@mui/material'
import OpcLogo from '../common/OpcLogo'
import DashboardIcon from '@mui/icons-material/Dashboard'
import PhoneIcon from '@mui/icons-material/Phone'
import SettingsInputAntennaIcon from '@mui/icons-material/SettingsInputAntenna'
import FirmwareIcon from '@mui/icons-material/SystemUpdate'
import TemplateIcon from '@mui/icons-material/Description'
import BusinessIcon from '@mui/icons-material/Business'
import PeopleIcon from '@mui/icons-material/People'
import HistoryIcon from '@mui/icons-material/History'
import BackupIcon from '@mui/icons-material/Backup'
import DevicesIcon from '@mui/icons-material/Devices'
import HelpIcon from '@mui/icons-material/Help'
import UploadFileIcon from '@mui/icons-material/UploadFile'
import { useAuth } from '../../hooks/useAuth'

const navItems = [
  { label: 'Dashboard', path: '/', icon: <DashboardIcon /> },
  { divider: true, label: 'Phones' },
  { label: 'Phones', path: '/phones', icon: <PhoneIcon /> },
  { label: 'Bulk Import', path: '/bulk-import', icon: <UploadFileIcon /> },
  { divider: true, label: 'Configuration' },
  { label: 'Templates', path: '/templates', icon: <TemplateIcon /> },
  { label: 'Firmware', path: '/firmware-packages', icon: <FirmwareIcon /> },
  { divider: true, label: 'Administration' },
  { label: 'Tenants', path: '/tenants', icon: <BusinessIcon />, adminOnly: true },
  { label: 'Users', path: '/users', icon: <PeopleIcon /> },
  { label: 'Audit Log', path: '/audit', icon: <HistoryIcon /> },
  { label: 'Backup & Restore', path: '/backup', icon: <BackupIcon /> },
  { divider: true, label: 'Setup' },
  { label: 'Setup Guide', path: '/setup', icon: <HelpIcon /> },
  { label: 'ACS Devices', path: '/acs-devices', icon: <DevicesIcon /> },
]

interface SidebarProps {
  onClose?: () => void
}

export default function Sidebar({ onClose }: SidebarProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { isGlobalAdmin } = useAuth()

  const handleNav = (path: string) => {
    navigate(path)
    onClose?.()
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Toolbar sx={{ justifyContent: 'center' }}>
        <OpcLogo width={180} openColor="#0f172a" polyColor="#0891b2" confColor="#0f172a" />
      </Toolbar>
      <Divider />
      <List sx={{ flexGrow: 1, pt: 1 }}>
        {navItems.map((item, idx) => {
          if ('divider' in item && item.divider) {
            return (
              <Box key={idx}>
                <Divider sx={{ mt: 1 }} />
                <Typography
                  variant="caption"
                  sx={{ px: 2, pt: 1, pb: 0.5, display: 'block', color: 'text.secondary', fontWeight: 600, textTransform: 'uppercase', fontSize: '0.65rem' }}
                >
                  {item.label}
                </Typography>
              </Box>
            )
          }
          if ('adminOnly' in item && item.adminOnly && !isGlobalAdmin) return null
          const isActive = 'path' in item && (item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path as string))
          return (
            <ListItem key={idx} disablePadding>
              <ListItemButton
                selected={isActive}
                onClick={() => 'path' in item && handleNav(item.path as string)}
                sx={{ borderRadius: 1, mx: 1, mb: 0.25 }}
              >
                <ListItemIcon sx={{ minWidth: 36, color: isActive ? 'primary.main' : 'inherit' }}>
                  {'icon' in item ? item.icon : null}
                </ListItemIcon>
                <ListItemText
                  primary={'label' in item ? item.label : ''}
                  primaryTypographyProps={{ fontSize: '0.875rem', fontWeight: isActive ? 600 : 400 }}
                />
              </ListItemButton>
            </ListItem>
          )
        })}
      </List>
    </Box>
  )
}
