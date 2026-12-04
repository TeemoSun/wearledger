import { api, json } from '@/api/client'
import type { Garment } from '@/types/api'

export type ReasoningEffort = 'low' | 'high' | 'max'

export interface AISettingsInput {
  base_url: string
  model: string
  effort: ReasoningEffort
  api_key: string
}

export interface AISettings extends Omit<AISettingsInput, 'api_key'> {
  has_key: boolean
  configured: boolean
  available: boolean
  max_tokens: number
}

export interface AIJob {
  id: number
  status: 'queued' | 'running' | 'failed' | 'done'
  stage: '' | 'recognizing' | 'segmenting' | 'reviewing' | 'repairing' | 'saving'
  /** Coarse completion percentage (0–100) maintained by the worker; 0 until running. */
  progress?: number
  attempts: number
  error?: string
  thumb_url?: string
  garment_id?: number
  garment?: Garment
  created_at: number
  updated_at: number
}

export interface AIJobs {
  configured: boolean
  available: boolean
  jobs: AIJob[]
}

export const aiSettingsPath = '/ai/settings'
export const aiJobsPath = '/ai/jobs'

export function saveAISettings(input: AISettingsInput) {
  return api<AISettings>(aiSettingsPath, json('PUT', input))
}

export function testAISettings(input: AISettingsInput) {
  return api<{ ok: boolean }>(aiSettingsPath + '/test', json('POST', input))
}

export function uploadAIJob(file: File, requestKey: string) {
  const body = new FormData()
  body.set('file', file)
  return api<AIJob>(aiJobsPath, { method: 'POST', headers: { 'Idempotency-Key': requestKey }, body })
}

export function deleteAIJob(id: number) {
  return api<void>(`${aiJobsPath}/${id}`, { method: 'DELETE' })
}

export function retryAIJob(id: number) {
  return api<AIJob>(`${aiJobsPath}/${id}/retry`, { method: 'POST' })
}
