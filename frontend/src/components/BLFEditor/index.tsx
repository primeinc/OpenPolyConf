import { useState } from 'react'
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor, useSensor, useSensors,
  DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext, verticalListSortingStrategy, useSortable, arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Box, TextField, IconButton, Button, Select, MenuItem, FormControl, InputLabel,
  Paper, Typography, Stack, ToggleButton, ToggleButtonGroup,
} from '@mui/material'
import DragHandleIcon from '@mui/icons-material/DragHandle'
import DeleteIcon from '@mui/icons-material/Delete'
import AddIcon from '@mui/icons-material/Add'
import ViewListIcon from '@mui/icons-material/ViewList'
import PhoneAndroidIcon from '@mui/icons-material/PhoneAndroid'
import type { BLFEntry, SoftKey } from '../../types/phone'
import VVX410Visual from './VVX410Visual'
import VVX250Visual from './VVX250Visual'
import VVX450Visual from './VVX450Visual'

interface BLFEditorProps {
  entries: BLFEntry[]
  onChange: (entries: Partial<BLFEntry>[]) => void
  onAutoSaveBLF?: (entries: Partial<BLFEntry>[]) => void
  onAutoSaveSoftKeys?: (sks: Partial<SoftKey>[]) => void
  phoneModel?: string
  phoneExtension?: string | null
  phoneDisplayName?: string | null
  softKeys?: Partial<SoftKey>[]
  onSoftKeysChange?: (sks: Partial<SoftKey>[]) => void
}

function SortableBLFRow({
  entry,
  index,
  onChange,
  onDelete,
}: {
  entry: Partial<BLFEntry>
  index: number
  onChange: (idx: number, field: string, value: string) => void
  onDelete: (idx: number) => void
}) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id: entry.id || String(index) })
  const style = { transform: CSS.Transform.toString(transform), transition }

  return (
    <Paper ref={setNodeRef} style={style} variant="outlined" sx={{ p: 1.5, mb: 1 }}>
      <Stack direction="row" spacing={1} alignItems="center">
        <IconButton size="small" {...attributes} {...listeners} sx={{ cursor: 'grab' }}>
          <DragHandleIcon fontSize="small" />
        </IconButton>
        <Typography variant="caption" sx={{ minWidth: 24, color: 'text.secondary' }}>{index + 1}</Typography>
        <TextField
          size="small"
          label="Target (extension or URI)"
          value={entry.target_uri || ''}
          onChange={(e) => onChange(index, 'target_uri', e.target.value)}
          sx={{ flex: 2 }}
        />
        <TextField
          size="small"
          label="Label"
          value={entry.label || ''}
          onChange={(e) => onChange(index, 'label', e.target.value)}
          sx={{ flex: 1 }}
        />
        <FormControl size="small" sx={{ minWidth: 100 }}>
          <InputLabel>Type</InputLabel>
          <Select
            value={entry.type || 'BLF'}
            label="Type"
            onChange={(e) => onChange(index, 'type', e.target.value)}
          >
            <MenuItem value="BLF">BLF</MenuItem>
            <MenuItem value="SPEED_DIAL">Speed Dial</MenuItem>
            <MenuItem value="LINE">Line</MenuItem>
            <MenuItem value="PARK">Park</MenuItem>
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 110 }}>
          <InputLabel>Mode</InputLabel>
          <Select
            value={entry.blf_type || 'normal'}
            label="Mode"
            onChange={(e) => onChange(index, 'blf_type', e.target.value)}
          >
            <MenuItem value="normal">Normal</MenuItem>
            <MenuItem value="automata">Automata</MenuItem>
          </Select>
        </FormControl>
        <IconButton size="small" color="error" onClick={() => onDelete(index)}>
          <DeleteIcon fontSize="small" />
        </IconButton>
      </Stack>
    </Paper>
  )
}

