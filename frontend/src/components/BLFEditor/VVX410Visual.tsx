import { useState } from 'react'
import {
  Box, Dialog, DialogTitle, DialogContent, DialogActions,
  TextField, Select, MenuItem, FormControl, InputLabel,
  Button, Typography, Stack, Tooltip, Alert, ToggleButton, ToggleButtonGroup,
} from '@mui/material'
import PhoneInTalkIcon from '@mui/icons-material/PhoneInTalk'
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined'
import type { BLFEntry, SoftKey } from '../../types/phone'

// ─── Screen / BLF key geometry (locked — do not change) ───────────────────
const S = { left: 45.80, top: 11.76, width: 37.39, height: 29.41 } as const
const COL_W      = S.width / 2
const LINE_0_Y   = (83 / 442) * 100
const LINE_PITCH = (16 / 442) * 100
const BOX_H      = LINE_PITCH
const S_BOX_TOP  = LINE_0_Y - BOX_H / 2

// ─── Soft key row geometry (locked) ───────────────────────────────────────
const SK_TOP   = S_BOX_TOP + 6 * BOX_H
const SK_H     = (16 / 442) * 100
const SK_LEFT  = S.left
const SK_BTN_W = ((377 - 207) / 452) * 100 / 4

function posStyle(pos: number): React.CSSProperties {
  const col = pos < 6 ? 0 : 1
  const row = pos < 6 ? pos : pos - 6
  return {
    position: 'absolute',
    left:   `${S.left + col * COL_W}%`,
    top:    `${S_BOX_TOP + row * BOX_H}%`,
    width:  `${COL_W}%`,
    height: `${BOX_H}%`,
    boxSizing: 'border-box',
  }
}

function posToSlot(pos: number): number | null {
  if (pos === 0) return null
  return pos - 1
}

const TYPE_COLOR: Record<string, string> = {
  LINE: '#00bcd4', BLF: '#4caf50', SPEED_DIAL: '#2196f3', PARK: '#ff9800',
}

// ─── Soft key defaults and presets ────────────────────────────────────────
type PhoneState = 'onhook' | 'offhook' | 'incall'

const SK_DEFAULTS: Record<PhoneState, { label: string; action: string }[]> = {
  onhook:  [
    { label: 'New Call', action: '$FNewCall$' },
    { label: 'Forward',  action: '$FDivert$' },
    { label: 'DND',      action: '$FDoNotDisturb$' },
    { label: '',         action: '' },
  ],
  offhook: [
    { label: 'End Call',  action: '$Chu$' },
    { label: 'Directory', action: '$FDirectories$' },
    { label: 'Transfer',  action: '$FTransfer$' },
    { label: 'Redial',    action: '$FRedial$' },
  ],
  incall: [
    { label: 'Hold',       action: '$FHold$' },
    { label: 'End Call',   action: '$Chu$' },
    { label: 'Transfer',   action: '$FTransfer$' },
    { label: 'Conference', action: '$FConference$' },
  ],
}

const ACTION_PRESETS = [
  { label: 'New Call',   value: '$FNewCall$' },
  { label: 'Forward',    value: '$FDivert$' },
  { label: 'DND',        value: '$FDoNotDisturb$' },
  { label: 'Hold',       value: '$FHold$' },
  { label: 'End Call',   value: '$Chu$' },
  { label: 'Transfer',   value: '$FTransfer$' },
  { label: 'Conference', value: '$FConference$' },
  { label: 'Directory',  value: '$FDirectories$' },
  { label: 'Redial',     value: '$FRedial$' },
  { label: 'Call List',  value: '$FCallList$' },
  { label: 'My Status',  value: '$FMyStatus$' },
  { label: 'Answer',     value: '$FAnswer$' },
]

// ─── Props ────────────────────────────────────────────────────────────────
interface Props {
  entries:    Partial<BLFEntry>[]
  onChange:   (entries: Partial<BLFEntry>[]) => void
  softKeys?:  Partial<SoftKey>[]
  onSoftKeysChange?: (sks: Partial<SoftKey>[]) => void
  phoneExtension?:   string | null
  phoneDisplayName?: string | null
}

