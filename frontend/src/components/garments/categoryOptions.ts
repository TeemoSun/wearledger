import { groups } from '@/lib/catalog'
import type { Category } from '@/types/api'

export function categoryOptions(categories: Category[]) {
  return groups.flatMap((group) => {
    const options = categories.filter((category) => category.group_name === group)
      .map((category) => ({ label: category.name, value: String(category.id) }))
    return options.length ? [{ group, options }] : []
  })
}
