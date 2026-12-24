export const FLIGHT_CARD_COUNT = 4

export type Box = { x: number; y: number; width: number }

export type StackPose = { x: number; y: number; rotate: number }

export type FlightGeometry = {
  cards: Box[]
  slots: Box[]
  firstLanding: number
  secondLanding: number
}

export type FlightFrame = {
  x: number
  y: number
  scale: number
  rotate: number
  lift: number
  caption: number
}

const clamp = (value: number) => Math.min(1, Math.max(0, value))
const mix = (from: number, to: number, t: number) => from + (to - from) * t

/**
 * Where hero card `index` is at a given page scroll. The first row flies from
 * the stack to its grid slot. The second row hides under the first row, then
 * slides down to its own slot while the visitor keeps scrolling.
 */
export function getFlightFrame(
  index: number,
  scroll: number,
  geometry: FlightGeometry,
  pose: StackPose,
): FlightFrame {
  const { cards, slots, firstLanding, secondLanding } = geometry
  const card = cards[index]
  const inSlot = (slot: Box) => ({
    x: slot.x - card.x,
    y: slot.y - card.y,
    scale: slot.width / card.width,
    rotate: 0,
  })
  const secondRow = index >= 2
  const descending = secondRow && scroll > firstLanding

  const from = descending ? inSlot(slots[index - 2]) : { ...pose, scale: 1 }
  const to = inSlot(slots[secondRow && !descending ? index - 2 : index])
  const progress = clamp(
    descending
      ? (scroll - firstLanding) / (secondLanding - firstLanding)
      : scroll / firstLanding,
  )
  const eased = progress * progress * (3 - 2 * progress)

  return {
    x: mix(from.x, to.x, eased),
    y: mix(from.y, to.y, eased),
    scale: mix(from.scale, to.scale, eased),
    rotate: mix(from.rotate, to.rotate, eased),
    lift: descending ? 4 * progress * (1 - progress) : 1 - eased,
    caption: secondRow && !descending ? 0 : clamp(1 - (1 - progress) * 5),
  }
}
