export interface Tenant {
  id: string
  slug: string
  name: string
  description: string | null
  logo_url: string | null
  default_sip_server: string | null
  default_sip_port: number
  default_transport: string
  is_active: boolean
  firmware_package_id: string | null
  settings: Record<string, unknown>
  created_at: string
  updated_at: string
}
