'use client'

import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { type Project } from '@/lib/supabase/queries/projects'
import {
  getDeckPlaces,
  isScrollJump,
  type DeckPlace,
} from '@/lib/utils/card-deck'
import { layoutPosition } from './use-card-flight'

// Phones only: from 768px up the grid has two columns and the hero stays as is.
const PHONE_WITH_MOTION =
  '(max-width: 767px) and (prefers-reduced-motion: no-preference)'

// The docked stack in the bottom left corner, top card first.
const DOCKED = [
  { x: 0, y: 0, rotate: -2 },
  { x: 5, y: 0, rotate: 4 },
  { x: -6, y: 0, rotate: -6 },
  { x: 7, y: 4, rotate: 9 },
]
const DOCKED_SCALE = 0.42 // of the grid thumbnail

const FLIGHT = { duration: 600, easing: 'cubic-bezier(0.35, 0.1, 0.2, 1)' }
const STAGGER = 30

const SHADOW: Record<DeckPlace, string> = {
  hero: '0 24px 80px rgba(0,0,0,0.14)',
  deck: '0 10px 24px rgba(0,0,0,0.2)',
  slot: 'none',
}

function subscribe(notify: () => void) {
  const query = window.matchMedia(PHONE_WITH_MOTION)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

export function usePhoneDeck() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE_WITH_MOTION).matches,
    () => false,
  )
}

// How the element looks right now, a running animation included.
function readPose(element: HTMLElement) {
  const box = element.getBoundingClientRect()
  const { transform } = getComputedStyle(element)
  const matrix = new DOMMatrixReadOnly(
    transform === 'none' ? undefined : transform,
  )
  return {
    x: box.left + box.width / 2,
    y: box.top + box.height / 2,
    width: element.offsetWidth * Math.hypot(matrix.a, matrix.b),
    rotate: (Math.atan2(matrix.b, matrix.a) * 180) / Math.PI,
  }
}

// Lays a card out for a place and returns the transform it rests with there.
function settleInto(
  card: HTMLElement,
  place: DeckPlace,
  index: number,
  hero: HTMLElement,
  slot: HTMLElement,
) {
  const fan = DOCKED[index]
  if (place === 'deck') {
    Object.assign(card.style, {
      position: 'fixed',
      left: `${24 + fan.x}px`,
      top: 'auto',
      bottom: `calc(${16 - fan.y}px + env(safe-area-inset-bottom))`,
      width: `${slot.offsetWidth * DOCKED_SCALE}px`,
      height: `${slot.offsetHeight * DOCKED_SCALE}px`,
      borderRadius: '7px',
      boxShadow: SHADOW.deck,
    })
    return `rotate(${fan.rotate}deg)`
  }

  const target = place === 'slot' ? slot : hero
  const { left, top } = layoutPosition(target)
  Object.assign(card.style, {
    position: 'absolute',
    left: `${left}px`,
    top: `${top}px`,
    bottom: 'auto',
    width: `${target.offsetWidth}px`,
    height: `${target.offsetHeight}px`,
    borderRadius: '16px',
    boxShadow: SHADOW[place],
  })
  return place === 'slot' ? 'none' : getComputedStyle(hero).transform
}

/**
 * Moves the cards between the hero stack, a small docked stack and the grid.
 * Each change of place is one transform animation, so nothing is computed per
 * frame while the page scrolls.
 */
