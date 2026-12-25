import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

/**
 * An action a page adds for its photos, e.g. "Not Blondie" on the page of a
 * person: shown in the selection bar for the marked photos, and in the
 * right-click menu of a photo for that photo.
 */
export type PageMediaAction = {
  key: string
  label: string
  /** e.g. 'negative' for one that takes something away */
  variant?: 'negative' | 'positive'
  /** runs it for these photos; fromSelection: they are the marked ones */
  run(mediaIDs: string[], fromSelection: boolean): void
}

type PageMediaActionsState = {
  /** heading of the actions, e.g. "Face" */
  group: string | null
  actions: PageMediaAction[]
}

const ActionsContext = createContext<PageMediaActionsState>({
  group: null,
  actions: [],
})
const SetActionsContext = createContext<
  ((state: PageMediaActionsState) => void) | null
>(null)

/** Holds the actions a page adds for its photos; part of MediaSelectionProvider */
export const PageMediaActionsProvider = ({
  children,
}: {
  children: React.ReactNode
}) => {
  const [state, setState] = useState<PageMediaActionsState>({
    group: null,
    actions: [],
  })
  return (
    <SetActionsContext.Provider value={setState}>
      <ActionsContext.Provider value={state}>
        {children}
      </ActionsContext.Provider>
    </SetActionsContext.Provider>
  )
}

/** The actions the page added for its photos */
export const usePageMediaActions = () => useContext(ActionsContext)

/**
 * Adds actions for the photos of the page while the calling component is
 * shown. The actions may be new objects on every render: they are registered
 * again only when their keys or labels change.
 */
export const useRegisterPageMediaActions = (
  group: string,
  actions: PageMediaAction[]
) => {
  const setActions = useContext(SetActionsContext)
  const latest = useRef(actions)
  latest.current = actions

  const signature = JSON.stringify([
    group,
    actions.map(action => [action.key, action.label, action.variant]),
  ])

  const stable = useMemo(
    () =>
      actions.map(action => ({
        key: action.key,
        label: action.label,
        variant: action.variant,
        run: (mediaIDs: string[], fromSelection: boolean) =>
          latest.current
            .find(current => current.key === action.key)
            ?.run(mediaIDs, fromSelection),
      })),
    [signature]
  )

  useEffect(() => {
    if (!setActions) return
    setActions({ group, actions: stable })
    return () => setActions({ group: null, actions: [] })
  }, [setActions, stable])
}
