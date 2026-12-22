import { createContext } from 'react'

/** What a HierarchyTree tells its rows: they are treeitems, and which one holds the roving tab stop. */
export interface HierarchyTreeContextValue {
  activeId: string | null
  setActiveId: (id: string) => void
}

export const HierarchyTreeContext = createContext<HierarchyTreeContextValue | null>(null)
