import { describe, expect, it } from 'vitest'
import { getDeckPlaces, isScrollJump, type DeckPlace } from './card-deck'

// A phone 800px tall: the stack docks once it is within 96px of the top (leaves
// past 160), a card lands below 576 (leaves past 640).
const places = (scrollTop: number, previous: DeckPlace[] = []) =>
  getDeckPlaces({
    scrollTop,
    viewportHeight: 800,
    stackTop: 1000,
    slotTops: [1500, 1900],
    previous,
  })

describe('getDeckPlaces', () => {
  it('leaves the cards in the hero at the top of the page', () => {
    expect(places(0)).toEqual(['hero', 'hero'])
  })

  it('keeps the stack whole until it is about to leave the screen', () => {
    expect(places(903)).toEqual(['hero', 'hero'])
    expect(places(905)).toEqual(['deck', 'deck'])
  })

  it('lands one card at a time as its slot comes up', () => {
    expect(places(925)).toEqual(['slot', 'deck'])
    expect(places(1325)).toEqual(['slot', 'slot'])
  })

  it('does not flicker when the scroll wavers around the landing point', () => {
    expect(places(900, ['deck', 'deck'])).toEqual(['deck', 'deck'])
    expect(places(900, ['slot', 'deck'])).toEqual(['slot', 'deck'])
    expect(places(859, ['slot', 'deck'])).toEqual(['deck', 'deck'])
  })

  it('does not flicker when the scroll wavers around the docking point', () => {
    expect(places(850, ['hero', 'hero'])).toEqual(['hero', 'hero'])
    expect(places(850, ['deck', 'deck'])).toEqual(['deck', 'deck'])
    expect(places(839, ['deck', 'deck'])).toEqual(['hero', 'hero'])
  })

  it('flies straight to the slot on a screen tall enough to see both', () => {
    expect(
      getDeckPlaces({
        scrollTop: 100,
        viewportHeight: 1600,
        stackTop: 1000,
        slotTops: [1200],
        previous: [],
      }),
    ).toEqual(['slot'])
  })
})

describe('isScrollJump', () => {
  it('treats restored or anchored positions as a jump, not as scrolling', () => {
    expect(isScrollJump(0, 1100, 800)).toBe(true)
    expect(isScrollJump(1100, 0, 800)).toBe(true)
    expect(isScrollJump(1000, 1120, 800)).toBe(false)
  })
})
