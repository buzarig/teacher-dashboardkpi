"use client"

import * as React from "react"

export type ImmediateFocusReturnOptions = {
  returnFocusRef?: React.RefObject<HTMLElement | null>
  returnFocus?: boolean
}

type CloseAutoFocusHandler = (event: Event) => void

export const ImmediateFocusReturnContext =
  React.createContext<CloseAutoFocusHandler | null>(null)

export function useImmediateFocusReturn(
  open: boolean,
  { returnFocusRef, returnFocus = true }: ImmediateFocusReturnOptions = {}
): CloseAutoFocusHandler {
  const openerRef = React.useRef<HTMLElement | null>(null)
  const returnedToRef = React.useRef<HTMLElement | null>(null)
  const wasOpenRef = React.useRef(false)

  React.useLayoutEffect(() => {
    if (!open) return
    const active = document.activeElement
    openerRef.current = active instanceof HTMLElement ? active : null
    returnedToRef.current = null
  }, [open])

  React.useEffect(() => {
    const wasOpen = wasOpenRef.current
    wasOpenRef.current = open
    if (open || !wasOpen) return
    const opener = openerRef.current
    openerRef.current = null
    if (!returnFocus) return
    const target = returnFocusRef?.current?.isConnected
      ? returnFocusRef.current
      : opener?.isConnected
        ? opener
        : null
    if (target) {
      target.focus()
      returnedToRef.current = target
    }
  }, [open, returnFocus, returnFocusRef])

  return React.useCallback((event: Event) => {
    const target = returnedToRef.current
    if (target && document.activeElement === target) event.preventDefault()
  }, [])
}
