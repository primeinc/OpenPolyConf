import { useState } from 'react'
import {
  Box,
  Typography,
  Button,
  Card,
  CardContent,
  CardActions,
  Grid,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableContainer,
  IconButton,
  Tooltip,
  Stack,
  Chip,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  FormControlLabel,
  Switch,
  Alert,
  Tab,
  Tabs,
  Divider,
} from '@mui/material'
import AddIcon from '@mui/icons-material/Add'
import EditIcon from '@mui/icons-material/Edit'
import DeleteIcon from '@mui/icons-material/Delete'
import RefreshIcon from '@mui/icons-material/Refresh'
import StarIcon from '@mui/icons-material/Star'
import CodeIcon from '@mui/icons-material/Code'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import Editor from '@monaco-editor/react'
import apiClient from '../../api/client'
import type { Template, FirmwarePackage } from '../../types/api'
import ConfirmDialog from '../../components/common/ConfirmDialog'
import { useAppDispatch } from '../../store'
import { showNotification } from '../../store/uiSlice'
import { useAuth } from '../../hooks/useAuth'

const MODEL_NAMES = ['VVX250', 'VVX350', 'VVX410', 'VVX450', 'VVX501', 'VVX601']

const PHONE_MODELS = ['VVX250', 'VVX350', 'VVX410', 'VVX450', 'VVX501', 'VVX601']
const TONE_COUNTRIES = [
  'United States', 'Canada', 'United Kingdom', 'Australia', 'Germany',
  'France', 'Italy', 'Spain', 'Netherlands', 'Belgium', 'Sweden',
  'Norway', 'Denmark', 'Finland', 'Japan', 'China', 'India',
]

const templatesApi = {
  async list(): Promise<Template[]> {
    const res = await apiClient.get('/templates')
    return res.data.items ?? res.data
  },
  async create(data: Partial<Template>): Promise<Template> {
    const res = await apiClient.post('/templates', data)
    return res.data
  },
  async update(id: string, data: Partial<Template>): Promise<Template> {
    const res = await apiClient.put(`/templates/${id}`, data)
    return res.data
  },
  async delete(id: string): Promise<void> {
    await apiClient.delete(`/templates/${id}`)
  },
}

interface TemplateFormState {
  // Meta
  name: string
  description: string
  model_filter: string[]
  parent_id: string
  firmware_package_id: string
  is_default: boolean
  // SIP core
  sip_domain: string
  sip_proxy: string
  sip_registrar: string
  sip_port: string
  sip_transport: string
  outbound_proxy: string
  reg_expires: string
  calls_per_line: string
  ring_type: string
  // DTMF
  dtmf_rfc2833: string
  dtmf_payload: string
  // Call control
  call_waiting: string
  call_waiting_ring: string
  server_dnd: string
  server_cf: string
  // Call park / hold / MOH
  park_string: string
  park_retrieve_string: string
  lcr_string: string
  moh_uri: string
  hold_reminder: string
  hold_reminder_period: string
  hold_reminder_delay: string
  // Codecs (priority 1=best, 0=disabled)
  codec_g722: string
  codec_g711u: string
  codec_g711a: string
  codec_g729: string
  codec_g722_1c: string
  // Extended codecs
  codec_g719_32: string
  codec_g719_48: string
  codec_g719_64: string
  codec_ilbc_13: string
  codec_ilbc_15: string
  codec_siren7_16: string
  codec_siren7_24: string
  codec_siren7_32: string
  codec_silk_8: string
  codec_silk_12: string
  codec_silk_16: string
  codec_silk_24: string
  // Audio
  vad_enabled: boolean
  echo_cancel: boolean
  tone_country: string
  // Features
  dnd_enable: boolean
  forward_enable: boolean
  pickup_enable: boolean
  group_pickup: boolean
  mwi_enable: boolean
  presence_enable: boolean
  auto_answer: boolean
  intercom_enable: boolean
  paging_enable: boolean
  recording_enable: boolean
  anon_block: boolean
  cfwd_na_timeout: string
  dtmf_rtp: boolean
  efk_enabled: string
  power_saving: string
  url_dialing: string
  cfwd_all: string
  cfwd_busy: string
  cfwd_na: string
  // Features extras
  voicemail_enable: string
  mwi_visible: string
  mwi_backlight: string
  persistent_mute: string
  // PTT
  ptt_enable: string
  ptt_address: string
  ptt_port: string
  ptt_codec: string
  ptt_channels: string
  // Network / Time / QoS
  ntp_server: string
  prov_polling_period: string
  syslog_server: string
  syslog_port: string
  vlan_priority: string
  sip_dscp: string
  rtp_port_start: string
  rtp_port_end: string
  nat_keepalive: string
  gmt_offset: string
  failover_timeout: string
  // Locale
  time_24hour: string
  date_format: string
  phone_language: string
  // Security
  srtp_enable: string
  srtp_offer: string
  srtp_require: string
  srtp_hmac80: string
  srtp_hmac32: string
  http_enabled: string
  admin_password: string
  dot1x_enabled: string
  dot1x_eap: string
  dot1x_identity: string
  dot1x_password: string
  syslog_transport: string
  log_level: string
  log_file_size: string
  log_tr069_level: string
  // LDAP / Directory
  ldap_server: string
  ldap_port: string
  ldap_transport: string
  ldap_base_dn: string
  ldap_scope: string
  ldap_user: string
  ldap_password: string
  ldap_filter: string
  ldap_page_size: string
  ldap_bg_sync: string
  ldap_sync_period: string
  local_contacts_max: string
  local_dir_readonly: string
}

const defaultForm: TemplateFormState = {
  name: '', description: '', model_filter: [], parent_id: '', firmware_package_id: '', is_default: false,
  sip_domain: '', sip_proxy: '', sip_registrar: '', sip_port: '', sip_transport: '',
  outbound_proxy: '', reg_expires: '', calls_per_line: '', ring_type: '',
  dtmf_rfc2833: '', dtmf_payload: '',
  call_waiting: '', call_waiting_ring: '', server_dnd: '', server_cf: '',
  park_string: '', park_retrieve_string: '', lcr_string: '', moh_uri: '',
  hold_reminder: '', hold_reminder_period: '', hold_reminder_delay: '',
  codec_g722: '', codec_g711u: '', codec_g711a: '', codec_g729: '', codec_g722_1c: '',
  codec_g719_32: '', codec_g719_48: '', codec_g719_64: '',
  codec_ilbc_13: '', codec_ilbc_15: '',
  codec_siren7_16: '', codec_siren7_24: '', codec_siren7_32: '',
  codec_silk_8: '', codec_silk_12: '', codec_silk_16: '', codec_silk_24: '',
  vad_enabled: false, echo_cancel: true, tone_country: '',
  dnd_enable: true, forward_enable: true, pickup_enable: true, group_pickup: true,
  mwi_enable: true, presence_enable: true, auto_answer: false, intercom_enable: false,
  paging_enable: false, recording_enable: false, anon_block: false,
  cfwd_na_timeout: '', dtmf_rtp: true,
  efk_enabled: '', power_saving: '', url_dialing: '',
  cfwd_all: '', cfwd_busy: '', cfwd_na: '',
  voicemail_enable: '', mwi_visible: '', mwi_backlight: '', persistent_mute: '',
  ptt_enable: '', ptt_address: '', ptt_port: '', ptt_codec: '', ptt_channels: '',
  ntp_server: '', prov_polling_period: '', syslog_server: '', syslog_port: '',
  vlan_priority: '', sip_dscp: '', rtp_port_start: '', rtp_port_end: '', nat_keepalive: '',
  gmt_offset: '', failover_timeout: '',
  time_24hour: '', date_format: '', phone_language: '',
  srtp_enable: '', srtp_offer: '', srtp_require: '', srtp_hmac80: '', srtp_hmac32: '',
  http_enabled: '', admin_password: '',
  dot1x_enabled: '', dot1x_eap: '', dot1x_identity: '', dot1x_password: '',
  syslog_transport: '', log_level: '', log_file_size: '', log_tr069_level: '',
  ldap_server: '', ldap_port: '', ldap_transport: '', ldap_base_dn: '', ldap_scope: '',
  ldap_user: '', ldap_password: '', ldap_filter: '', ldap_page_size: '',
  ldap_bg_sync: '', ldap_sync_period: '', local_contacts_max: '', local_dir_readonly: '',
}

function cdBool(cd: Record<string, unknown>, key: string, defaultVal: boolean): boolean {
  if (!(key in cd)) return defaultVal
  const v = cd[key]
  return v === '1' || v === true || v === 1
}

