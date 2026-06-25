import { ThemeProvider, CssBaseline } from '@mui/material'
import { Routes, Route, Navigate } from 'react-router-dom'
import theme from './theme'
import AppShell from './components/layout/AppShell'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import PhonesPage from './pages/Phones'
import PhoneEditPage from './pages/Phones/PhoneEdit'
import TemplatesPage from './pages/Templates'
import FirmwarePackagesPage from './pages/FirmwarePackages'
import TenantsPage from './pages/Tenants'
import UsersPage from './pages/Users'
import AuditPage from './pages/Audit'
import BackupPage from './pages/Backup'
import ACSDevicesPage from './pages/ACSDevices'
import SetupPage from './pages/Setup'
import BulkImportPage from './pages/BulkImport'
import { useAppSelector } from './store'

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const token = useAppSelector((s) => s.auth.accessToken)
  return token ? <>{children}</> : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route
          path="/"
          element={
            <PrivateRoute>
              <AppShell />
            </PrivateRoute>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="phones" element={<PhonesPage />} />
          <Route path="phones/:id/edit" element={<PhoneEditPage />} />
          <Route path="phones/new" element={<PhoneEditPage />} />
          <Route path="templates" element={<TemplatesPage />} />
          <Route path="firmware" element={<Navigate to="/firmware-packages" replace />} />
          <Route path="firmware-packages" element={<FirmwarePackagesPage />} />
          <Route path="tenants" element={<TenantsPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="audit" element={<AuditPage />} />
          <Route path="backup" element={<BackupPage />} />
          <Route path="acs-devices" element={<ACSDevicesPage />} />
          <Route path="setup" element={<SetupPage />} />
          <Route path="acs-setup" element={<Navigate to="/setup" replace />} />
          <Route path="setup-guides" element={<Navigate to="/setup" replace />} />
          <Route path="bulk-import" element={<BulkImportPage />} />
        </Route>
      </Routes>
    </ThemeProvider>
  )
}
