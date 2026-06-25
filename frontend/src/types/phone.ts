export type PhoneModel = 'VVX250' | 'VVX350' | 'VVX410' | 'VVX450' | 'VVX501' | 'VVX601'
export type PhoneStatus = 'Discovered' | 'Staged' | 'Assigned' | 'Provisioned' | 'Deployed' | 'Retired'

export interface Phone {
  id: string
  tenant_id: string
  tenant_name?: string
  mac_address: string
  serial_number: string | null
  model: PhoneModel
  extension: string | null
  display_name: string | null
  sip_user: string
  sip_domain: string
  sip_proxy: string | null
  sip_registrar: string | null
  sip_port: number
  sip_transport: string
  timezone: string
  template_id: string | null
  firmware_id: string | null
  vlan_id: number | null
  qos_dscp: number
  last_provision_at: string | null
  provision_count: number
  acs_device_id: string | null
  status: PhoneStatus
  notes: string | null
  config_overrides: Record<string, string | number | boolean> | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface BLFEntry {
  id: string
  phone_id: string
  tenant_id: string
  slot_index: number
  label: string | null
  target_uri: string
  type: string
  blf_type: string
  created_at: string
  updated_at: string
}

export interface SoftKey {
  id: string
  phone_id: string
  phone_state: 'onhook' | 'offhook' | 'incall'
  slot_index: number
  label: string
  action: string
  enabled: boolean
  created_at: string
  updated_at: string
}

export interface SpeedDial {
  id: string
  phone_id: string
  tenant_id: string
  position: number
  label: string | null
  number: string
  created_at: string
  updated_at: string
}

export interface ConfigRevision {
  id: string
  phone_id: string
  revision_number: number
  xml_content: string
  xml_sha256: string | null
  created_by: string | null
  created_at: string
  change_summary: string | null
}

export interface DiffResponse {
  revision_a: number
  revision_b: number
  diff_text: string
  added_lines: number
  removed_lines: number
}
