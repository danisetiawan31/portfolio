/** Where a project card sits on a phone: in the hero stack, docked, or landed. */
export type DeckPlace = 'hero' | 'deck' | 'slot'

// Positions in the viewport, as a share of its height. Entering and leaving use
// different lines so that a wavering finger does not make a card flicker.
const DOCK = { enter: 0.12, leave: 0.2 }
const LAND = { enter: 0.72, leave: 0.8 }

export function getDeckPlaces({
  scrollTop,
  viewportHeight,
  stackTop,
  slotTops,
  previous,
}: {
  scrollTop: number
  viewportHeight: number
  /** Document position of the hero stack. */
  stackTop: number
  /** Document position of each card's place in the grid. */
  slotTops: number[]
  previous: DeckPlace[]
}): DeckPlace[] {
  const passed = (top: number, line: typeof DOCK, inside: boolean) =>
    top - scrollTop < viewportHeight * (inside ? line.leave : line.enter)

  const wasDocked = previous.some((place) => place !== 'hero')
  const docked = passed(stackTop, DOCK, wasDocked)

  return slotTops.map((slotTop, index) => {
    if (passed(slotTop, LAND, previous[index] === 'slot')) return 'slot'
    return docked ? 'deck' : 'hero'
  })
}

/** A finger or a wheel moves the page a little per event; anything more jumped. */
export function isScrollJump(from: number, to: number, viewportHeight: number) {
  return Math.abs(to - from) > viewportHeight * 0.75
}
