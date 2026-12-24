'use client'

import { useEffect, useRef, useSyncExternalStore, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import { type Project } from '@/lib/supabase/queries/projects'
import {
  getDeckSteps,
  mixPose,
  type DeckStep,
  type Pose,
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

const SHADOW = {
  deck: '0 10px 24px rgba(0,0,0,0.2)',
  slot: 'none',
  flying: '0 24px 80px rgba(0,0,0,0.14)',
}

type Flight = Extract<DeckStep, { place: 'flying' }>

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

// How an element looks on screen, its CSS transform included.
function readPose(element: HTMLElement): Pose {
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

// Where a slot is on screen. Read from the layout, so the grid's reveal
// animation does not move the number.
function slotPose(slot: HTMLElement): Pose {
  const { left, top } = layoutPosition(slot)
  return {
    x: left + slot.offsetWidth / 2 - window.scrollX,
    y: top + slot.offsetHeight / 2 - window.scrollY,
    width: slot.offsetWidth,
    rotate: 0,
  }
}

// Lays a card out where it waits: in the corner of the screen, or on its slot.
// Both stay put without any script while the page scrolls.
function rest(
  card: HTMLElement,
  place: 'deck' | 'slot',
  index: number,
  slot: HTMLElement,
) {
  const fan = DOCKED[index]
  const { left, top } = layoutPosition(slot)
  Object.assign(
    card.style,
    { display: 'block', boxShadow: SHADOW[place] },
    place === 'deck'
      ? {
          position: 'fixed',
          left: `${24 + fan.x}px`,
          top: 'auto',
          bottom: `calc(${16 - fan.y}px + env(safe-area-inset-bottom))`,
          width: `${slot.offsetWidth * DOCKED_SCALE}px`,
          height: `${slot.offsetHeight * DOCKED_SCALE}px`,
          borderRadius: '7px',
          transform: `rotate(${fan.rotate}deg)`,
        }
      : {
          position: 'absolute',
          left: `${left}px`,
          top: `${top}px`,
          bottom: 'auto',
          width: `${slot.offsetWidth}px`,
          height: `${slot.offsetHeight}px`,
          borderRadius: '16px',
          transform: 'none',
        },
  )
}

// Draws a card part-way, at slot size and scaled down to the size it has there.
// It sits in the page, so it also moves with the scroll between two draws.
function fly(card: HTMLElement, pose: Pose, slot: HTMLElement) {
  const { offsetWidth: width, offsetHeight: height } = slot
  Object.assign(card.style, {
    display: 'block',
    position: 'absolute',
    left: '0px',
    top: '0px',
    bottom: 'auto',
    width: `${width}px`,
    height: `${height}px`,
    borderRadius: '16px',
    boxShadow: SHADOW.flying,
    transform: `translate(${pose.x + window.scrollX - width / 2}px, ${pose.y + window.scrollY - height / 2}px) rotate(${pose.rotate}deg) scale(${pose.width / width})`,
  })
}

/**
 * Moves the cards between the hero stack, a small docked stack and the grid.
 * A card's position comes from the scroll position alone, so it moves with the
 * finger, stops with it, and retraces its path on the way back.
 */
function useCardDeck(
  cardRefs: RefObject<(HTMLDivElement | null)[]>,
  heroRefs: RefObject<(HTMLElement | null)[]>,
  count: number,
) {
  useEffect(() => {
    let heroes: HTMLElement[] = []
    let slots: HTMLElement[] = []
    let corner: Pose[] = []
    let places: DeckStep['place'][] = []
    let stackTop = 0
    let slotTops: number[] = []
    let frame = 0

    const poseAt = (
      place: Flight['from'] | Flight['to'],
      index: number,
    ): Pose => {
      if (place === 'deck') return corner[index]
      return place === 'hero' ? readPose(heroes[index]) : slotPose(slots[index])
    }

    const draw = () => {
      if (slots.length === 0) return
      const steps = getDeckSteps({
        scrollTop: window.scrollY,
        viewportHeight: window.innerHeight,
        stackTop,
        slotTops,
      })
      steps.forEach((step, index) => {
        const card = cardRefs.current[index]
        if (!card) return
        const hero = heroes[index]
        // The real hero card shows until its copy takes off.
        hero.style.visibility = step.place === 'hero' ? '' : 'hidden'

        if (step.place === 'flying') {
          const pose = mixPose(
            poseAt(step.from, index),
            poseAt(step.to, index),
            step.progress,
          )
          fly(card, pose, slots[index])
        } else if (step.place !== places[index]) {
          if (step.place === 'hero') card.style.display = 'none'
          else rest(card, step.place, index, slots[index])
        }
        places[index] = step.place
      })
    }

    const measure = () => {
      const foundHeroes: HTMLElement[] = []
      const foundSlots: HTMLElement[] = []
      for (let index = 0; index < count; index++) {
        const hero = heroRefs.current[index]
        const slot = document.querySelector<HTMLElement>(
          `[data-flight-slot="${index}"]`,
        )
        if (!hero || !slot || !cardRefs.current[index]) return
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
      // The screen or the layout changed: note the corner again and redraw all.
      corner = slots.map((slot, index) => {
        const card = cardRefs.current[index]!
        rest(card, 'deck', index, slot)
        return readPose(card)
      })
      places = []
      draw()
    }

    const remeasure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    }
    const observer = new ResizeObserver(remeasure)
    observer.observe(document.body)
    window.addEventListener('resize', remeasure)
    window.addEventListener('scroll', draw, { passive: true })

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', remeasure)
      window.removeEventListener('scroll', draw)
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
          className="pointer-events-none hidden overflow-hidden border border-zinc-200/60 bg-white will-change-transform dark:border-zinc-800/60 dark:bg-zinc-950"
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
