"use client"

import * as React from "react"

export type ImmediateFocusReturnOptions = {
  /** The element that receives focus when the overlay closes; defaults to the element focused at open. */
  returnFocusRef?: React.RefObject<HTMLElement | null>
  /** `false` leaves focus alone on close (the caller moves it itself). */
  returnFocus?: boolean
}

type CloseAutoFocusHandler = (event: Event) => void

/** Lets an overlay's content cancel its own focus move when focus was already returned. */
export const ImmediateFocusReturnContext =
  React.createContext<CloseAutoFocusHandler | null>(null)

/**
 * Returns focus to the opener at the start of closing instead of after the exit animation.
 * Records the focused element when `open` turns true (before the overlay moves focus inside) and
 * focuses it, or `returnFocusRef`, as soon as `open` turns false, if it is still on the page. The returned
 * handler is for the content's `onCloseAutoFocus`: it cancels the later focus move when focus is
 * already there.
 */
export function useImmediateFocusReturn(
  open: boolean,
  { returnFocusRef, returnFocus = true }: ImmediateFocusReturnOptions = {}
): CloseAutoFocusHandler {
  const openerRef = React.useRef<HTMLElement | null>(null)
  const returnedToRef = React.useRef<HTMLElement | null>(null)
  const wasOpenRef = React.useRef(false)

  // Layout effect: runs before the overlay moves focus inside, so the opener is still focused.
  React.useLayoutEffect(() => {
    if (!open) return
    const active = document.activeElement
    openerRef.current = active instanceof HTMLElement ? active : null
    returnedToRef.current = null
  }, [open])

  // Passive effect: runs after the overlay has released its focus trap in the same commit
  // (flushed together with the state change for user-initiated closes), while the exit
  // animation is only starting.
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
