'use client'

import {
  useEffect,
  useRef,
  useSyncExternalStore,
  type ComponentProps,
  type RefObject,
} from 'react'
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

// Each card has two copies whose boxes never move while the page scrolls: one
// in the page and one fixed in the corner. Moving a box counts as a layout
// shift (CLS), even when nothing seems to jump, so scrolling only changes
// transform, display and shadow.

// The copy in the page starts at the document's top left, at slot size.
function placeInPage(card: HTMLElement, slot: HTMLElement) {
  Object.assign(card.style, {
    position: 'absolute',
    left: '0px',
    top: '0px',
    width: `${slot.offsetWidth}px`,
    height: `${slot.offsetHeight}px`,
    borderRadius: '16px',
  })
}

// The copy in the corner is complete here; later it is only shown or hidden.
function placeInCorner(card: HTMLElement, index: number, slot: HTMLElement) {
  const fan = DOCKED[index]
  Object.assign(card.style, {
    display: 'block',
    position: 'fixed',
    left: `${24 + fan.x}px`,
    bottom: `calc(${16 - fan.y}px + env(safe-area-inset-bottom))`,
    width: `${slot.offsetWidth * DOCKED_SCALE}px`,
    height: `${slot.offsetHeight * DOCKED_SCALE}px`,
    borderRadius: '7px',
    boxShadow: SHADOW.deck,
    transform: `rotate(${fan.rotate}deg)`,
  })
}

// Draws the copy in the page at a pose given in screen coordinates. It then
// moves with the scroll on its own until the next draw.
function setPose(card: HTMLElement, pose: Pose, slot: HTMLElement) {
  const { offsetWidth: width, offsetHeight: height } = slot
  card.style.transform = `translate(${pose.x + window.scrollX - width / 2}px, ${pose.y + window.scrollY - height / 2}px) rotate(${pose.rotate}deg) scale(${pose.width / width})`
}

/**
 * Moves the cards between the hero stack, a small docked stack and the grid.
 * A card's position comes from the scroll position alone, so it moves with the
 * finger, stops with it, and retraces its path on the way back.
 */
function useCardDeck(
  pageRefs: RefObject<(HTMLDivElement | null)[]>,
  cornerRefs: RefObject<(HTMLDivElement | null)[]>,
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
        const card = pageRefs.current[index]
        const docked = cornerRefs.current[index]
        if (!card || !docked) return

        // The real hero card shows until its copy takes off.
        heroes[index].style.visibility = step.place === 'hero' ? '' : 'hidden'
        docked.style.display = step.place === 'deck' ? 'block' : 'none'
        card.style.display =
          step.place === 'flying' || step.place === 'slot' ? 'block' : 'none'

        if (step.place === 'flying') {
          const pose = mixPose(
            poseAt(step.from, index),
            poseAt(step.to, index),
            step.progress,
          )
          card.style.boxShadow = SHADOW.flying
          setPose(card, pose, slots[index])
        } else if (step.place === 'slot' && places[index] !== 'slot') {
          card.style.boxShadow = SHADOW.slot
          setPose(card, slotPose(slots[index]), slots[index])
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
        const copies = pageRefs.current[index] && cornerRefs.current[index]
        if (!hero || !slot || !copies) return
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
      // The screen or the layout changed: place the copies again and redraw all.
      corner = slots.map((slot, index) => {
        placeInPage(pageRefs.current[index]!, slot)
        const docked = cornerRefs.current[index]!
        placeInCorner(docked, index, slot)
        return readPose(docked)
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
  }, [pageRefs, cornerRefs, heroRefs, count])
}

function CardCopy({
  thumbnail,
  zIndex,
  ...props
}: ComponentProps<'div'> & { thumbnail: string | null; zIndex: number }) {
  return (
    <div
      {...props}
      style={{ zIndex }}
      className="pointer-events-none hidden overflow-hidden border border-zinc-200/60 bg-white will-change-transform dark:border-zinc-800/60 dark:bg-zinc-950"
    >
      {thumbnail && (
        <Image
          src={thumbnail}
          alt=""
          fill
          loading="eager"
          // Same as the grid thumbnail, so all copies use one downloaded file.
          sizes="(max-width: 768px) 100vw, 50vw"
          className="object-cover"
        />
      )}
    </div>
  )
}

export function MobileCardDeck({
  projects,
  heroRefs,
}: {
  projects: Project[]
  heroRefs: RefObject<(HTMLElement | null)[]>
}) {
  const pageRefs = useRef<(HTMLDivElement | null)[]>([])
  const cornerRefs = useRef<(HTMLDivElement | null)[]>([])
  useCardDeck(pageRefs, cornerRefs, heroRefs, projects.length)

  return createPortal(
    // Clips flying cards sideways, so they never widen the page.
    <div
      aria-hidden
      className="absolute top-0 left-0 h-0 w-full overflow-x-clip"
    >
      {projects.map((project, index) => (
        <CardCopy
          key={project.id}
          ref={(element) => {
            pageRefs.current[index] = element
          }}
          data-deck-card={index}
          thumbnail={project.thumbnail_url}
          zIndex={40 - index}
        />
      ))}
      {projects.map((project, index) => (
        <CardCopy
          key={`corner-${project.id}`}
          ref={(element) => {
            cornerRefs.current[index] = element
          }}
          data-deck-corner={index}
          thumbnail={project.thumbnail_url}
          zIndex={40 - index}
        />
      ))}
    </div>,
    document.body,
  )
}
