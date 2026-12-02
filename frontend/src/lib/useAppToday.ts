import { today } from '@/lib/format'
import { useAuthStore } from '@/stores/useAuthStore'
import { usePrefsStore } from '@/stores/usePrefsStore'

/** 返回以服务端偏好时区（TZ）为准的当日 YYYY-MM-DD 字符串。 */
export function useAppToday() {
  const timeZone = usePrefsStore((state) => state.preferences?.time_zone ?? 'Asia/Shanghai')
  const preferencesToday = usePrefsStore((state) => state.preferences?.today)
  const authToday = useAuthStore((state) => state.today)
  return preferencesToday || authToday || today(timeZone)
}
