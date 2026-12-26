// Swipe back (left to right) closes the window on top. Two ways in: a finger drag anywhere on the window, and the phone's
// own back swipe from the screen edge (or Android's back button), which would otherwise leave the game.
import { useEffect, useRef, type RefObject } from 'react'

/** Is this movement a swipe back? Undecided (null) for the first few pixels; false once it is a scroll or goes the other way. */
export function isSwipeBack(dx: number, dy: number): boolean | null {
	if (Math.hypot(dx, dy) < 8) return null
	return dx > 0 && dx > 1.5 * Math.abs(dy)
}
/** When the finger lifts: far enough, or a quick flick. */
export const swipeCloses = (dx: number, ms: number, width: number) => dx > Math.min(120, width * 0.3) || (dx > 35 && dx / Math.max(1, ms) > 0.5)

/** Open windows, the top one last. */
const open: { close: () => void }[] = []
// One extra history entry while a window is (or was) open: the phone's back swipe uses it up instead of leaving the game.
const MARK = 'window'
let armed = typeof history !== 'undefined' && history.state === MARK
let swipedAt = -1e9
function arm() {
	if (armed) return
	armed = true
	history.pushState(MARK, '')
}
if (typeof window !== 'undefined')
	window.addEventListener('popstate', () => {
		if (history.state === MARK) {
			armed = true
			return
		}
		armed = false
		const top = open.at(-1)
		// (one swipe seen by both the page and the browser closes one window, not two)
		if (top && performance.now() - swipedAt > 700) {
			top.close()
			if (open.length > 1) arm()
		} else if (top) arm()
	})

/** Something under the finger that uses a sideways drag itself: a text box, a slider, a row that can still scroll back. */
function usesDrag(t: EventTarget | null, root: HTMLElement) {
	for (let el = t as HTMLElement | null; el && el !== root; el = el.parentElement) {
		if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return true
		if (el.scrollLeft > 0) return true
	}
	return false
}

export function useSwipeBack(ref: RefObject<HTMLElement | null>, on: boolean, close: () => void) {
	const cb = useRef(close)
	cb.current = close
	useEffect(() => {
		const el = ref.current
		if (!on || !el) return
		const me = { close: () => cb.current() }
		open.push(me)
		swipedAt = -1e9
		arm()
		let from: { x: number; y: number; t: number } | null = null
		let dx = 0
		let dragging = false
		const place = (x: number, ease: boolean) => {
			el.style.transition = ease ? 'transform 0.18s ease-out' : 'none'
			el.style.transform = x ? `translateX(${x}px)` : ''
		}
		const stop = () => {
			if (dragging) place(0, true)
			from = null
			dragging = false
		}
		const start = (e: TouchEvent) => {
			e.stopPropagation()
			stop()
			// two fingers, or zoomed in: that is moving the picture around
			if (e.touches.length !== 1 || (window.visualViewport?.scale ?? 1) > 1.05 || usesDrag(e.target, el)) return
			from = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now() }
			dx = 0
		}
		const move = (e: TouchEvent) => {
			e.stopPropagation()
			if (!from) return
			if (e.touches.length !== 1) return stop()
			dx = e.touches[0].clientX - from.x
			if (!dragging) {
				const back = isSwipeBack(dx, e.touches[0].clientY - from.y)
				if (back == null) return
				if (!back || !e.cancelable) {
					from = null
					return
				}
				dragging = true
			}
			e.preventDefault()
			place(Math.max(0, dx), false)
		}
		const end = (e: TouchEvent) => {
			e.stopPropagation()
			if (!from || !dragging) return stop()
			const done = swipeCloses(dx, performance.now() - from.t, window.innerWidth)
			if (!done) return stop()
			e.preventDefault() // no tap on what is underneath
			from = null
			dragging = false
			place(0, false)
			swipedAt = performance.now()
			cb.current()
		}
		el.addEventListener('touchstart', start, { passive: true })
		el.addEventListener('touchmove', move, { passive: false })
		el.addEventListener('touchend', end)
		el.addEventListener('touchcancel', stop)
		return () => {
			open.splice(open.indexOf(me), 1)
			el.style.transform = el.style.transition = ''
			el.removeEventListener('touchstart', start)
			el.removeEventListener('touchmove', move)
			el.removeEventListener('touchend', end)
			el.removeEventListener('touchcancel', stop)
		}
	}, [ref, on])
}
