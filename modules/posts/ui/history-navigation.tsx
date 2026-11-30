'use client'

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

type HistoryNavigationState = {
  activeIndex: number
  totalHunks: number
}

type HistoryNavigationContextValue = HistoryNavigationState & {
  jumpCommand: { index: number; seq: number } | null
  reportSummary: (summary: HistoryNavigationState) => void
  requestJump: (index: number) => void
}

const HistoryNavigationContext = createContext<HistoryNavigationContextValue | null>(null)

/**
 * 在管理端修订历史工作台的对比主体与移动端底部 Dock 之间共享变更块跳转状态。
 */
export function HistoryWorkbenchProvider({ children }: { children: ReactNode }) {
  const [summary, setSummary] = useState<HistoryNavigationState>({ activeIndex: -1, totalHunks: 0 })
  const [jumpCommand, setJumpCommand] = useState<{ index: number; seq: number } | null>(null)

  const reportSummary = useCallback((next: HistoryNavigationState) => {
    setSummary(prev =>
      prev.activeIndex === next.activeIndex && prev.totalHunks === next.totalHunks ? prev : next,
    )
  }, [])

  const requestJump = useCallback((index: number) => {
    setJumpCommand(prev => ({ index, seq: (prev?.seq ?? 0) + 1 }))
  }, [])

  const value = useMemo(
    () => ({
      activeIndex: summary.activeIndex,
      totalHunks: summary.totalHunks,
      jumpCommand,
      reportSummary,
      requestJump,
    }),
    [jumpCommand, reportSummary, requestJump, summary.activeIndex, summary.totalHunks],
  )

  return (
    <HistoryNavigationContext.Provider value={value}>
      {children}
    </HistoryNavigationContext.Provider>
  )
}

export function useHistoryWorkbenchNavigation() {
  return useContext(HistoryNavigationContext)
}
