import { describe, expect, it } from 'vitest'
import { getFlightFrame, type FlightGeometry } from './card-flight'

const card = { x: 1000, y: 400, width: 500 }

const geometry: FlightGeometry = {
  cards: [card, card, card, card],
  slots: [
    { x: 500, y: 1100, width: 550 },
    { x: 1050, y: 1100, width: 550 },
    { x: 500, y: 1500, width: 550 },
    { x: 1050, y: 1500, width: 550 },
  ],
  firstLanding: 700,
  secondLanding: 1100,
}

const pose = { x: 40, y: -4, rotate: 4 }

describe('getFlightFrame', () => {
  it('keeps the stack pose at the top of the page', () => {
    expect(getFlightFrame(1, 0, geometry, pose)).toEqual({
      x: 40,
      y: -4,
      scale: 1,
      rotate: 4,
      lift: 1,
      caption: 0,
    })
  })

  it('puts a first-row card exactly in its slot at the first landing', () => {
    expect(getFlightFrame(1, 700, geometry, pose)).toEqual({
      x: 50,
      y: 700,
      scale: 1.1,
      rotate: 0,
      lift: 0,
      caption: 1,
    })
  })

  it('tucks a second-row card under the card above it at the first landing', () => {
    expect(getFlightFrame(2, 700, geometry, pose)).toEqual({
      x: -500,
      y: 700,
      scale: 1.1,
      rotate: 0,
      lift: 0,
      caption: 0,
    })
  })

  it('lands a second-row card in its own slot and keeps it there', () => {
    const landed = {
      x: -500,
      y: 1100,
      scale: 1.1,
      rotate: 0,
      lift: 0,
      caption: 1,
    }

    expect(getFlightFrame(2, 1100, geometry, pose)).toEqual(landed)
    expect(getFlightFrame(2, 5000, geometry, pose)).toEqual(landed)
  })

  it('follows the scroll between the two rows', () => {
    const frame = getFlightFrame(3, 900, geometry, pose)

    expect(frame).toMatchObject({ x: 50, y: 900, caption: 0 })
    expect(frame.lift).toBeCloseTo(1)
  })
})