function useCardDeck(
  cardRefs: RefObject<(HTMLDivElement | null)[]>,
  heroRefs: RefObject<(HTMLElement | null)[]>,
  count: number,
) {
  useEffect(() => {
    const flights: (Animation | undefined)[] = []
    let heroes: HTMLElement[] = []
    let slots: HTMLElement[] = []
    let places: DeckPlace[] = []
    let stackTop = 0
    let slotTops: number[] = []
    let frame = 0
    let lastScroll: number | undefined

    const move = (index: number, place: DeckPlace, animate: boolean) => {
      const card = cardRefs.current[index]
      const hero = heroes[index]
      const slot = slots[index]
      if (!card) return

      const from = readPose((places[index] ?? 'hero') === 'hero' ? hero : card)
      flights[index]?.cancel()
      card.style.display = 'block'
      hero.style.visibility = 'hidden'

      const resting = settleInto(card, place, index, hero, slot)
      // Back in the hero, the real hero card takes over again.
      const handOver = () => {
        if (place !== 'hero') return
        card.style.display = 'none'
        hero.style.visibility = ''
      }

      if (!animate) {
        card.style.transform = resting
        handOver()
        return
      }

      card.style.transform = 'none'
      const layout = readPose(card)
      card.style.transform = resting

      const flight = card.animate(
        [
          {
            transform: `translate(${from.x - layout.x}px, ${from.y - layout.y}px) rotate(${from.rotate}deg) scale(${from.width / layout.width})`,
          },
          { transform: resting },
        ],
        { ...FLIGHT, delay: index * STAGGER, fill: 'backwards' },
      )
      flight.onfinish = handOver
      flights[index] = flight
    }

    const sync = () => {
      if (slots.length === 0) return
      const { scrollY, innerHeight } = window
      // Nothing to replay on the first look, or when the position was restored
      // (back navigation, reload) or jumped to an anchor.
      const animate =
        lastScroll !== undefined &&
        !isScrollJump(lastScroll, scrollY, innerHeight)
      lastScroll = scrollY

      const next = getDeckPlaces({
        scrollTop: scrollY,
        viewportHeight: innerHeight,
        stackTop,
        slotTops,
        previous: places,
      })
      next.forEach((place, index) => {
        if (place !== (places[index] ?? 'hero')) move(index, place, animate)
      })
      places = next
    }

    const measure = () => {
      const foundHeroes: HTMLElement[] = []
      const foundSlots: HTMLElement[] = []
      for (let index = 0; index < count; index++) {
        const hero = heroRefs.current[index]
        const slot = document.querySelector<HTMLElement>(
          `[data-flight-slot="${index}"]`,
        )
        if (!hero || !slot) return
        foundHeroes.push(hero)
        foundSlots.push(slot)
      }

      heroes = foundHeroes
      slots = foundSlots
      stackTop = layoutPosition(heroes[0]).top
      slotTops = slots.map((slot) => layoutPosition(slot).top)
      // Invisible but still there, so a tap on a landed card opens the project.
      slots.forEach((slot) => {
        slot.style.opacity = '0'
      })
      // Cards at rest follow the layout when images or fonts shift it.
      places.forEach((place, index) => {
        const card = cardRefs.current[index]
        if (!card || place === 'hero') return
        card.style.transform = settleInto(
          card,
          place,
          index,
          heroes[index],
          slots[index],
        )
      })
      sync()
    }

    const remeasure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    const observer = new ResizeObserver(remeasure)
    observer.observe(document.body)
    window.addEventListener('resize', remeasure)
    window.addEventListener('scroll', sync, { passive: true })

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', remeasure)
      window.removeEventListener('scroll', sync)
      flights.forEach((flight) => flight?.cancel())
      heroes.forEach((hero) => {
        hero.style.visibility = ''
      })
      slots.forEach((slot) => {
        slot.style.opacity = ''
      })
    }
  }, [cardRefs, heroRefs, count])
}

export function MobileCardDeck({
  projects,
  heroRefs,
}: {
  projects: Project[]
  heroRefs: RefObject<(HTMLElement | null)[]>
}) {
  const cardRefs = useRef<(HTMLDivElement | null)[]>([])
  useCardDeck(cardRefs, heroRefs, projects.length)

  return createPortal(
    // Clips flying cards sideways, so they never widen the page.
    <div
      aria-hidden
      className="absolute top-0 left-0 h-0 w-full overflow-x-clip"
    >
      {projects.map((project, index) => (
        <div
          key={project.id}
          ref={(element) => {
            cardRefs.current[index] = element
          }}
          data-deck-card={index}
          style={{ zIndex: 40 - index }}
          className="pointer-events-none hidden overflow-hidden border border-zinc-200/60 bg-white transition-shadow duration-300 dark:border-zinc-800/60 dark:bg-zinc-950"
        >
          {project.thumbnail_url && (
            <Image
              src={project.thumbnail_url}
              alt=""
              fill
              loading="eager"
              // Same as the grid thumbnail, so both use one downloaded file.
              sizes="(max-width: 768px) 100vw, 50vw"
              className="object-cover"
            />
          )}
        </div>
      ))}
    </div>,
    document.body,
  )
}
