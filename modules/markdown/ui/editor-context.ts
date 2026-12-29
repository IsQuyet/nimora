'use client'

import { createContext } from 'react'
import type { MermaidSvgMap } from '../mermaid-static'

// setEditable 不会通知 React NodeView；通过 EditorContent 的门户同步交互权限。
export const EditorMode = createContext(false)
export const MermaidSvgCache = createContext<MermaidSvgMap | undefined>(undefined)
