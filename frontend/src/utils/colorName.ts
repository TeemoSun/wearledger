import { NTC_HEX_ZH } from './ntcHexZh'

type NtcModule = { init: () => void; name: (hex: string) => [string, string, boolean] }

// ntcjs 体积较大且仅在选色时用到，按需加载并缓存
let ntcPromise: Promise<NtcModule | null> | null = null

function loadNtc(): Promise<NtcModule | null> {
  ntcPromise ??= import('ntcjs').then((mod) => {
    const ntc = (mod.default ?? mod) as NtcModule
    ntc.init()
    return ntc
  }).catch(() => null)
  return ntcPromise
}

/** 规范为 ntcjs 需要的 #RRGGBB 大写格式；#RGB 先扩展为 6 位 */
function normalize(hex: string): string | null {
  const value = hex.trim().replace(/^#/, '').toLowerCase()
  if (/^[\da-f]{6}$/.test(value)) return value.toUpperCase()
  if (/^[\da-f]{3}$/.test(value)) return value.replace(/([\da-f])/g, '$1$1').toUpperCase()
  return null
}

/**
 * 将任意色值映射为中文颜色名称：
 * 先用 ntcjs 最近色匹配得到 hex，再反查中文字典；未命中时回退英文名，无匹配返回空串。
 */
export async function chineseColorName(hex: string): Promise<string> {
  const value = normalize(hex)
  if (!value) return ''
  const direct = NTC_HEX_ZH[value as keyof typeof NTC_HEX_ZH]
  if (direct) return direct
  const ntc = await loadNtc()
  if (!ntc) return ''
  const [matchedHex, englishName] = ntc.name(`#${value}`)
  return NTC_HEX_ZH[matchedHex.replace('#', '') as keyof typeof NTC_HEX_ZH] ?? englishName
}
