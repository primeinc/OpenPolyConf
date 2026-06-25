export interface PaginatedResponse<T> {
  items: T[]
  total: number
  page: number
  page_size: number
  pages: number
}

export interface ApiError {
  detail: string
  code?: string
}

export interface Firmware {
  id: string
  tenant_id: string | null
  model: string
  version: string
  filename: string
  file_size: number | null
  sha256: string | null
  is_active: boolean
  uploaded_by: string | null
  created_at: string
  updated_at: string
}

export interface FirmwarePackage {
  id: string
  name: string
  version: string
  notes: string | null
  storage_path: string
  bootstrap_cfg_exists: boolean
  sip_ld_exists: boolean
  sip_ver_exists: boolean
  file_count: number
  zip_size: number | null
  is_active: boolean
  uploaded_by: string | null
  created_at: string
  updated_at: string
}

export interface Template {
  id: string
  tenant_id: string | null
  name: string
  description: string | null
  model_filter: string[]
  parent_id: string | null
  firmware_id: string | null
  firmware_package_id: string | null
  config_data: Record<string, unknown>
  is_default: boolean
  created_at: string
  updated_at: string
}

export interface AuditLog {
  id: string
  tenant_id: string | null
  user_id: string | null
  action: string
  resource_type: string | null
  resource_id: string | null
  details: Record<string, unknown> | null
  ip_address: string | null
  user_agent: string | null
  created_at: string
}

export interface BackupJob {
  id: string
  tenant_id: string | null
  status: 'pending' | 'running' | 'completed' | 'failed'
  backup_type: string
  destination: string
  archive_path: string | null
  file_size: number | null
  started_at: string | null
  completed_at: string | null
  error_message: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface ACSDevice {
  _id: string
  DeviceID?: {
    Manufacturer?: string
    OUI?: string
    ProductClass?: string
    SerialNumber?: string
  }
  InternetGatewayDevice?: {
    DeviceInfo?: {
      SoftwareVersion?: { _value: string }
      HardwareVersion?: { _value: string }
      UpTime?: { _value: number }
    }
  }
  _lastInform?: string
  _registered?: string
}
