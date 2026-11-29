import { useCallback, useEffect, useRef, useState } from 'react'
import { useBlocker, type BlockerFunction } from 'react-router-dom'
import { useAuthStore } from '@/stores/useAuthStore'

export function useUnsavedChanges(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
}

export function useDraftState() {
  const [state, setState] = useState({ dirty: false, busy: false })
  // Save callbacks can update the draft and navigate within the same event.
  const current = useRef(state)
  const update = useCallback((change: Partial<typeof state>) => {
    current.current = { ...current.current, ...change }
    setState(current.current)
  }, [])
  return {
    ...state,
    current,
    update,
    clear: () => update({ dirty: false, busy: false }),
  }
}

export type DraftState = ReturnType<typeof useDraftState>

export function useDraftProtection(shouldBlock: BlockerFunction, active: boolean, busy: boolean, discardRoute: () => void) {
  const blocker = useBlocker((transition) => !!useAuthStore.getState().user && shouldBlock(transition))
  const reauthRequired = useAuthStore((state) => state.reauthRequired)
  const [discardLocal, setDiscardLocal] = useState<(() => void)>()
  useUnsavedChanges(active)

  useEffect(() => {
    if (blocker.state === 'blocked' && (!active || reauthRequired)) blocker.reset()
  }, [active, blocker, reauthRequired])

  function requestClose(draft: DraftState, close: () => void) {
    if (draft.current.current.busy) return
    if (draft.current.current.dirty) setDiscardLocal(() => close)
    else close()
  }

  const routeBlocked = blocker.state === 'blocked' && active
  return {
    requestClose,
    confirmation: !reauthRequired && !busy && (routeBlocked || discardLocal) ? {
      title: '放弃未保存的修改？',
      description: '放弃后，尚未保存的内容将丢失。',
      cancel: '继续编辑',
      action: '放弃修改',
      onClose: () => {
        if (blocker.state === 'blocked') blocker.reset()
        setDiscardLocal(undefined)
      },
      onConfirm: () => {
        if (routeBlocked) {
          discardRoute()
          blocker.proceed()
        } else {
          discardLocal?.()
        }
      },
    } : undefined,
  }
}