// ─── Component ────────────────────────────────────────────────────────────
export default function VVX410Visual({
  entries, onChange,
  softKeys = [], onSoftKeysChange,
  phoneExtension, phoneDisplayName,
}: Props) {
  // BLF key edit state
  const [editPos,  setEditPos]  = useState<number | null>(null)
  const [showLine, setShowLine] = useState(false)
  const [draft,    setDraft]    = useState<Partial<BLFEntry>>({})

  // Soft key state
  const [phoneState,  setPhoneState]  = useState<PhoneState>('onhook')
  const [editSkIdx,   setEditSkIdx]   = useState<number | null>(null)
  const [skDraft,     setSkDraft]     = useState<Partial<SoftKey>>({})

  // ── BLF helpers ──────────────────────────────────────────────────────
  const getEntry  = (si: number) => entries.find(e => e.slot_index === si)

  const openEdit = (pos: number) => {
    if (pos === 0) { setShowLine(true); return }
    const si = posToSlot(pos)!
    const existing = getEntry(si)
    setDraft(existing
      ? { ...existing }
      : { slot_index: si, type: 'BLF', blf_type: 'normal', label: '', target_uri: '' })
    setEditPos(pos)
  }

  const handleBlfSave = () => {
    if (editPos === null) return
    const si   = posToSlot(editPos)!
    const rest = entries.filter(e => e.slot_index !== si)
    const updated = (draft.target_uri?.trim() || draft.label?.trim())
      ? [...rest, { ...draft, slot_index: si }]
      : rest
    updated.sort((a, b) => (a.slot_index ?? 0) - (b.slot_index ?? 0))
    onChange(updated)
    setEditPos(null)
  }

  const handleBlfClear = () => {
    if (editPos === null) return
    onChange(entries.filter(e => e.slot_index !== posToSlot(editPos)!))
    setEditPos(null)
  }

  // ── Soft key helpers ─────────────────────────────────────────────────
  const getSk = (state: PhoneState, idx: number) =>
    softKeys.find(sk => sk.phone_state === state && sk.slot_index === idx)

  const getSkLabel = (state: PhoneState, idx: number) =>
    getSk(state, idx)?.label ?? SK_DEFAULTS[state][idx]?.label ?? ''

  const openSkEdit = (idx: number) => {
    const existing = getSk(phoneState, idx)
    const def = SK_DEFAULTS[phoneState][idx]
    setSkDraft(existing
      ? { ...existing }
      : { phone_state: phoneState, slot_index: idx, label: def?.label ?? '', action: def?.action ?? '', enabled: true })
    setEditSkIdx(idx)
  }

  const handleSkSave = () => {
    if (editSkIdx === null || !onSoftKeysChange) return
    const def = SK_DEFAULTS[phoneState][editSkIdx]
    const edited = {
      phone_state: phoneState,
      slot_index: editSkIdx,
      label: skDraft.label ?? def?.label ?? '',
      action: skDraft.action ?? def?.action ?? '',
      enabled: skDraft.enabled !== false,
    }
    const others = softKeys.filter(
      sk => !(sk.phone_state === phoneState && sk.slot_index === editSkIdx)
    )
    onSoftKeysChange([...others, edited])
    setEditSkIdx(null)
  }

  const handleSkClear = () => {
    if (editSkIdx === null || !onSoftKeysChange) return
    onSoftKeysChange(softKeys.filter(
      sk => !(sk.phone_state === phoneState && sk.slot_index === editSkIdx)
    ))
    setEditSkIdx(null)
  }

  const STATE_LABELS: Record<PhoneState, string> = {
    onhook: 'On Hook', offhook: 'Off Hook', incall: 'On Call',
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>

      {/* Phone image */}
      <Box sx={{ position: 'relative', display: 'inline-block', maxWidth: 452, width: '100%', lineHeight: 0, userSelect: 'none' }}>
        <img src="/phones/vvx410.jpg" alt="Polycom VVX 410"
          style={{ display: 'block', width: '100%', height: 'auto' }} draggable={false} />

        {/* ── BLF / Line key overlays ── */}
        {Array.from({ length: 12 }, (_, pos) => {
          const isSipLine = pos === 0
          const slotIdx   = posToSlot(pos)
          const entry     = slotIdx !== null ? getEntry(slotIdx) : undefined
          const effType   = isSipLine ? 'LINE' : (entry?.type ?? null)
          const color     = effType ? (TYPE_COLOR[effType] ?? '#888') : null
          const label     = isSipLine
            ? (phoneDisplayName || (phoneExtension ? `Ext ${phoneExtension}` : 'SIP Line'))
            : (entry?.label || entry?.target_uri?.slice(0, 12) || '')
          const tooltip   = isSipLine
            ? `SIP Line · ${phoneExtension ?? 'click for info'}`
            : entry
              ? `Key ${pos + 1}: ${entry.type} · ${entry.target_uri || entry.label || '—'}`
              : `Key ${pos + 1} — click to configure`

          return (
            <Tooltip key={pos} title={tooltip} placement={pos >= 6 ? 'right' : 'left'} arrow>
              <Box onClick={() => openEdit(pos)} style={posStyle(pos)} sx={{
                display: 'flex', alignItems: 'center', gap: '2px', px: '3px',
                cursor: 'pointer', overflow: 'hidden', border: '0.5px solid',
                borderColor: isSipLine ? 'rgba(0,188,212,0.80)' : color ? `${color}66` : 'rgba(255,255,255,0.15)',
                bgcolor: isSipLine ? 'rgba(0,188,212,0.30)' : entry ? 'rgba(0,0,0,0.55)' : 'rgba(0,0,0,0.08)',
                transition: 'background-color 0.1s',
                '&:hover': { bgcolor: 'rgba(0,0,0,0.72)', borderColor: color ? `${color}cc` : 'rgba(255,255,255,0.45)', zIndex: 4 },
              }}>
                {isSipLine
                  ? <PhoneInTalkIcon sx={{ fontSize: '8px', color: TYPE_COLOR.LINE, flexShrink: 0 }} />
                  : <Box sx={{ width: 4, height: 4, borderRadius: '50%', flexShrink: 0, bgcolor: color ?? '#333', boxShadow: color ? `0 0 3px ${color}` : 'none' }} />}
                <Typography sx={{ fontSize: '6.5px', fontFamily: '"Roboto Mono","Courier New",monospace', fontWeight: isSipLine || entry ? 700 : 400, color: isSipLine ? TYPE_COLOR.LINE : entry ? '#eee' : '#444', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', lineHeight: 1, flex: 1, minWidth: 0 }}>
                  {label || ' '}
                </Typography>
                <Typography sx={{ fontSize: '5px', color: 'rgba(255,255,255,0.18)', flexShrink: 0, lineHeight: 1 }}>{pos + 1}</Typography>
              </Box>
            </Tooltip>
          )
        })}

        {/* ── Soft key row overlays ── */}
        {[0, 1, 2, 3].map(i => {
          const customSk = getSk(phoneState, i)
          const label    = getSkLabel(phoneState, i)
          const isCustom = !!customSk
          return (
            <Tooltip key={`sk-${i}`} title={`Soft key ${i + 1} (${STATE_LABELS[phoneState]}) — click to edit`} arrow>
              <Box
                onClick={() => openSkEdit(i)}
                style={{
                  position: 'absolute',
                  left:   `${SK_LEFT + i * SK_BTN_W}%`,
                  top:    `${SK_TOP}%`,
                  width:  `${SK_BTN_W}%`,
                  height: `${SK_H}%`,
                  boxSizing: 'border-box',
                }}
                sx={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  border:  '0.5px solid',
                  borderColor: isCustom ? 'rgba(33,150,243,0.60)' : 'rgba(255,255,255,0.22)',
                  bgcolor:     isCustom ? 'rgba(33,150,243,0.20)' : 'rgba(0,0,0,0.35)',
                  cursor: 'pointer', overflow: 'hidden',
                  '&:hover': { bgcolor: 'rgba(0,0,0,0.60)', borderColor: 'rgba(255,255,255,0.50)', zIndex: 4 },
                }}
              >
                <Typography sx={{ fontSize: '5.5px', fontFamily: '"Roboto Mono","Courier New",monospace', color: isCustom ? '#90caf9' : 'rgba(255,255,255,0.70)', lineHeight: 1, whiteSpace: 'nowrap' }}>
                  {label || '—'}
                </Typography>
              </Box>
            </Tooltip>
          )
        })}
      </Box>

      {/* Phone state toggle — controls which soft key labels are shown */}
      <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mt: 1.5 }}>
        <Typography variant="caption" color="text.secondary" sx={{ fontSize: '10px' }}>Soft keys:</Typography>
        <ToggleButtonGroup
          value={phoneState}
          exclusive
          onChange={(_, v) => v && setPhoneState(v)}
          size="small"
          sx={{ '& .MuiToggleButton-root': { py: 0.3, px: 1.2, fontSize: '10px', textTransform: 'none' } }}
        >
          <ToggleButton value="onhook">On Hook</ToggleButton>
          <ToggleButton value="offhook">Off Hook</ToggleButton>
          <ToggleButton value="incall">On Call</ToggleButton>
        </ToggleButtonGroup>
      </Stack>

      {/* Legend */}
      <Stack direction="row" spacing={2} sx={{ mt: 1 }} flexWrap="wrap" useFlexGap justifyContent="center">
        <Stack direction="row" alignItems="center" spacing={0.5}>
          <PhoneInTalkIcon sx={{ fontSize: '11px', color: TYPE_COLOR.LINE }} />
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '10px' }}>SIP Line</Typography>
        </Stack>
        {(['BLF', 'SPEED_DIAL', 'PARK'] as const).map(t => (
          <Stack key={t} direction="row" alignItems="center" spacing={0.5}>
            <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: TYPE_COLOR[t], boxShadow: `0 0 3px ${TYPE_COLOR[t]}` }} />
            <Typography variant="caption" color="text.secondary" sx={{ fontSize: '10px' }}>{t.replace('_', ' ')}</Typography>
          </Stack>
        ))}
        <Stack direction="row" alignItems="center" spacing={0.5}>
          <Box sx={{ width: 7, height: 7, borderRadius: '50%', bgcolor: 'rgba(33,150,243,0.4)', border: '1px solid #2196f3' }} />
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: '10px' }}>Custom soft key</Typography>
        </Stack>
      </Stack>

      {/* ── SIP Line info dialog ── */}
      <Dialog open={showLine} onClose={() => setShowLine(false)} maxWidth="xs" fullWidth>
        <DialogTitle>
          <Stack direction="row" alignItems="center" spacing={1}>
            <PhoneInTalkIcon sx={{ color: TYPE_COLOR.LINE }} />
            <span>Key 1 — SIP Line</span>
          </Stack>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <Alert severity="info" icon={<InfoOutlinedIcon />} sx={{ fontSize: '0.78rem' }}>
              The SIP Line key is always reserved for the phone's primary registration.
              Edit the extension and display name in the <strong>Basic Info</strong> or <strong>SIP Settings</strong> tabs.
            </Alert>
            <TextField label="Extension"    size="small" value={phoneExtension   || ''} InputProps={{ readOnly: true }} />
            <TextField label="Display Name" size="small" value={phoneDisplayName || ''} InputProps={{ readOnly: true }} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setShowLine(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* ── BLF key edit dialog ── */}
      <Dialog open={editPos !== null} onClose={() => setEditPos(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ pb: 1 }}>
          Key {editPos !== null ? editPos + 1 : ''}
          <Typography component="span" variant="caption" sx={{ ml: 1, color: 'text.secondary' }}>
            {editPos !== null && (editPos < 6 ? 'left column' : 'right column')}
          </Typography>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <TextField label="Label" size="small" autoFocus
              value={draft.label ?? ''} onChange={e => setDraft(d => ({ ...d, label: e.target.value }))}
              helperText="Shown on the phone display" />
            <TextField label="Target extension or SIP URI" size="small"
              value={draft.target_uri ?? ''} onChange={e => setDraft(d => ({ ...d, target_uri: e.target.value }))}
              placeholder="e.g. 1001 or sip:1001@pbx.company.com" />
            <FormControl size="small">
              <InputLabel>Type</InputLabel>
              <Select value={draft.type ?? 'BLF'} label="Type" onChange={e => setDraft(d => ({ ...d, type: e.target.value }))}>
                <MenuItem value="BLF">BLF — Busy Lamp Field</MenuItem>
                <MenuItem value="SPEED_DIAL">Speed Dial</MenuItem>
                <MenuItem value="PARK">Park</MenuItem>
              </Select>
            </FormControl>
            <FormControl size="small">
              <InputLabel>Mode</InputLabel>
              <Select value={draft.blf_type ?? 'normal'} label="Mode" onChange={e => setDraft(d => ({ ...d, blf_type: e.target.value }))}>
                <MenuItem value="normal">Normal</MenuItem>
                <MenuItem value="automata">Automata</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button color="error" size="small" onClick={handleBlfClear}
            disabled={editPos === null || !getEntry(posToSlot(editPos)!)}>Clear Key</Button>
          <Box sx={{ flex: 1 }} />
          <Button onClick={() => setEditPos(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleBlfSave}>Save</Button>
        </DialogActions>
      </Dialog>

      {/* ── Soft key edit dialog ── */}
      <Dialog open={editSkIdx !== null} onClose={() => setEditSkIdx(null)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ pb: 1 }}>
          Soft Key {editSkIdx !== null ? editSkIdx + 1 : ''} —{' '}
          <Typography component="span" variant="caption" color="primary.main">
            {STATE_LABELS[phoneState]}
          </Typography>
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <TextField label="Label" size="small" autoFocus
              value={skDraft.label ?? ''} onChange={e => setSkDraft(d => ({ ...d, label: e.target.value }))}
              helperText="Text shown on screen above this key" />
            <FormControl size="small">
              <InputLabel>Action preset</InputLabel>
              <Select
                value={ACTION_PRESETS.find(p => p.value === skDraft.action) ? skDraft.action ?? '' : '__custom__'}
                label="Action preset"
                onChange={e => {
                  if (e.target.value === '__custom__') return
                  const preset = ACTION_PRESETS.find(p => p.value === e.target.value)
                  setSkDraft(d => ({ ...d, action: e.target.value, label: d.label || preset?.label || '' }))
                }}
              >
                {ACTION_PRESETS.map(p => (
                  <MenuItem key={p.value} value={p.value}>{p.label}</MenuItem>
                ))}
                <MenuItem value="__custom__">Custom macro…</MenuItem>
              </Select>
            </FormControl>
            <TextField label="Action / Macro" size="small" multiline maxRows={3}
              value={skDraft.action ?? ''}
              onChange={e => setSkDraft(d => ({ ...d, action: e.target.value }))}
              placeholder="e.g. $FTransfer$"
              helperText="EFK macro executed when key is pressed" />
            <FormControl size="small">
              <InputLabel>Enabled</InputLabel>
              <Select value={skDraft.enabled !== false ? '1' : '0'} label="Enabled"
                onChange={e => setSkDraft(d => ({ ...d, enabled: e.target.value === '1' }))}>
                <MenuItem value="1">Yes</MenuItem>
                <MenuItem value="0">No</MenuItem>
              </Select>
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button color="error" size="small" onClick={handleSkClear}
            disabled={editSkIdx === null || !getSk(phoneState, editSkIdx)}>
            Reset to Default
          </Button>
          <Box sx={{ flex: 1 }} />
          <Button onClick={() => setEditSkIdx(null)}>Cancel</Button>
          <Button variant="contained" onClick={handleSkSave}>Save</Button>
        </DialogActions>
      </Dialog>
    </Box>
  )
}
