import { describe, expect, it } from 'vitest'
import { getDeckSteps, mixPose } from './card-deck'

// A phone 800px tall. The stack starts to tuck away when its top is 55% down the
// screen (scroll 560) and is docked when it reaches the top (scroll 1000).
const steps = (scrollTop: number) =>
  getDeckSteps({
    scrollTop,
    viewportHeight: 800,
    stackTop: 1000,
    slotTops: [1500, 1900],
  })

describe('getDeckSteps', () => {
  it('leaves the cards in the hero at the top of the page', () => {
    expect(steps(0)).toEqual([{ place: 'hero' }, { place: 'hero' }])
    expect(steps(560)).toEqual([{ place: 'hero' }, { place: 'hero' }])
  })

  it('moves in step with the scroll while tucking into the corner', () => {
    expect(steps(670)[1]).toEqual({
      place: 'flying',
      from: 'hero',
      to: 'deck',
      progress: 0.25,
    })
    expect(steps(890)[1]).toEqual({
      place: 'flying',
      from: 'hero',
      to: 'deck',
      progress: 0.75,
    })
  })

  it('flies the first card straight to its slot, skipping the corner', () => {
    // Its slot comes up before the docking is over: from 560 to 1060.
    expect(steps(810)[0]).toEqual({
      place: 'flying',
      from: 'hero',
      to: 'slot',
      progress: 0.5,
    })
    expect(steps(1060)[0]).toEqual({ place: 'slot' })
  })

  it('keeps a later card in the corner until its slot comes up', () => {
    expect(steps(1000)[1]).toEqual({ place: 'deck' })
    expect(steps(1140)[1]).toEqual({ place: 'deck' })
  })

  it('raises a waiting card as its slot scrolls up, then lands it', () => {
    expect(steps(1300)[1]).toEqual({
      place: 'flying',
      from: 'deck',
      to: 'slot',
      progress: 0.5,
    })
    expect(steps(1460)[1]).toEqual({ place: 'slot' })
  })

  it('never starts a flight above the top of the page', () => {
    expect(
      getDeckSteps({
        scrollTop: 0,
        viewportHeight: 800,
        stackTop: 100,
        slotTops: [900],
      }),
    ).toEqual([{ place: 'hero' }])
  })
})

describe('mixPose', () => {
  const from = { x: 0, y: 100, width: 300, rotate: -8 }
  const to = { x: 200, y: 500, width: 100, rotate: 0 }

  it('starts and ends exactly on the two poses', () => {
    expect(mixPose(from, to, 0)).toEqual(from)
    expect(mixPose(from, to, 1)).toEqual(to)
  })

  it('eases in and out between them', () => {
    expect(mixPose(from, to, 0.5)).toEqual({
      x: 100,
      y: 300,
      width: 200,
      rotate: -4,
    })
    // A quarter of the scroll is less than a quarter of the way.
    expect(mixPose(from, to, 0.25).x).toBeCloseTo(31.25)
  })
})
