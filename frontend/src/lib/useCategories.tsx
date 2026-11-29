import { createContext, use, type ReactNode } from 'react'
import { useApiData } from '@/lib/useApiData'
import type { Category } from '@/types/api'

const CategoriesContext = createContext<ReturnType<typeof useApiData<Category[]>> | null>(null)

export function CategoriesProvider({ children }: { children: ReactNode }) {
  const categories = useApiData<Category[]>('/categories')
  return <CategoriesContext value={categories}>{children}</CategoriesContext>
}

export function useCategories() {
  const categories = use(CategoriesContext)
  if (!categories) throw new Error('CategoriesProvider is missing')
  return categories
}
