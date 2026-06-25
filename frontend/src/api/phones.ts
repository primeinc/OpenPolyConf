import apiClient from './client'
import type { Phone } from '../types/phone'
import type { PaginatedResponse } from '../types/api'

export const phonesApi = {
  async list(params?: { page?: number; page_size?: number; tenant_id?: string }): Promise<PaginatedResponse<Phone>> {
    const res = await apiClient.get('/phones', { params })
    return res.data
  },

  async get(id: string): Promise<Phone> {
    const res = await apiClient.get(`/phones/${id}`)
    return res.data
  },

  async create(data: Partial<Phone> & { sip_password: string }): Promise<Phone> {
    const res = await apiClient.post('/phones', data)
    return res.data
  },

  async update(id: string, data: Partial<Phone> & { sip_password?: string }): Promise<Phone> {
    const res = await apiClient.put(`/phones/${id}`, data)
    return res.data
  },

  async delete(id: string): Promise<void> {
    await apiClient.delete(`/phones/${id}`)
  },

  async bulkImport(file: File, dryRun: boolean = true): Promise<any> {
    const form = new FormData()
    form.append('file', file)
    const res = await apiClient.post(`/phones/bulk-import?dry_run=${dryRun}`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    })
    return res.data
  },

  async getBLF(phoneId: string): Promise<any[]> {
    const res = await apiClient.get(`/phones/${phoneId}/blf`)
    return res.data
  },

  async updateBLF(phoneId: string, entries: any[]): Promise<any[]> {
    const res = await apiClient.put(`/phones/${phoneId}/blf`, { entries })
    return res.data
  },

  async getSpeedDials(phoneId: string): Promise<any[]> {
    const res = await apiClient.get(`/phones/${phoneId}/speed-dials`)
    return res.data
  },

  async updateSpeedDials(phoneId: string, entries: any[]): Promise<any[]> {
    const res = await apiClient.put(`/phones/${phoneId}/speed-dials`, { entries })
    return res.data
  },

  async previewConfig(phoneId: string): Promise<{ xml_content: string }> {
    const res = await apiClient.get(`/phones/${phoneId}/config/preview`)
    // Backend returns raw text/xml — wrap it for the XMLPreview component
    const raw = res.data
    return { xml_content: typeof raw === 'string' ? raw : (raw?.xml_content ?? '') }
  },

  async getRevisions(phoneId: string): Promise<any[]> {
    const res = await apiClient.get(`/phones/${phoneId}/config/revisions`)
    return res.data
  },

  async getRevision(phoneId: string, revNum: number): Promise<any> {
    const res = await apiClient.get(`/phones/${phoneId}/config/revisions/${revNum}`)
    return res.data
  },

  async getDiff(phoneId: string, a: number, b: number): Promise<any> {
    const res = await apiClient.get(`/phones/${phoneId}/config/revisions/diff?a=${a}&b=${b}`)
    return res.data
  },

  async rollback(phoneId: string, revNum: number, summary?: string): Promise<any> {
    const res = await apiClient.post(`/phones/${phoneId}/config/revisions/${revNum}/rollback`, {
      change_summary: summary,
    })
    return res.data
  },

  async pushFirmware(phoneId: string): Promise<{ message: string; file: string; package: string }> {
    const res = await apiClient.post(`/phones/${phoneId}/push-firmware`)
    return res.data
  },
}