function formToConfigData(form: TemplateFormState): Record<string, unknown> {
  const cd: Record<string, unknown> = {}
  // SIP core
  if (form.sip_domain) cd.sip_domain = form.sip_domain
  if (form.sip_proxy) cd.default_proxy = form.sip_proxy
  if (form.sip_registrar) cd.default_registrar = form.sip_registrar
  if (form.sip_port) cd.sip_port = Number(form.sip_port)
  if (form.sip_transport) cd.sip_transport = form.sip_transport
  if (form.outbound_proxy) cd.outbound_proxy = form.outbound_proxy
  if (form.reg_expires) cd.reg_expires = Number(form.reg_expires)
  if (form.calls_per_line) cd.calls_per_line = form.calls_per_line
  if (form.ring_type) cd.ring_type = form.ring_type
  // DTMF
  if (form.dtmf_rfc2833 !== '') cd.dtmf_rfc2833 = form.dtmf_rfc2833
  if (form.dtmf_payload !== '') cd.dtmf_payload = form.dtmf_payload
  // Call control
  if (form.call_waiting !== '') cd.call_waiting = form.call_waiting
  if (form.call_waiting_ring) cd.call_waiting_ring = form.call_waiting_ring
  if (form.server_dnd !== '') cd.server_dnd = form.server_dnd
  if (form.server_cf !== '') cd.server_cf = form.server_cf
  // Call park / hold / MOH
  if (form.park_string) cd.park_string = form.park_string
  if (form.park_retrieve_string) cd.park_retrieve_string = form.park_retrieve_string
  if (form.lcr_string) cd.lcr_string = form.lcr_string
  if (form.moh_uri) cd.moh_uri = form.moh_uri
  if (form.hold_reminder !== '') cd.hold_reminder = form.hold_reminder
  if (form.hold_reminder_period !== '') cd.hold_reminder_period = form.hold_reminder_period
  if (form.hold_reminder_delay !== '') cd.hold_reminder_delay = form.hold_reminder_delay
  // Codecs
  if (form.codec_g722 !== '') cd.codec_g722 = Number(form.codec_g722)
  if (form.codec_g711u !== '') cd.codec_g711u = Number(form.codec_g711u)
  if (form.codec_g711a !== '') cd.codec_g711a = Number(form.codec_g711a)
  if (form.codec_g729 !== '') cd.codec_g729 = Number(form.codec_g729)
  if (form.codec_g722_1c !== '') cd.codec_g722_1c = Number(form.codec_g722_1c)
  // Extended codecs
  if (form.codec_g719_32 !== '') cd.codec_g719_32 = Number(form.codec_g719_32)
  if (form.codec_g719_48 !== '') cd.codec_g719_48 = Number(form.codec_g719_48)
  if (form.codec_g719_64 !== '') cd.codec_g719_64 = Number(form.codec_g719_64)
  if (form.codec_ilbc_13 !== '') cd.codec_ilbc_13 = Number(form.codec_ilbc_13)
  if (form.codec_ilbc_15 !== '') cd.codec_ilbc_15 = Number(form.codec_ilbc_15)
  if (form.codec_siren7_16 !== '') cd.codec_siren7_16 = Number(form.codec_siren7_16)
  if (form.codec_siren7_24 !== '') cd.codec_siren7_24 = Number(form.codec_siren7_24)
  if (form.codec_siren7_32 !== '') cd.codec_siren7_32 = Number(form.codec_siren7_32)
  if (form.codec_silk_8 !== '') cd.codec_silk_8 = Number(form.codec_silk_8)
  if (form.codec_silk_12 !== '') cd.codec_silk_12 = Number(form.codec_silk_12)
  if (form.codec_silk_16 !== '') cd.codec_silk_16 = Number(form.codec_silk_16)
  if (form.codec_silk_24 !== '') cd.codec_silk_24 = Number(form.codec_silk_24)
  // Audio
  cd.vad_enabled = form.vad_enabled ? '1' : '0'
  cd.echo_cancel = form.echo_cancel ? '1' : '0'
  if (form.tone_country) cd.tone_country = form.tone_country
  // Features
  cd.dnd_enable = form.dnd_enable ? '1' : '0'
  cd.forward_enable = form.forward_enable ? '1' : '0'
  cd.pickup_enable = form.pickup_enable ? '1' : '0'
  cd.group_pickup = form.group_pickup ? '1' : '0'
  cd.mwi_enable = form.mwi_enable ? '1' : '0'
  cd.presence_enable = form.presence_enable ? '1' : '0'
  cd.auto_answer = form.auto_answer ? '1' : '0'
  cd.intercom_enable = form.intercom_enable ? '1' : '0'
  cd.paging_enable = form.paging_enable ? '1' : '0'
  cd.recording_enable = form.recording_enable ? '1' : '0'
  cd.anon_block = form.anon_block ? '1' : '0'
  cd.dtmf_rtp = form.dtmf_rtp ? '1' : '0'
  if (form.cfwd_na_timeout) cd.cfwd_na_timeout = Number(form.cfwd_na_timeout)
  if (form.efk_enabled !== '') cd.efk_enabled = form.efk_enabled
  if (form.power_saving !== '') cd.power_saving = form.power_saving
  if (form.url_dialing !== '') cd.url_dialing = form.url_dialing
  if (form.cfwd_all) cd.cfwd_all = form.cfwd_all
  if (form.cfwd_busy) cd.cfwd_busy = form.cfwd_busy
  if (form.cfwd_na) cd.cfwd_na = form.cfwd_na
  if (form.voicemail_enable !== '') cd.voicemail_enable = form.voicemail_enable
  if (form.mwi_visible !== '') cd.mwi_visible = form.mwi_visible
  if (form.mwi_backlight !== '') cd.mwi_backlight = form.mwi_backlight
  if (form.persistent_mute !== '') cd.persistent_mute = form.persistent_mute
  if (form.ptt_enable !== '') cd.ptt_enable = form.ptt_enable
  if (form.ptt_address) cd.ptt_address = form.ptt_address
  if (form.ptt_port) cd.ptt_port = form.ptt_port
  if (form.ptt_codec) cd.ptt_codec = form.ptt_codec
  if (form.ptt_channels) cd.ptt_channels = Number(form.ptt_channels)
  // Network / Time / QoS
  if (form.ntp_server) cd.ntp_server = form.ntp_server
  if (form.prov_polling_period) cd.prov_polling_period = Number(form.prov_polling_period)
  if (form.syslog_server) cd.syslog_server = form.syslog_server
  if (form.syslog_port) cd.syslog_port = Number(form.syslog_port)
  if (form.vlan_priority !== '') cd.vlan_priority = Number(form.vlan_priority)
  if (form.sip_dscp !== '') cd.sip_dscp = Number(form.sip_dscp)
  if (form.rtp_port_start !== '') cd.rtp_port_start = Number(form.rtp_port_start)
  if (form.rtp_port_end !== '') cd.rtp_port_end = Number(form.rtp_port_end)
  if (form.nat_keepalive !== '') cd.nat_keepalive = Number(form.nat_keepalive)
  if (form.gmt_offset !== '') cd.gmt_offset = Number(form.gmt_offset)
  if (form.failover_timeout !== '') cd.failover_timeout = Number(form.failover_timeout)
  // Locale
  if (form.time_24hour !== '') cd.time_24hour = form.time_24hour
  if (form.date_format) cd.date_format = form.date_format
  if (form.phone_language) cd.phone_language = form.phone_language
  // Security
  if (form.srtp_enable !== '') cd.srtp_enable = form.srtp_enable
  if (form.srtp_offer !== '') cd.srtp_offer = form.srtp_offer
  if (form.srtp_require !== '') cd.srtp_require = form.srtp_require
  if (form.srtp_hmac80 !== '') cd.srtp_hmac80 = form.srtp_hmac80
  if (form.srtp_hmac32 !== '') cd.srtp_hmac32 = form.srtp_hmac32
  if (form.http_enabled !== '') cd.http_enabled = form.http_enabled
  if (form.admin_password) cd.admin_password = form.admin_password
  if (form.dot1x_enabled !== '') cd.dot1x_enabled = form.dot1x_enabled
  if (form.dot1x_eap) cd.dot1x_eap = form.dot1x_eap
  if (form.dot1x_identity) cd.dot1x_identity = form.dot1x_identity
  if (form.dot1x_password) cd.dot1x_password = form.dot1x_password
  if (form.syslog_transport) cd.syslog_transport = form.syslog_transport
  if (form.log_level !== '') cd.log_level = form.log_level
  if (form.log_file_size !== '') cd.log_file_size = Number(form.log_file_size)
  if (form.log_tr069_level !== '') cd.log_tr069_level = form.log_tr069_level
  // LDAP
  if (form.ldap_server) cd.ldap_server = form.ldap_server
  if (form.ldap_port) cd.ldap_port = form.ldap_port
  if (form.ldap_transport) cd.ldap_transport = form.ldap_transport
  if (form.ldap_base_dn) cd.ldap_base_dn = form.ldap_base_dn
  if (form.ldap_scope) cd.ldap_scope = form.ldap_scope
  if (form.ldap_user) cd.ldap_user = form.ldap_user
  if (form.ldap_password) cd.ldap_password = form.ldap_password
  if (form.ldap_filter) cd.ldap_filter = form.ldap_filter
  if (form.ldap_page_size) cd.ldap_page_size = form.ldap_page_size
  if (form.ldap_bg_sync !== '') cd.ldap_bg_sync = form.ldap_bg_sync
  if (form.ldap_sync_period) cd.ldap_sync_period = Number(form.ldap_sync_period)
  if (form.local_contacts_max) cd.local_contacts_max = Number(form.local_contacts_max)
  if (form.local_dir_readonly !== '') cd.local_dir_readonly = form.local_dir_readonly
  return cd
}