export default function BLFEditor({ entries, onChange, onAutoSaveBLF, onAutoSaveSoftKeys, phoneModel, phoneExtension, phoneDisplayName, softKeys, onSoftKeysChange }: BLFEditorProps) {
  const supportsVisual = /^(VVX\s*)?(250|410|450)$/i.test(phoneModel ?? '')
  const [view, setView] = useState<'visual' | 'list'>(supportsVisual ? 'visual' : 'list')
  const [items, setItems] = useState<Partial<BLFEntry>[]>(entries)
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor))

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (over && active.id !== over.id) {
      const oldIndex = items.findIndex((i, idx) => (i.id || String(idx)) === active.id)
      const newIndex = items.findIndex((i, idx) => (i.id || String(idx)) === over.id)
      const reordered = arrayMove(items, oldIndex, newIndex).map((item, idx) => ({
        ...item,
        slot_index: idx,
      }))
      setItems(reordered)
      onChange(reordered)
    }
  }

  const handleChange = (idx: number, field: string, value: string) => {
    const updated = items.map((item, i) => i === idx ? { ...item, [field]: value } : item)
    setItems(updated)
    onChange(updated)
  }

  const handleDelete = (idx: number) => {
    const updated = items.filter((_, i) => i !== idx).map((item, i) => ({ ...item, slot_index: i }))
    setItems(updated)
    onChange(updated)
  }

  const handleAdd = () => {
    const newEntry: Partial<BLFEntry> = {
      slot_index: items.length,
      target_uri: '',
      label: '',
      type: 'BLF',
      blf_type: 'normal',
    }
    const updated = [...items, newEntry]
    setItems(updated)
    onChange(updated)
  }

  // Called from visual editors — syncs state and triggers auto-save
  const handleVisualChange = (updated: Partial<BLFEntry>[]) => {
    setItems(updated)
    onChange(updated)
    onAutoSaveBLF?.(updated)
  }

  const handleVisualSoftKeysChange = (sks: Partial<SoftKey>[]) => {
    onSoftKeysChange?.(sks)
    onAutoSaveSoftKeys?.(sks)
  }

  const ids = items.map((item, idx) => item.id || String(idx))

  return (
    <Box>
      <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ mb: 2 }}>
        <Typography variant="subtitle2">
          BLF Keys ({items.length})
        </Typography>

        {supportsVisual && (
          <ToggleButtonGroup
            value={view}
            exclusive
            onChange={(_, v) => v && setView(v)}
            size="small"
          >
            <ToggleButton value="visual" title="Visual phone editor">
              <PhoneAndroidIcon fontSize="small" sx={{ mr: 0.5 }} />
              <Typography variant="caption">Visual</Typography>
            </ToggleButton>
            <ToggleButton value="list" title="List editor">
              <ViewListIcon fontSize="small" sx={{ mr: 0.5 }} />
              <Typography variant="caption">List</Typography>
            </ToggleButton>
          </ToggleButtonGroup>
        )}
      </Stack>

      {view === 'visual' && supportsVisual ? (
        /^(VVX\s*)?250$/i.test(phoneModel ?? '') ? (
          <VVX250Visual
            entries={items}
            onChange={handleVisualChange}
            softKeys={softKeys}
            onSoftKeysChange={handleVisualSoftKeysChange}
            phoneExtension={phoneExtension}
            phoneDisplayName={phoneDisplayName}
          />
        ) : /^(VVX\s*)?450$/i.test(phoneModel ?? '') ? (
          <VVX450Visual
            entries={items}
            onChange={handleVisualChange}
            softKeys={softKeys}
            onSoftKeysChange={handleVisualSoftKeysChange}
            phoneExtension={phoneExtension}
            phoneDisplayName={phoneDisplayName}
          />
        ) : (
          <VVX410Visual
            entries={items}
            onChange={handleVisualChange}
            softKeys={softKeys}
            onSoftKeysChange={handleVisualSoftKeysChange}
            phoneExtension={phoneExtension}
            phoneDisplayName={phoneDisplayName}
          />
        )
      ) : (
        <>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              {items.map((entry, idx) => (
                <SortableBLFRow
                  key={entry.id || idx}
                  entry={entry}
                  index={idx}
                  onChange={handleChange}
                  onDelete={handleDelete}
                />
              ))}
            </SortableContext>
          </DndContext>
          <Button startIcon={<AddIcon />} onClick={handleAdd} size="small" sx={{ mt: 1 }}>
            Add BLF Key
          </Button>
        </>
      )}
    </Box>
  )
}
