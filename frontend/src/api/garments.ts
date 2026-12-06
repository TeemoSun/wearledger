import { api, json } from './client'
import type { Garment, GarmentInput } from '@/types/api'

export function saveGarment(input: GarmentInput, id?: number) {
  return api<Garment>(id ? `/garments/${id}` : '/garments', json(id ? 'PUT' : 'POST', input))
}

export function uploadGarmentImage(id: number, file: File) {
  const body = new FormData()
  body.append('file', file)
  return api<Garment>(`/garments/${id}/image`, { method: 'POST', body })
}