function configDataToForm(cd: Record<string, unknown>): Partial<TemplateFormState> {
  const s = (k: string) => cd[k] !== undefined ? String(cd[k]) : ''
  return {
    sip_domain: s('sip_domain'),
    sip_proxy: s('default_proxy'),
    sip_registrar: s('default_registrar'),
    sip_port: cd.sip_port ? String(cd.sip_port) : '',
    sip_transport: s('sip_transport'),
    outbound_proxy: s('outbound_proxy'),
    reg_expires: cd.reg_expires ? String(cd.reg_expires) : '',
    calls_per_line: cd.calls_per_line ? String(cd.calls_per_line) : '',
    ring_type: cd.ring_type ? String(cd.ring_type) : '',
    dtmf_rfc2833: s('dtmf_rfc2833'),
    dtmf_payload: s('dtmf_payload'),
    call_waiting: s('call_waiting'),
    call_waiting_ring: s('call_waiting_ring'),
    server_dnd: s('server_dnd'),
    server_cf: s('server_cf'),
    park_string: s('park_string'),
    park_retrieve_string: s('park_retrieve_string'),
    lcr_string: s('lcr_string'),
    moh_uri: s('moh_uri'),
    hold_reminder: s('hold_reminder'),
    hold_reminder_period: s('hold_reminder_period'),
    hold_reminder_delay: s('hold_reminder_delay'),
    codec_g722: cd.codec_g722 !== undefined ? String(cd.codec_g722) : '',
    codec_g711u: cd.codec_g711u !== undefined ? String(cd.codec_g711u) : '',
    codec_g711a: cd.codec_g711a !== undefined ? String(cd.codec_g711a) : '',
    codec_g729: cd.codec_g729 !== undefined ? String(cd.codec_g729) : '',
    codec_g722_1c: cd.codec_g722_1c !== undefined ? String(cd.codec_g722_1c) : '',
    codec_g719_32: cd.codec_g719_32 !== undefined ? String(cd.codec_g719_32) : '',
    codec_g719_48: cd.codec_g719_48 !== undefined ? String(cd.codec_g719_48) : '',
    codec_g719_64: cd.codec_g719_64 !== undefined ? String(cd.codec_g719_64) : '',
    codec_ilbc_13: cd.codec_ilbc_13 !== undefined ? String(cd.codec_ilbc_13) : '',
    codec_ilbc_15: cd.codec_ilbc_15 !== undefined ? String(cd.codec_ilbc_15) : '',
    codec_siren7_16: cd.codec_siren7_16 !== undefined ? String(cd.codec_siren7_16) : '',
    codec_siren7_24: cd.codec_siren7_24 !== undefined ? String(cd.codec_siren7_24) : '',
    codec_siren7_32: cd.codec_siren7_32 !== undefined ? String(cd.codec_siren7_32) : '',
    codec_silk_8: cd.codec_silk_8 !== undefined ? String(cd.codec_silk_8) : '',
    codec_silk_12: cd.codec_silk_12 !== undefined ? String(cd.codec_silk_12) : '',
    codec_silk_16: cd.codec_silk_16 !== undefined ? String(cd.codec_silk_16) : '',
    codec_silk_24: cd.codec_silk_24 !== undefined ? String(cd.codec_silk_24) : '',
    vad_enabled: cdBool(cd, 'vad_enabled', false),
    echo_cancel: cdBool(cd, 'echo_cancel', true),
    tone_country: s('tone_country'),
    dnd_enable: cdBool(cd, 'dnd_enable', true),
    forward_enable: cdBool(cd, 'forward_enable', true),
    pickup_enable: cdBool(cd, 'pickup_enable', true),
    group_pickup: cdBool(cd, 'group_pickup', true),
    mwi_enable: cdBool(cd, 'mwi_enable', true),
    presence_enable: cdBool(cd, 'presence_enable', true),
    auto_answer: cdBool(cd, 'auto_answer', false),
    intercom_enable: cdBool(cd, 'intercom_enable', false),
    paging_enable: cdBool(cd, 'paging_enable', false),
    recording_enable: cdBool(cd, 'recording_enable', false),
    anon_block: cdBool(cd, 'anon_block', false),
    dtmf_rtp: cdBool(cd, 'dtmf_rtp', true),
    cfwd_na_timeout: cd.cfwd_na_timeout ? String(cd.cfwd_na_timeout) : '',
    efk_enabled: s('efk_enabled'),
    power_saving: s('power_saving'),
    url_dialing: s('url_dialing'),
    cfwd_all: s('cfwd_all'),
    cfwd_busy: s('cfwd_busy'),
    cfwd_na: s('cfwd_na'),
    voicemail_enable: s('voicemail_enable'),
    mwi_visible: s('mwi_visible'),
    mwi_backlight: s('mwi_backlight'),
    persistent_mute: s('persistent_mute'),
    ptt_enable: s('ptt_enable'),
    ptt_address: s('ptt_address'),
    ptt_port: s('ptt_port'),
    ptt_codec: s('ptt_codec'),
    ptt_channels: cd.ptt_channels ? String(cd.ptt_channels) : '',
    ntp_server: s('ntp_server'),
    prov_polling_period: cd.prov_polling_period ? String(cd.prov_polling_period) : '',
    syslog_server: s('syslog_server'),
    syslog_port: cd.syslog_port ? String(cd.syslog_port) : '',
    vlan_priority: cd.vlan_priority !== undefined ? String(cd.vlan_priority) : '',
    sip_dscp: cd.sip_dscp !== undefined ? String(cd.sip_dscp) : '',
    rtp_port_start: cd.rtp_port_start !== undefined ? String(cd.rtp_port_start) : '',
    rtp_port_end: cd.rtp_port_end !== undefined ? String(cd.rtp_port_end) : '',
    nat_keepalive: cd.nat_keepalive !== undefined ? String(cd.nat_keepalive) : '',
    gmt_offset: cd.gmt_offset !== undefined ? String(cd.gmt_offset) : '',
    failover_timeout: cd.failover_timeout !== undefined ? String(cd.failover_timeout) : '',
    time_24hour: s('time_24hour'),
    date_format: s('date_format'),
    phone_language: s('phone_language'),
    srtp_enable: s('srtp_enable'),
    srtp_offer: s('srtp_offer'),
    srtp_require: s('srtp_require'),
    srtp_hmac80: s('srtp_hmac80'),
    srtp_hmac32: s('srtp_hmac32'),
    http_enabled: s('http_enabled'),
    admin_password: s('admin_password'),
    dot1x_enabled: s('dot1x_enabled'),
    dot1x_eap: s('dot1x_eap'),
    dot1x_identity: s('dot1x_identity'),
    dot1x_password: s('dot1x_password'),
    syslog_transport: s('syslog_transport'),
    log_level: s('log_level'),
    log_file_size: cd.log_file_size ? String(cd.log_file_size) : '',
    log_tr069_level: s('log_tr069_level'),
    ldap_server: s('ldap_server'),
    ldap_port: s('ldap_port'),
    ldap_transport: s('ldap_transport'),
    ldap_base_dn: s('ldap_base_dn'),
    ldap_scope: s('ldap_scope'),
    ldap_user: s('ldap_user'),
    ldap_password: s('ldap_password'),
    ldap_filter: s('ldap_filter'),
    ldap_page_size: s('ldap_page_size'),
    ldap_bg_sync: s('ldap_bg_sync'),
    ldap_sync_period: cd.ldap_sync_period ? String(cd.ldap_sync_period) : '',
    local_contacts_max: cd.local_contacts_max ? String(cd.local_contacts_max) : '',
    local_dir_readonly: s('local_dir_readonly'),
  }
}

