'use client'

import { useEffect, useState, type RefObject } from 'react'
import { type Box, type FlightGeometry } from '@/lib/utils/card-flight'

// Wide screens only: below this the hero and the grid are a single column and
// the cards would have to fly too far.
const WIDE_SCREEN = '(min-width: 1024px)'
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

// Position from the layout tree, so CSS transforms (ours and the grid's reveal
// animation) do not move the numbers.
export function layoutPosition(element: HTMLElement) {
  let left = 0
  let top = 0
  let node: HTMLElement | null = element
  while (node) {
    left += node.offsetLeft
    top += node.offsetTop
    node = node.offsetParent as HTMLElement | null
  }
  return { left, top }
}

function layoutBox(element: HTMLElement): Box {
  const { left, top } = layoutPosition(element)
  return {
    x: left + element.offsetWidth / 2,
    y: top + element.offsetHeight / 2,
    width: element.offsetWidth,
  }
}

function measure(cards: (HTMLElement | null)[]): FlightGeometry | null {
  const present = cards.filter((card): card is HTMLElement => card !== null)
  const slots = present.map((_, index) =>
    document.querySelector<HTMLElement>(`[data-flight-slot="${index}"]`),
  )
  if (present.length === 0 || slots.some((slot) => !slot)) return null

  const boxes = slots.map((slot) => layoutBox(slot as HTMLElement))
  const section = (slots[0] as HTMLElement).closest('section')
  if (!section) return null

  // Same scroll position the "Projects" menu link stops at.
  const firstLanding =
    layoutPosition(section).top -
    (parseFloat(getComputedStyle(section).scrollMarginTop) || 0)
  const rowHeight = boxes[2] ? boxes[2].y - boxes[0].y : 0

  return {
    cards: present.map(layoutBox),
    slots: boxes,
    firstLanding: Math.max(1, firstLanding),
    secondLanding: Math.max(1, firstLanding) + Math.max(1, rowHeight),
  }
}

/** Returns null when the cards should keep their normal hero behaviour. */
export function useCardFlight(
  cardRefs: RefObject<(HTMLElement | null)[]>,
): FlightGeometry | null {
  const [geometry, setGeometry] = useState<FlightGeometry | null>(null)

  useEffect(() => {
    const wide = window.matchMedia(WIDE_SCREEN)
    const reduced = window.matchMedia(REDUCED_MOTION)
    let frame = 0

    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const next =
          wide.matches && !reduced.matches
            ? measure(cardRefs.current ?? [])
            : null
        setGeometry((previous) =>
          JSON.stringify(previous) === JSON.stringify(next) ? previous : next,
        )
      })
    }

    // The body resizes when sections stream in, images load or fonts swap.
    const observer = new ResizeObserver(update)
    observer.observe(document.body)
    window.addEventListener('resize', update)
    wide.addEventListener('change', update)
    reduced.addEventListener('change', update)
    update()

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', update)
      wide.removeEventListener('change', update)
      reduced.removeEventListener('change', update)
    }
  }, [cardRefs])

  return geometry
}
