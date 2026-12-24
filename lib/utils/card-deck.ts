/** Centre, width and tilt of a card. */
export type Pose = { x: number; y: number; width: number; rotate: number }

/** Where a project card is on a phone, for one scroll position. */
export type DeckStep =
  | { place: 'hero' | 'deck' | 'slot' }
  | {
      place: 'flying'
      from: 'hero' | 'deck'
      to: 'deck' | 'slot'
      /** 0 to 1, in step with the scroll. */
      progress: number
    }

// Where on the screen a flight starts and ends, as a share of its height: the
// top of the hero stack for tucking away, the top of a slot for landing.
const DOCK = { from: 0.55, to: 0 }
const LAND = { from: 0.95, to: 0.55 }

export function getDeckSteps({
  scrollTop,
  viewportHeight,
  stackTop,
  slotTops,
}: {
  scrollTop: number
  viewportHeight: number
  /** Document position of the hero stack. */
  stackTop: number
  /** Document position of each card's place in the grid. */
  slotTops: number[]
}): DeckStep[] {
  // The scroll position at which `top` is `line` of the way down the screen.
  const at = (top: number, line: number) =>
    Math.max(0, top - viewportHeight * line)
  const dockStart = at(stackTop, DOCK.from)
  const dockEnd = at(stackTop, DOCK.to)

  const flight = (
    from: 'hero' | 'deck',
    to: 'deck' | 'slot',
    start: number,
    end: number,
  ): DeckStep => ({
    place: 'flying',
    from,
    to,
    progress: (scrollTop - start) / (end - start),
  })

  return slotTops.map((slotTop) => {
    const landStart = at(slotTop, LAND.from)
    const landEnd = at(slotTop, LAND.to)

    if (scrollTop <= dockStart) return { place: 'hero' }
    // The slot shows up before the stack is docked: no detour to the corner.
    if (landStart < dockEnd) {
      return scrollTop < landEnd
        ? flight('hero', 'slot', dockStart, landEnd)
        : { place: 'slot' }
    }
    if (scrollTop < dockEnd) {
      return flight('hero', 'deck', dockStart, dockEnd)
    }
    if (scrollTop <= landStart) return { place: 'deck' }
    return scrollTop < landEnd
      ? flight('deck', 'slot', landStart, landEnd)
      : { place: 'slot' }
  })
}

/** The pose part-way between two others, easing out of one and into the other. */
export function mixPose(from: Pose, to: Pose, progress: number): Pose {
  const eased = progress * progress * (3 - 2 * progress)
  const mix = (a: number, b: number) => a + (b - a) * eased
  return {
    x: mix(from.x, to.x),
    y: mix(from.y, to.y),
    width: mix(from.width, to.width),
    rotate: mix(from.rotate, to.rotate),
  }
}
