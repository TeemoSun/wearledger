import { groups } from '@/lib/catalog'
import type { Category, CategoryGroup } from '@/types/api'

export function groupCategories(categories: Category[]) {
  const byGroup = new Map<CategoryGroup, Category[]>()
  for (const category of categories) {
    const items = byGroup.get(category.group_name)
    if (items) items.push(category)
    else byGroup.set(category.group_name, [category])
  }
  return groups.flatMap((group) => {
    const items = byGroup.get(group)
    return items ? [{ group, items }] : []
  })
}

export function categoryOptions(categories: Category[]) {
  return groupCategories(categories).map(({ group, items }) => ({
    group,
    options: items.map((category) => ({ label: category.name, value: String(category.id) })),
  }))
}
