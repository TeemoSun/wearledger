import { Badge } from '@/components/ui/Badge'
import { seasonInfo, statusLabels } from '@/lib/catalog'
import type { GarmentStatus, Season } from '@/types/api'

export function StatusBadge({ status }: { status: GarmentStatus }) {
  return <Badge tone={status === 'active' ? 'positive' : status === 'idle' ? 'caution' : 'neutral'}>{statusLabels[status]}</Badge>
}

export function SeasonBadges({ seasons }: { seasons: Season[] }) {
  return seasons.length === 4
    ? <Badge>四季</Badge>
    : <span className="inline-flex flex-wrap gap-1">
        {seasons.map((season) => <Badge key={season} className="px-1.5" tone="neutral">{seasonInfo[season].short}</Badge>)}
      </span>
}
