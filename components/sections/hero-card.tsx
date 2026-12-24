'use client'

import { useEffect } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { motion, useTransform, type MotionValue } from 'framer-motion'
import { type Project } from '@/lib/supabase/queries/projects'
import { getFlightFrame, type FlightGeometry } from '@/lib/utils/card-flight'

// Stack pose of each card, top card first. `fall` is how far it drops when the
// flight is off and the card is not parked.
const STACK = [
  { x: 0, y: 0, rotate: -2, zIndex: 30, fall: 320 },
  { x: 40, y: 0, rotate: 4, zIndex: 20, fall: 500 },
  { x: -60, y: 0, rotate: -6, zIndex: 10, fall: 700 },
  { x: 48, y: 16, rotate: 9, zIndex: 5, fall: 880 },
]

const fadeOut = (progress: number) =>
  Math.min(1, Math.max(0, (0.85 - progress) / 0.4))

export function HeroCard({
  project,
  index,
  geometry,
  scroll,
  heroProgress,
  cardRef,
  parked,
}: {
  project: Project
  index: number
  geometry: FlightGeometry | null
  scroll: MotionValue<number>
  heroProgress: MotionValue<number>
  cardRef: (element: HTMLDivElement | null) => void
  /** Stays put in the stack, so the phone card deck can pick it up. */
  parked: boolean
}) {
  const pose = STACK[index]
  const flight = geometry?.cards[index] ? geometry : null

  const drift = (progress: number) => (parked ? 0 : progress)
  const values = [scroll, heroProgress]
  const x = useTransform(values, ([top]: number[]) =>
    flight ? getFlightFrame(index, top, flight, pose).x : pose.x,
  )
  const y = useTransform(values, ([top, progress]: number[]) =>
    flight
      ? getFlightFrame(index, top, flight, pose).y
      : pose.y + drift(progress) * pose.fall,
  )
  const rotate = useTransform(values, ([top]: number[]) =>
    flight ? getFlightFrame(index, top, flight, pose).rotate : pose.rotate,
  )
  const scale = useTransform(values, ([top, progress]: number[]) =>
    flight
      ? getFlightFrame(index, top, flight, pose).scale
      : 1 - 0.12 * drift(progress),
  )
  const opacity = useTransform(values, ([, progress]: number[]) =>
    flight ? 1 : fadeOut(drift(progress)),
  )
  const boxShadow = useTransform(values, ([top]: number[]) => {
    const lift = flight ? getFlightFrame(index, top, flight, pose).lift : 1
    return `0 24px 80px rgba(0,0,0,${0.14 * lift})`
  })

  // While the flight is on, the grid keeps an empty slot for this card and its
  // title appears as the card lands.
  useEffect(() => {
    if (!flight) return
    const slot = document.querySelector<HTMLElement>(
      `[data-flight-slot="${index}"]`,
    )
    const caption = document.querySelector<HTMLElement>(
      `[data-flight-caption="${index}"]`,
    )
    if (!slot) return

    const paint = (top: number) => {
      if (!caption) return
      caption.style.opacity = String(
        getFlightFrame(index, top, flight, pose).caption,
      )
    }
    slot.style.visibility = 'hidden'
    paint(scroll.get())
    const unsubscribe = scroll.on('change', paint)

    return () => {
      unsubscribe()
      slot.style.visibility = ''
      if (caption) caption.style.opacity = ''
    }
  }, [flight, index, pose, scroll])

  return (
    <motion.div
      ref={cardRef}
      style={{
        x,
        y,
        rotate,
        scale,
        opacity,
        boxShadow,
        zIndex: pose.zIndex,
      }}
      className="absolute aspect-video w-[88%] overflow-hidden rounded-2xl border border-zinc-200/60 bg-white transition-colors hover:border-violet-500/40 sm:w-[80%] dark:border-zinc-800/60 dark:bg-zinc-950"
    >
      <Link
        href={`/projects/${project.slug}`}
        className="relative block h-full w-full"
      >
        {project.thumbnail_url ? (
          <Image
            src={project.thumbnail_url}
            alt={project.title}
            fill
            priority={index === 0}
            sizes="(max-width: 768px) 100vw, 40vw"
            className="object-cover transition-transform duration-500 hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center bg-zinc-50 transition-colors hover:bg-zinc-100 dark:bg-zinc-900 dark:hover:bg-zinc-800">
            <span className="text-sm font-semibold text-zinc-600 dark:text-zinc-400">
              {project.title}
            </span>
            <span className="mt-1 text-xs text-zinc-400 dark:text-zinc-600">
              Preview
            </span>
          </div>
        )}
      </Link>
    </motion.div>
  )
}