export default function TemplatesPage() {
  const dispatch = useAppDispatch()
  const queryClient = useQueryClient()
  const { isGlobalAdmin } = useAuth()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [dialogTab, setDialogTab] = useState(0)
  const [editTarget, setEditTarget] = useState<Template | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Template | null>(null)
  const [form, setForm] = useState<TemplateFormState>(defaultForm)

  const [modelEditorOpen, setModelEditorOpen] = useState(false)
  const [modelEditorModel, setModelEditorModel] = useState('')
  const [modelEditorPath, setModelEditorPath] = useState('')
  const [modelEditorContent, setModelEditorContent] = useState('')
  const [modelEditorLoading, setModelEditorLoading] = useState(false)
  const [modelEditorSaving, setModelEditorSaving] = useState(false)

  const { data: templates, isLoading, refetch } = useQuery({
    queryKey: ['templates'],
    queryFn: templatesApi.list,
  })

  const sf = (field: keyof TemplateFormState, value: unknown) =>
    setForm((f) => ({ ...f, [field]: value }))

  const { data: firmwareList } = useQuery<FirmwarePackage[]>({
    queryKey: ['firmware-packages'],
    queryFn: async () => {
      const res = await apiClient.get('/firmware-packages')
      return res.data
    },
  })

  const openModelEditor = async (label: string, apiPath: string) => {
    setModelEditorModel(label)
    setModelEditorPath(apiPath)
    setModelEditorContent('')
    setModelEditorOpen(true)
    setModelEditorLoading(true)
    try {
      const res = await apiClient.get(`/model-templates/${apiPath}`)
      setModelEditorContent(res.data.content)
    } catch (err: any) {
      dispatch(showNotification({ message: err.response?.data?.detail || 'Failed to load template.', severity: 'error' }))
      setModelEditorOpen(false)
    } finally {
      setModelEditorLoading(false)
    }
  }

  const saveModelTemplate = async () => {
    setModelEditorSaving(true)
    try {
      await apiClient.put(`/model-templates/${modelEditorPath}`, { content: modelEditorContent })
      dispatch(showNotification({ message: `${modelEditorModel} template saved.`, severity: 'success' }))
      setModelEditorOpen(false)
    } catch (err: any) {
      dispatch(showNotification({ message: err.response?.data?.detail || 'Failed to save template.', severity: 'error' }))
    } finally {
      setModelEditorSaving(false)
    }
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload: Partial<Template> = {
        name: form.name,
        description: form.description || null,
        model_filter: form.model_filter,
        parent_id: form.parent_id || null,
        firmware_package_id: form.firmware_package_id || null,
        is_default: form.is_default,
        config_data: formToConfigData(form),
      }
      if (editTarget) return templatesApi.update(editTarget.id, payload)
      return templatesApi.create(payload)
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['templates'] })
      dispatch(showNotification({ message: `Template ${editTarget ? 'updated' : 'created'} successfully.`, severity: 'success' }))
      setDialogOpen(false)
    },
    onError: (err: any) => {
      dispatch(showNotification({ message: err.response?.data?.detail || 'Failed to save template.', severity: 'error' }))
    },
  })

  const deleteMutation = useMutation({
    mutationFn: () => templatesApi.delete(deleteTarget!.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['templates'] })
      dispatch(showNotification({ message: 'Template deleted.', severity: 'success' }))
      setDeleteTarget(null)
    },
    onError: (err: any) => {
      dispatch(showNotification({ message: err.response?.data?.detail || 'Failed to delete template.', severity: 'error' }))
    },
  })

  const openCreate = () => {
    setEditTarget(null)
    setForm(defaultForm)
    setDialogTab(0)
    setDialogOpen(true)
  }

  const openEdit = (t: Template) => {
    setEditTarget(t)
    const cd = (t.config_data as Record<string, unknown>) || {}
    setForm({ ...defaultForm, name: t.name, description: t.description || '', model_filter: t.model_filter, parent_id: t.parent_id || '', firmware_package_id: (t as any).firmware_package_id || '', is_default: t.is_default, ...configDataToForm(cd) })
    setDialogTab(0)
    setDialogOpen(true)
  }

  const templateMap = new Map((templates || []).map((t) => [t.id, t]))

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 3 }}>
        <Typography variant="h5">Templates</Typography>
        <Stack direction="row" spacing={2}>
          <Button variant="outlined" startIcon={<RefreshIcon />} onClick={() => refetch()}>Refresh</Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={openCreate}>New Template</Button>
        </Stack>
      </Stack>

      <Card>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Description</TableCell>
                <TableCell>Models</TableCell>
                <TableCell>Parent</TableCell>
                <TableCell>Default</TableCell>
                <TableCell>Created</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {isLoading ? (
                <TableRow><TableCell colSpan={7} align="center" sx={{ py: 4 }}><CircularProgress size={32} /></TableCell></TableRow>
              ) : (templates || []).length === 0 ? (
                <TableRow><TableCell colSpan={7} align="center" sx={{ py: 4, color: 'text.secondary' }}>No templates found.</TableCell></TableRow>
              ) : (templates || []).map((t) => (
                <TableRow key={t.id} hover>
                  <TableCell>
                    <Stack direction="row" alignItems="center" spacing={1}>
                      {t.is_default && <Tooltip title="Default template"><StarIcon fontSize="small" color="warning" /></Tooltip>}
                      <Typography variant="body2" fontWeight={t.is_default ? 600 : 400}>{t.name}</Typography>
                    </Stack>
                  </TableCell>
                  <TableCell><Typography variant="body2" color="text.secondary">{t.description || '—'}</Typography></TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                      {t.model_filter.length === 0
                        ? <Chip label="All models" size="small" variant="outlined" />
                        : t.model_filter.map((m) => <Chip key={m} label={m} size="small" variant="outlined" color="primary" />)}
                    </Stack>
                  </TableCell>
                  <TableCell>{t.parent_id ? (templateMap.get(t.parent_id)?.name || '—') : '—'}</TableCell>
                  <TableCell>{t.is_default ? <Chip label="Default" size="small" color="warning" /> : '—'}</TableCell>
                  <TableCell><Typography variant="caption">{format(new Date(t.created_at), 'MMM d, yyyy')}</Typography></TableCell>
                  <TableCell align="right">
                    <Tooltip title="Edit"><IconButton size="small" onClick={() => openEdit(t)}><EditIcon fontSize="small" /></IconButton></Tooltip>
                    <Tooltip title="Delete"><IconButton size="small" color="error" onClick={() => setDeleteTarget(t)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onClose={() => setDialogOpen(false)} maxWidth="md" fullWidth>
        <DialogTitle>{editTarget ? `Edit Template — ${editTarget.name}` : 'New Template'}</DialogTitle>
        <Box sx={{ borderBottom: 1, borderColor: 'divider', px: 3 }}>
          <Tabs value={dialogTab} onChange={(_, v) => setDialogTab(v)} variant="scrollable" scrollButtons="auto">
            <Tab label="General" />
            <Tab label="SIP" />
            <Tab label="Codecs" />
            <Tab label="Features" />
            <Tab label="Network / QoS" />
            <Tab label="Security" />
            <Tab label="Directory" />
          </Tabs>
        </Box>
        <DialogContent sx={{ minHeight: 400 }}>
          {saveMutation.isError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {(saveMutation.error as any)?.response?.data?.detail || 'Save failed.'}
            </Alert>
          )}

          {/* Tab 0 — General */}
          {dialogTab === 0 && (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField label="Name" value={form.name} onChange={(e) => sf('name', e.target.value)} required fullWidth />
              <TextField label="Description" value={form.description} onChange={(e) => sf('description', e.target.value)} fullWidth multiline rows={2} />
              <FormControl fullWidth>
                <InputLabel>Model Filter (blank = all models)</InputLabel>
                <Select multiple value={form.model_filter} label="Model Filter (blank = all models)"
                  onChange={(e) => sf('model_filter', e.target.value as string[])}
                  renderValue={(sel) => (
                    <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                      {(sel as string[]).map((v) => <Chip key={v} label={v} size="small" />)}
                    </Stack>
                  )}>
                  {PHONE_MODELS.map((m) => <MenuItem key={m} value={m}>{m}</MenuItem>)}
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel>Parent Template</InputLabel>
                <Select value={form.parent_id} label="Parent Template" onChange={(e) => sf('parent_id', e.target.value)}>
                  <MenuItem value="">— None —</MenuItem>
                  {(templates || []).filter((t) => t.id !== editTarget?.id).map((t) => (
                    <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControl fullWidth>
                <InputLabel>Firmware Package</InputLabel>
                <Select value={form.firmware_package_id} label="Firmware Package" onChange={(e) => sf('firmware_package_id', e.target.value)}>
                  <MenuItem value="">— None (use tenant's firmware package) —</MenuItem>
                  {(firmwareList || []).map((fw) => (
                    <MenuItem key={fw.id} value={fw.id}>{fw.name} — v{fw.version}</MenuItem>
                  ))}
                </Select>
              </FormControl>
              <FormControlLabel
                control={<Switch checked={form.is_default} onChange={(e) => sf('is_default', e.target.checked)} />}
                label="Set as default template for new phones"
              />
            </Stack>
          )}

          {/* Tab 1 — SIP */}
          {dialogTab === 1 && (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Typography variant="caption" color="text.secondary">
                Leave blank to inherit from parent or use the phone's own value.
              </Typography>

              <Typography variant="subtitle2">Registration</Typography>
              <TextField label="SIP Domain" value={form.sip_domain} onChange={(e) => sf('sip_domain', e.target.value)} fullWidth placeholder="pbx.example.com" />
              <Stack direction="row" spacing={2}>
                <TextField label="SIP Proxy" value={form.sip_proxy} onChange={(e) => sf('sip_proxy', e.target.value)} sx={{ flex: 1 }} placeholder="proxy.example.com" />
                <TextField label="SIP Registrar" value={form.sip_registrar} onChange={(e) => sf('sip_registrar', e.target.value)} sx={{ flex: 1 }} placeholder="registrar.example.com" />
              </Stack>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <TextField label="SIP Port" type="number" value={form.sip_port} onChange={(e) => sf('sip_port', e.target.value)} sx={{ width: 130 }} placeholder="5060" inputProps={{ min: 1, max: 65535 }} />
                <FormControl sx={{ minWidth: 140 }}>
                  <InputLabel>Transport</InputLabel>
                  <Select value={form.sip_transport} label="Transport" onChange={(e) => sf('sip_transport', e.target.value)}>
                    <MenuItem value="">— Default —</MenuItem>
                    <MenuItem value="UDP">UDP</MenuItem>
                    <MenuItem value="TCP">TCP</MenuItem>
                    <MenuItem value="TLS">TLS</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="Outbound Proxy" value={form.outbound_proxy} onChange={(e) => sf('outbound_proxy', e.target.value)} sx={{ flex: 1 }} placeholder="outbound.example.com" />
              </Stack>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <TextField label="Registration Expiry (s)" type="number" value={form.reg_expires} onChange={(e) => sf('reg_expires', e.target.value)} sx={{ width: 180 }} placeholder="3600" />
                <TextField label="Calls Per Line Key" type="number" value={form.calls_per_line} onChange={(e) => sf('calls_per_line', e.target.value)} sx={{ width: 160 }} placeholder="24" />
                <TextField label="Ring Type (1–24)" type="number" value={form.ring_type} onChange={(e) => sf('ring_type', e.target.value)} sx={{ width: 140 }} placeholder="2" inputProps={{ min: 1, max: 24 }} />
              </Stack>

              <Divider />
              <Typography variant="subtitle2">DTMF</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>RFC 2833 DTMF</InputLabel>
                  <Select value={form.dtmf_rfc2833} label="RFC 2833 DTMF" onChange={(e) => sf('dtmf_rfc2833', e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="DTMF Payload Type" type="number" value={form.dtmf_payload} onChange={(e) => sf('dtmf_payload', e.target.value)} sx={{ width: 170 }} placeholder="101" helperText="tone.dtmf.rfc2833Payload" />
              </Stack>

              <Divider />
              <Typography variant="subtitle2">Call Control</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <FormControl sx={{ width: 180 }}>
                  <InputLabel>Call Waiting</InputLabel>
                  <Select value={form.call_waiting} label="Call Waiting" onChange={(e) => sf('call_waiting', e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Call Waiting Ring</InputLabel>
                  <Select value={form.call_waiting_ring} label="Call Waiting Ring" onChange={(e) => sf('call_waiting_ring', e.target.value)}>
                    <MenuItem value="">— default (beep) —</MenuItem>
                    <MenuItem value="beep">beep</MenuItem>
                    <MenuItem value="ring">ring</MenuItem>
                    <MenuItem value="flash">flash</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Server-side DND</InputLabel>
                  <Select value={form.server_dnd} label="Server-side DND" onChange={(e) => sf('server_dnd', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Sync to server</MenuItem>
                    <MenuItem value="0">0 — Local only</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Server-side Call Fwd</InputLabel>
                  <Select value={form.server_cf} label="Server-side Call Fwd" onChange={(e) => sf('server_cf', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Sync to server</MenuItem>
                    <MenuItem value="0">0 — Local only</MenuItem>
                  </Select>
                </FormControl>
              </Stack>

              <Divider />
              <Typography variant="subtitle2">Call Park / Hold / MOH</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <TextField label="Park Star Code" value={form.park_string} onChange={(e) => sf('park_string', e.target.value)} sx={{ width: 160 }} placeholder="e.g. *68" helperText="call.parkedCallString" />
                <TextField label="Retrieve Star Code" value={form.park_retrieve_string} onChange={(e) => sf('park_retrieve_string', e.target.value)} sx={{ width: 160 }} placeholder="e.g. *88" helperText="call.parkedCallRetrieveString" />
                <TextField label="Last Call Return" value={form.lcr_string} onChange={(e) => sf('lcr_string', e.target.value)} sx={{ width: 160 }} placeholder="e.g. *69" helperText="call.lastCallReturnString" />
                <TextField label="Music on Hold URI" value={form.moh_uri} onChange={(e) => sf('moh_uri', e.target.value)} sx={{ width: 240 }} placeholder="sip:moh@pbx.example.com" helperText="voIpProt.SIP.musicOnHold.uri" />
              </Stack>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <FormControl sx={{ width: 180 }}>
                  <InputLabel>Hold Reminder</InputLabel>
                  <Select value={form.hold_reminder} label="Hold Reminder" onChange={(e) => sf('hold_reminder', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="Reminder Period (s)" type="number" value={form.hold_reminder_period} onChange={(e) => sf('hold_reminder_period', e.target.value)} sx={{ width: 160 }} placeholder="60" />
                <TextField label="Reminder Start Delay (s)" type="number" value={form.hold_reminder_delay} onChange={(e) => sf('hold_reminder_delay', e.target.value)} sx={{ width: 190 }} placeholder="90" />
              </Stack>
            </Stack>
          )}

          {/* Tab 2 — Codecs */}
          {dialogTab === 2 && (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Typography variant="caption" color="text.secondary">
                Priority: 1 = highest, higher number = lower priority, 0 = disabled. Leave blank for system default.
              </Typography>

              <Typography variant="subtitle2">Standard Codecs</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                {([
                  { key: 'codec_g722' as const, label: 'G.722 (HD Voice)', defaultPri: 1 },
                  { key: 'codec_g711u' as const, label: 'G.711 µ-law (US)', defaultPri: 2 },
                  { key: 'codec_g711a' as const, label: 'G.711 A-law (EU)', defaultPri: 3 },
                  { key: 'codec_g729' as const, label: 'G.729AB (Low BW)', defaultPri: 4 },
                  { key: 'codec_g722_1c' as const, label: 'G.722.1C (Siren14)', defaultPri: 5 },
                ] as const).map(({ key, label, defaultPri }) => (
                  <TextField key={key} label={label} type="number" value={form[key]}
                    onChange={(e) => sf(key, e.target.value)} sx={{ width: 190 }}
                    placeholder={`Default: ${defaultPri}`} helperText="1=best, 0=off" inputProps={{ min: 0, max: 9 }} />
                ))}
              </Stack>

              <Divider />
              <Typography variant="subtitle2">Extended Codecs</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                {([
                  { key: 'codec_g719_32' as const, label: 'G.719 32kbps' },
                  { key: 'codec_g719_48' as const, label: 'G.719 48kbps' },
                  { key: 'codec_g719_64' as const, label: 'G.719 64kbps' },
                  { key: 'codec_ilbc_13' as const, label: 'iLBC 13.3kbps' },
                  { key: 'codec_ilbc_15' as const, label: 'iLBC 15.2kbps' },
                  { key: 'codec_siren7_16' as const, label: 'Siren7 16kbps' },
                  { key: 'codec_siren7_24' as const, label: 'Siren7 24kbps' },
                  { key: 'codec_siren7_32' as const, label: 'Siren7 32kbps' },
                  { key: 'codec_silk_8' as const, label: 'SILK 8kHz' },
                  { key: 'codec_silk_12' as const, label: 'SILK 12kHz' },
                  { key: 'codec_silk_16' as const, label: 'SILK 16kHz' },
                  { key: 'codec_silk_24' as const, label: 'SILK 24kHz' },
                ] as const).map(({ key, label }) => (
                  <TextField key={key} label={label} type="number" value={form[key]}
                    onChange={(e) => sf(key, e.target.value)} sx={{ width: 175 }}
                    placeholder="Default: 0" helperText="0=off" inputProps={{ min: 0, max: 9 }} />
                ))}
              </Stack>

              <Divider />
              <Typography variant="subtitle2">Audio Processing</Typography>
              <Stack direction="row" spacing={3}>
                <FormControlLabel control={<Switch checked={form.vad_enabled} onChange={(e) => sf('vad_enabled', e.target.checked)} />} label="Voice Activity Detection (VAD)" />
                <FormControlLabel control={<Switch checked={form.echo_cancel} onChange={(e) => sf('echo_cancel', e.target.checked)} />} label="Echo Cancellation" />
              </Stack>
              <FormControl sx={{ width: 280 }}>
                <InputLabel>Tone / Ringtone Country</InputLabel>
                <Select value={form.tone_country} label="Tone / Ringtone Country" onChange={(e) => sf('tone_country', e.target.value)}>
                  <MenuItem value="">— Default (United States) —</MenuItem>
                  {TONE_COUNTRIES.map((c) => <MenuItem key={c} value={c}>{c}</MenuItem>)}
                </Select>
              </FormControl>
            </Stack>
          )}

          {/* Tab 3 — Features */}
          {dialogTab === 3 && (
            <Stack spacing={1} sx={{ pt: 1 }}>
              <Typography variant="caption" color="text.secondary" sx={{ mb: 1 }}>
                Toggle phone features on or off. Apply to all phones using this template.
              </Typography>
              <Stack direction="row" flexWrap="wrap" useFlexGap sx={{ gap: 0 }}>
                {([
                  { key: 'dnd_enable' as const, label: 'Do Not Disturb' },
                  { key: 'forward_enable' as const, label: 'Call Forward' },
                  { key: 'pickup_enable' as const, label: 'Call Pickup' },
                  { key: 'group_pickup' as const, label: 'Group Call Pickup' },
                  { key: 'mwi_enable' as const, label: 'Message Waiting Indicator' },
                  { key: 'presence_enable' as const, label: 'Presence / BLF' },
                  { key: 'auto_answer' as const, label: 'Auto Answer' },
                  { key: 'intercom_enable' as const, label: 'Intercom' },
                  { key: 'paging_enable' as const, label: 'Paging' },
                  { key: 'recording_enable' as const, label: 'Call Recording' },
                  { key: 'anon_block' as const, label: 'Block Anonymous Calls' },
                  { key: 'dtmf_rtp' as const, label: 'DTMF via RTP (RFC 2833)' },
                ] as const).map(({ key, label }) => (
                  <FormControlLabel key={key}
                    control={<Switch checked={!!form[key]} onChange={(e) => sf(key, e.target.checked)} size="small" />}
                    label={<Typography variant="body2">{label}</Typography>}
                    sx={{ width: '50%', m: 0, py: 0.5 }} />
                ))}
              </Stack>
              <TextField label="No-Answer Forward Timeout (s)" type="number" value={form.cfwd_na_timeout}
                onChange={(e) => sf('cfwd_na_timeout', e.target.value)} sx={{ width: 240, mt: 1 }} placeholder="20" />
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                <FormControl sx={{ width: 180 }}>
                  <InputLabel>EFK Soft Keys</InputLabel>
                  <Select value={form.efk_enabled} label="EFK Soft Keys" onChange={(e) => sf('efk_enabled', e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 180 }}>
                  <InputLabel>Power Saving</InputLabel>
                  <Select value={form.power_saving} label="Power Saving" onChange={(e) => sf('power_saving', e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 180 }}>
                  <InputLabel>URL Dialing</InputLabel>
                  <Select value={form.url_dialing} label="URL Dialing" onChange={(e) => sf('url_dialing', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
                <TextField label="Forward All (number)" value={form.cfwd_all} onChange={(e) => sf('cfwd_all', e.target.value)} sx={{ width: 200 }} placeholder="e.g. 9999" />
                <TextField label="Forward Busy (number)" value={form.cfwd_busy} onChange={(e) => sf('cfwd_busy', e.target.value)} sx={{ width: 200 }} placeholder="e.g. 9999" />
                <TextField label="Forward No-Answer (number)" value={form.cfwd_na} onChange={(e) => sf('cfwd_na', e.target.value)} sx={{ width: 220 }} placeholder="e.g. voicemail" />
              </Stack>

              <Divider sx={{ mt: 1 }} />
              <Typography variant="subtitle2">Voicemail & MWI</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Voicemail Feature</InputLabel>
                  <Select value={form.voicemail_enable} label="Voicemail Feature" onChange={(e) => sf('voicemail_enable', e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>MWI Visible</InputLabel>
                  <Select value={form.mwi_visible} label="MWI Visible" onChange={(e) => sf('mwi_visible', e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Show MWI</MenuItem>
                    <MenuItem value="0">0 — Hide</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 220 }}>
                  <InputLabel>MWI Backlight Disable</InputLabel>
                  <Select value={form.mwi_backlight} label="MWI Backlight Disable" onChange={(e) => sf('mwi_backlight', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Disable MWI backlight</MenuItem>
                    <MenuItem value="0">0 — Allow backlight</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Persistent Mute</InputLabel>
                  <Select value={form.persistent_mute} label="Persistent Mute" onChange={(e) => sf('persistent_mute', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
              </Stack>

              <Divider />
              <Typography variant="subtitle2">Push-to-Talk / Group Paging</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <FormControl sx={{ width: 180 }}>
                  <InputLabel>PTT Mode</InputLabel>
                  <Select value={form.ptt_enable} label="PTT Mode" onChange={(e) => sf('ptt_enable', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="Multicast Address" value={form.ptt_address} onChange={(e) => sf('ptt_address', e.target.value)} sx={{ width: 200 }} placeholder="224.0.1.116" helperText="ptt.address" />
                <TextField label="Multicast Port" value={form.ptt_port} onChange={(e) => sf('ptt_port', e.target.value)} sx={{ width: 150 }} placeholder="5001" helperText="ptt.port" />
                <FormControl sx={{ width: 180 }}>
                  <InputLabel>PTT Codec</InputLabel>
                  <Select value={form.ptt_codec} label="PTT Codec" onChange={(e) => sf('ptt_codec', e.target.value)}>
                    <MenuItem value="">— default (G.722) —</MenuItem>
                    <MenuItem value="G.722">G.722</MenuItem>
                    <MenuItem value="G.711_Mu">G.711 µ-law</MenuItem>
                    <MenuItem value="G.711_A">G.711 A-law</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="# Channels (1–25)" type="number" value={form.ptt_channels} onChange={(e) => sf('ptt_channels', e.target.value)} sx={{ width: 170 }} placeholder="1" inputProps={{ min: 1, max: 25 }} helperText="Subscribes channels 1…N" />
              </Stack>
            </Stack>
          )}

          {/* Tab 4 — Network / QoS / Time */}
          {dialogTab === 4 && (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Typography variant="subtitle2">Time / NTP</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <TextField label="NTP Server" value={form.ntp_server} onChange={(e) => sf('ntp_server', e.target.value)} sx={{ flex: 1 }} placeholder="pool.ntp.org" />
                <TextField label="GMT Offset (sec)" type="number" value={form.gmt_offset} onChange={(e) => sf('gmt_offset', e.target.value)} sx={{ width: 170 }} placeholder="-18000 (EST)" />
              </Stack>

              <Divider />
              <Typography variant="subtitle2">Locale</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <FormControl sx={{ width: 180 }}>
                  <InputLabel>24-Hour Clock</InputLabel>
                  <Select value={form.time_24hour} label="24-Hour Clock" onChange={(e) => sf('time_24hour', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — 24-hour</MenuItem>
                    <MenuItem value="0">0 — 12-hour AM/PM</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Date Format</InputLabel>
                  <Select value={form.date_format} label="Date Format" onChange={(e) => sf('date_format', e.target.value)}>
                    <MenuItem value="">— default (D,MDY) —</MenuItem>
                    <MenuItem value="D,MDY">D, M/D/Y (US)</MenuItem>
                    <MenuItem value="D,DMY">D, D/M/Y (EU)</MenuItem>
                    <MenuItem value="D,YMD">D, Y/M/D (ISO)</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 240 }}>
                  <InputLabel>Phone Language</InputLabel>
                  <Select value={form.phone_language} label="Phone Language" onChange={(e) => sf('phone_language', e.target.value)}>
                    <MenuItem value="">— default (English US) —</MenuItem>
                    <MenuItem value="English_United_States">English (US)</MenuItem>
                    <MenuItem value="English_United_Kingdom">English (UK)</MenuItem>
                    <MenuItem value="French">French</MenuItem>
                    <MenuItem value="German">German</MenuItem>
                    <MenuItem value="Spanish">Spanish</MenuItem>
                    <MenuItem value="Italian">Italian</MenuItem>
                    <MenuItem value="Portuguese">Portuguese</MenuItem>
                    <MenuItem value="Chinese_Simplified">Chinese (Simplified)</MenuItem>
                    <MenuItem value="Japanese">Japanese</MenuItem>
                  </Select>
                </FormControl>
              </Stack>

              <Divider />
              <Typography variant="subtitle2">QoS / Ports</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <TextField label="VLAN Priority (0-7)" type="number" value={form.vlan_priority} onChange={(e) => sf('vlan_priority', e.target.value)} sx={{ width: 170 }} placeholder="5" inputProps={{ min: 0, max: 7 }} />
                <TextField label="SIP DSCP" type="number" value={form.sip_dscp} onChange={(e) => sf('sip_dscp', e.target.value)} sx={{ width: 140 }} placeholder="26" />
                <TextField label="RTP Port Start" type="number" value={form.rtp_port_start} onChange={(e) => sf('rtp_port_start', e.target.value)} sx={{ width: 160 }} placeholder="10000" />
                <TextField label="RTP Port End" type="number" value={form.rtp_port_end} onChange={(e) => sf('rtp_port_end', e.target.value)} sx={{ width: 160 }} placeholder="10999" />
                <TextField label="NAT Keepalive (s)" type="number" value={form.nat_keepalive} onChange={(e) => sf('nat_keepalive', e.target.value)} sx={{ width: 170 }} placeholder="30" />
              </Stack>

              <Divider />
              <Typography variant="subtitle2">Provisioning</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <TextField label="Provisioning Resync (s)" type="number" value={form.prov_polling_period} onChange={(e) => sf('prov_polling_period', e.target.value)} sx={{ width: 200 }} placeholder="3600" />
                <TextField label="Failover Timeout (s)" type="number" value={form.failover_timeout} onChange={(e) => sf('failover_timeout', e.target.value)} sx={{ width: 180 }} placeholder="120" />
              </Stack>
            </Stack>
          )}

          {/* Tab 5 — Security */}
          {dialogTab === 5 && (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Typography variant="subtitle2">Media Encryption (SRTP)</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>SRTP Accept</InputLabel>
                  <Select value={form.srtp_enable} label="SRTP Accept" onChange={(e) => sf('srtp_enable', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Accept SRTP offers</MenuItem>
                    <MenuItem value="0">0 — Decline</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>SRTP Offer</InputLabel>
                  <Select value={form.srtp_offer} label="SRTP Offer" onChange={(e) => sf('srtp_offer', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Include in SDP offer</MenuItem>
                    <MenuItem value="0">0 — Don't offer</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>SRTP Require</InputLabel>
                  <Select value={form.srtp_require} label="SRTP Require" onChange={(e) => sf('srtp_require', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Reject non-SRTP calls</MenuItem>
                    <MenuItem value="0">0 — Allow unencrypted</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <FormControl sx={{ width: 240 }}>
                  <InputLabel>Offer HMAC-SHA1-80</InputLabel>
                  <Select value={form.srtp_hmac80} label="Offer HMAC-SHA1-80" onChange={(e) => sf('srtp_hmac80', e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Include AES-128-HMAC-SHA1-80</MenuItem>
                    <MenuItem value="0">0 — Exclude</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 240 }}>
                  <InputLabel>Offer HMAC-SHA1-32</InputLabel>
                  <Select value={form.srtp_hmac32} label="Offer HMAC-SHA1-32" onChange={(e) => sf('srtp_hmac32', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Include AES-128-HMAC-SHA1-32</MenuItem>
                    <MenuItem value="0">0 — Exclude</MenuItem>
                  </Select>
                </FormControl>
              </Stack>

              <Divider />
              <Typography variant="subtitle2">Web Interface</Typography>
              <FormControl sx={{ width: 200 }}>
                <InputLabel>HTTP Admin Access</InputLabel>
                <Select value={form.http_enabled} label="HTTP Admin Access" onChange={(e) => sf('http_enabled', e.target.value)}>
                  <MenuItem value="">— default (1) —</MenuItem>
                  <MenuItem value="1">1 — Enabled</MenuItem>
                  <MenuItem value="0">0 — Disabled</MenuItem>
                </Select>
              </FormControl>

              <Divider />
              <Typography variant="subtitle2">Admin Password</Typography>
              <Alert severity="warning" icon={false} sx={{ py: 0.5 }}>
                This will overwrite the admin password on every phone using this template at next provision.
              </Alert>
              <TextField label="Admin Password Override" type="password" value={form.admin_password} onChange={(e) => sf('admin_password', e.target.value)} helperText="device.auth.localAdminPassword" sx={{ width: 280 }} />

              <Divider />
              <Typography variant="subtitle2">Syslog & Logging</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <TextField label="Syslog Server" value={form.syslog_server} onChange={(e) => sf('syslog_server', e.target.value)} sx={{ flex: 1 }} placeholder="syslog.example.com" />
                <TextField label="Syslog Port" type="number" value={form.syslog_port} onChange={(e) => sf('syslog_port', e.target.value)} sx={{ width: 130 }} placeholder="514" />
                <FormControl sx={{ width: 160 }}>
                  <InputLabel>Syslog Transport</InputLabel>
                  <Select value={form.syslog_transport} label="Syslog Transport" onChange={(e) => sf('syslog_transport', e.target.value)}>
                    <MenuItem value="">— default (UDP) —</MenuItem>
                    <MenuItem value="UDP">UDP</MenuItem>
                    <MenuItem value="TCP">TCP</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <FormControl sx={{ width: 180 }}>
                  <InputLabel>Log Level</InputLabel>
                  <Select value={form.log_level} label="Log Level" onChange={(e) => sf('log_level', e.target.value)}>
                    <MenuItem value="">— default (4) —</MenuItem>
                    {['0','1','2','3','4','5','6'].map(v => <MenuItem key={v} value={v}>{v}</MenuItem>)}
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>TR-069 Log Level</InputLabel>
                  <Select value={form.log_tr069_level} label="TR-069 Log Level" onChange={(e) => sf('log_tr069_level', e.target.value)}>
                    <MenuItem value="">— default (4) —</MenuItem>
                    {['0','1','2','3','4','5','6'].map(v => <MenuItem key={v} value={v}>{v}</MenuItem>)}
                  </Select>
                </FormControl>
                <TextField label="Log File Size (KB)" type="number" value={form.log_file_size} onChange={(e) => sf('log_file_size', e.target.value)} sx={{ width: 180 }} placeholder="512" />
              </Stack>

              <Divider />
              <Typography variant="subtitle2">802.1X Authentication</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <FormControl sx={{ width: 180 }}>
                  <InputLabel>802.1X</InputLabel>
                  <Select value={form.dot1x_enabled} label="802.1X" onChange={(e) => sf('dot1x_enabled', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>EAP Method</InputLabel>
                  <Select value={form.dot1x_eap} label="EAP Method" onChange={(e) => sf('dot1x_eap', e.target.value)}>
                    <MenuItem value="">— default (EAP-NONE) —</MenuItem>
                    <MenuItem value="EAP-NONE">EAP-NONE</MenuItem>
                    <MenuItem value="EAP-TLS">EAP-TLS</MenuItem>
                    <MenuItem value="EAP-PEAP">EAP-PEAP</MenuItem>
                    <MenuItem value="EAP-FAST">EAP-FAST</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="EAP Identity" value={form.dot1x_identity} onChange={(e) => sf('dot1x_identity', e.target.value)} sx={{ width: 200 }} helperText="Username for EAP auth" />
                <TextField label="EAP Password" type="password" value={form.dot1x_password} onChange={(e) => sf('dot1x_password', e.target.value)} sx={{ width: 180 }} />
              </Stack>
            </Stack>
          )}

          {/* Tab 6 — Directory (LDAP) */}
          {dialogTab === 6 && (
            <Stack spacing={2} sx={{ pt: 1 }}>
              <Typography variant="caption" color="text.secondary">
                Configure the corporate LDAP directory. Leave the server blank to disable LDAP for phones using this template.
              </Typography>

              <Typography variant="subtitle2">LDAP Server</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <TextField label="LDAP Server" value={form.ldap_server} onChange={(e) => sf('ldap_server', e.target.value)} sx={{ flex: 1 }} placeholder="ldap.example.com" helperText="dir.corp.address" />
                <TextField label="Port" type="number" value={form.ldap_port} onChange={(e) => sf('ldap_port', e.target.value)} sx={{ width: 120 }} placeholder="389" helperText="dir.corp.port" />
                <FormControl sx={{ width: 160 }}>
                  <InputLabel>Transport</InputLabel>
                  <Select value={form.ldap_transport} label="Transport" onChange={(e) => sf('ldap_transport', e.target.value)}>
                    <MenuItem value="">— default (TCP) —</MenuItem>
                    <MenuItem value="TCP">TCP</MenuItem>
                    <MenuItem value="TLS">TLS (LDAPS)</MenuItem>
                  </Select>
                </FormControl>
              </Stack>

              <Typography variant="subtitle2">Search Settings</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <TextField label="Base DN" value={form.ldap_base_dn} onChange={(e) => sf('ldap_base_dn', e.target.value)} sx={{ flex: 1 }} placeholder="dc=example,dc=com" helperText="dir.corp.baseDN" />
                <FormControl sx={{ width: 160 }}>
                  <InputLabel>Search Scope</InputLabel>
                  <Select value={form.ldap_scope} label="Search Scope" onChange={(e) => sf('ldap_scope', e.target.value)}>
                    <MenuItem value="">— default (sub) —</MenuItem>
                    <MenuItem value="sub">sub (all children)</MenuItem>
                    <MenuItem value="one">one (one level)</MenuItem>
                    <MenuItem value="base">base</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="Search Filter" value={form.ldap_filter} onChange={(e) => sf('ldap_filter', e.target.value)} sx={{ flex: 1 }} placeholder="(objectClass=person)" helperText="dir.corp.filterPrefix" />
              </Stack>

              <Typography variant="subtitle2">Bind Credentials</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <TextField label="Bind User (DN)" value={form.ldap_user} onChange={(e) => sf('ldap_user', e.target.value)} sx={{ flex: 1 }} placeholder="cn=readonly,dc=example,dc=com" helperText="dir.corp.user — leave blank for anonymous" />
                <TextField label="Bind Password" type="password" value={form.ldap_password} onChange={(e) => sf('ldap_password', e.target.value)} sx={{ width: 220 }} helperText="dir.corp.password" />
              </Stack>

              <Typography variant="subtitle2">Sync & Local Contacts</Typography>
              <Stack direction="row" spacing={2} flexWrap="wrap" useFlexGap>
                <TextField label="Page Size" type="number" value={form.ldap_page_size} onChange={(e) => sf('ldap_page_size', e.target.value)} sx={{ width: 140 }} placeholder="32" helperText="dir.corp.pageSize" />
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Background Sync</InputLabel>
                  <Select value={form.ldap_bg_sync} label="Background Sync" onChange={(e) => sf('ldap_bg_sync', e.target.value)}>
                    <MenuItem value="">— default (1) —</MenuItem>
                    <MenuItem value="1">1 — Enabled</MenuItem>
                    <MenuItem value="0">0 — Disabled</MenuItem>
                  </Select>
                </FormControl>
                <TextField label="Sync Period (s)" type="number" value={form.ldap_sync_period} onChange={(e) => sf('ldap_sync_period', e.target.value)} sx={{ width: 150 }} placeholder="3600" helperText="dir.corp.backGroundSync.period" />
                <TextField label="Local Contacts Max" type="number" value={form.local_contacts_max} onChange={(e) => sf('local_contacts_max', e.target.value)} sx={{ width: 180 }} placeholder="200" helperText="dir.local.contacts.maxNum" />
                <FormControl sx={{ width: 200 }}>
                  <InputLabel>Local Dir Read-Only</InputLabel>
                  <Select value={form.local_dir_readonly} label="Local Dir Read-Only" onChange={(e) => sf('local_dir_readonly', e.target.value)}>
                    <MenuItem value="">— default (0) —</MenuItem>
                    <MenuItem value="1">1 — Read-only</MenuItem>
                    <MenuItem value="0">0 — Editable</MenuItem>
                  </Select>
                </FormControl>
              </Stack>
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !form.name}>
            {saveMutation.isPending ? <CircularProgress size={20} color="inherit" /> : 'Save'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete Template"
        message={`Are you sure you want to delete the template "${deleteTarget?.name}"? This cannot be undone.`}
        confirmLabel="Delete"
        confirmColor="error"
        onConfirm={() => deleteMutation.mutate()}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Base / Shared Templates */}
      <Box sx={{ mt: 4 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>Base Configuration Templates</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Shared Jinja2 partials included in every phone's generated config. These control SIP,
          codecs, network, provisioning, security, directory, and paging settings common to all models.
        </Typography>
        <Grid container spacing={2}>
          {[
            { name: 'base',         file: '_base.cfg.j2',         desc: 'Root APPLICATION wrapper, includes all partials' },
            { name: 'sip',          file: '_sip.cfg.j2',          desc: 'SIP registration, proxy, transport, DTMF, call control' },
            { name: 'provisioning', file: '_provisioning.cfg.j2', desc: 'Resync interval, server URL, TR-069, firmware upgrade' },
            { name: 'network',      file: '_network.cfg.j2',      desc: 'VLAN, DHCP, QoS, LLDP, locale' },
            { name: 'audio',        file: '_audio.cfg.j2',        desc: 'Codecs, VAD, echo cancellation, DTMF' },
            { name: 'features',     file: '_features.cfg.j2',     desc: 'Call forward, DND, paging, pickup, intercom, MWI, PTT' },
            { name: 'security',     file: '_security.cfg.j2',     desc: 'TLS, SRTP, 802.1x, log level, admin password' },
            { name: 'directory',    file: '_directory.cfg.j2',    desc: 'Corporate LDAP directory, local contacts' },
            { name: 'paging',       file: '_paging.cfg.j2',       desc: 'Push-to-Talk / group paging multicast' },
          ].map(({ name, file, desc }) => (
            <Grid item xs={12} sm={6} md={4} key={name}>
              <Card variant="outlined">
                <CardContent sx={{ pb: 0 }}>
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <CodeIcon color="action" />
                    <Typography variant="subtitle1" fontWeight={600}>_{name}</Typography>
                  </Stack>
                  <Typography variant="caption" color="text.secondary" display="block">{file}</Typography>
                  <Typography variant="caption" color="text.secondary">{desc}</Typography>
                </CardContent>
                <CardActions>
                  <Button size="small" startIcon={<EditIcon />} onClick={() => openModelEditor(`_${name}`, `base/${name}`)}>
                    {isGlobalAdmin ? 'Edit' : 'View'}
                  </Button>
                </CardActions>
              </Card>
            </Grid>
          ))}
        </Grid>
      </Box>

      {/* Phone Model Templates */}
      <Box sx={{ mt: 4 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>Phone Model Templates</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Model-specific hardware settings (line keys, Bluetooth, touchscreen). Applied on top of the base templates above.
        </Typography>
        <Grid container spacing={2}>
          {MODEL_NAMES.map((model) => (
            <Grid item xs={12} sm={6} md={4} key={model}>
              <Card variant="outlined">
                <CardContent sx={{ pb: 0 }}>
                  <Stack direction="row" alignItems="center" spacing={1}>
                    <CodeIcon color="action" />
                    <Typography variant="subtitle1" fontWeight={600}>{model}</Typography>
                  </Stack>
                  <Typography variant="caption" color="text.secondary">
                    {model.toLowerCase()}.cfg.j2
                  </Typography>
                </CardContent>
                <CardActions>
                  <Button size="small" startIcon={<EditIcon />} onClick={() => openModelEditor(model, model)}>
                    {isGlobalAdmin ? 'Edit' : 'View'}
                  </Button>
                </CardActions>
              </Card>
            </Grid>
          ))}
        </Grid>
      </Box>

      {/* Model Template Editor Dialog */}
      <Dialog open={modelEditorOpen} onClose={() => setModelEditorOpen(false)} maxWidth="lg" fullWidth
        PaperProps={{ sx: { height: '80vh' } }}>
        <DialogTitle>
          {isGlobalAdmin ? 'Edit' : 'View'} Model Template — {modelEditorModel}
        </DialogTitle>
        <DialogContent sx={{ p: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {modelEditorLoading ? (
            <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', flex: 1 }}>
              <CircularProgress />
            </Box>
          ) : (
            <Editor
              height="100%"
              language="xml"
              value={modelEditorContent}
              onChange={(v) => setModelEditorContent(v || '')}
              options={{
                readOnly: !isGlobalAdmin,
                minimap: { enabled: false },
                wordWrap: 'on',
                fontSize: 13,
              }}
            />
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setModelEditorOpen(false)}>Close</Button>
          {isGlobalAdmin && (
            <Button variant="contained" onClick={saveModelTemplate} disabled={modelEditorSaving || modelEditorLoading}>
              {modelEditorSaving ? <CircularProgress size={20} color="inherit" /> : 'Save'}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </Box>
  )
}
