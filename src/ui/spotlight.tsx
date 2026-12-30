// A guided walkthrough on any screen: dims everything except one thing (a CSS selector), puts a
// gold ring around it and an explanation card beside it (never on top of it), and scrolls it into view.
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MinButton, Pill, useMinimize } from './popup'
import { safeArea, safeBox } from './safe'

export interface SpotStep {
	title: string
	body: string
	/** What to do, in a few words (shown when the step waits for the player). */
	todo?: string
	/** Selector of what to point at (null: nothing, card in the middle). */
	target: string | null
	/** Show a Next button. */
	next?: boolean
	/** On top of an open window: small, without buttons, and at the bottom if it points at nothing. */
	over?: boolean
}

/** Between the target and its ring. */
const pad = 6

export function Spotlight({ step, index, total, label, skip = 'Stop the guide', ends, onNext, onBack, onSkip }: { step: SpotStep; index: number; total: number; label: string; /** The button that leaves it. */ skip?: string; /** On the last step: what to do next, best first, in place of Next and the skip button. */ ends?: { label: string; run: () => void }[]; onNext: () => void; onBack?: () => void; onSkip: () => void }) {
	const [min, setMin] = useMinimize(`${label}${index}`)
	const [rect, setRect] = useState<DOMRect | null>(null)
	const card = useRef<HTMLDivElement>(null)
	const [cardH, setCardH] = useState(160)
	// bring the target into view
	useEffect(() => {
		const t = window.setTimeout(() => {
			const el = step.target ? document.querySelector<HTMLElement>(step.target) : null
			if (!el) return
			const r = el.getBoundingClientRect()
			// a phone on its side, on a page: no room for the card above or below the middle, so the target goes to the top (its sides may do as well)
			const box = safeBox()
			const need = (card.current?.offsetHeight ?? 0) + 14
			const aside = r.left < box.left || r.right > box.right ? (box.right - box.left - r.width) / 2 : Math.max(r.left - box.left, box.right - r.right)
			const beside = aside > (card.current?.offsetWidth ?? 0) + 14
			const room = (r.top >= box.top && r.bottom + need <= box.bottom) || (r.bottom <= box.bottom && r.top - need >= box.top)
			if (el.closest('.screen') && !beside && !room && (box.bottom - box.top - r.height) / 2 < need) {
				el.style.scrollMarginTop = `${box.top + pad}px`
				el.scrollIntoView({ block: 'start', inline: 'center', behavior: 'smooth' })
				return
			}
			const hb = document.querySelector('.handbar')?.getBoundingClientRect().top ?? window.innerHeight
			if (r.top < 50 + safeArea().top || r.bottom > hb - 8 || r.left < 0 || r.right > window.innerWidth) el.scrollIntoView({ block: el.closest('.tray') ? 'nearest' : 'center', inline: 'center', behavior: 'smooth' })
		}, 120)
		return () => window.clearTimeout(t)
	}, [index, step.target])
	// follow the target on screen
	useEffect(() => {
		let raf = 0
		const tick = () => {
			// around everything it matches (inside something minimized: nothing to point at)
			const on = (step.target ? [...document.querySelectorAll(step.target)] : []).map((el) => el.getBoundingClientRect()).filter((b) => b.width > 0)
			const x = Math.min(...on.map((b) => b.left))
			const y = Math.min(...on.map((b) => b.top))
			const r = on.length ? new DOMRect(x, y, Math.max(...on.map((b) => b.right)) - x, Math.max(...on.map((b) => b.bottom)) - y) : null
			setRect((old) => (r && old && Math.abs(old.left - r.left) < 1 && Math.abs(old.top - r.top) < 1 && Math.abs(old.width - r.width) < 1 && Math.abs(old.height - r.height) < 1 ? old : r))
			if (card.current) setCardH(card.current.offsetHeight)
			raf = requestAnimationFrame(tick)
		}
		tick()
		return () => cancelAnimationFrame(raf)
	}, [step.target])
	if (min) return <Pill label={`${label}: ${step.title}`} onClick={() => setMin(false)} />
	const vh = window.innerHeight
	const box = safeBox()
	let style: React.CSSProperties = { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
	if (step.over && !rect) style = {} // (.lesson-card.over in styles.css)
	else if (rect) {
		// below, above, left or right of the target: the first place where the card fits
		const w = Math.min(380, box.right - box.left)
		const h = cardH
		const cx = Math.min(Math.max(box.left, rect.left + rect.width / 2 - w / 2), box.right - w)
		const cy = Math.min(Math.max(box.top, rect.top + rect.height / 2 - h / 2), box.bottom - h)
		const spots = [
			{ left: cx, top: rect.bottom + 14 },
			{ left: cx, top: rect.top - 14 - h },
			{ left: rect.left - 14 - w, top: cy },
			{ left: rect.right + 14, top: cy },
		]
		const fits = (p: { left: number; top: number }) => p.left >= box.left && p.top >= box.top && p.left + w <= box.right && p.top + h <= box.bottom
		const best = spots.find(fits) ?? { left: cx, top: rect.top + rect.height / 2 < vh / 2 ? box.bottom - h : box.top }
		style = { left: best.left, top: best.top, width: w }
	}
	// on the page itself, so minimized pop-ups (the dock is there too) wait under the card, never on its buttons
	return createPortal(
		<>
			{rect ? <div className={`lesson-spot ${step.over ? 'over' : ''}`} style={{ left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} /> : step.over ? null : <div className="lesson-dim" />}
			<div className={`lesson-card ${step.over ? 'over' : ''} ${step.over && !rect ? 'low' : ''}`} ref={card} style={style}>
				{!step.over && <MinButton onClick={() => setMin(true)} />}
				<small>
					{label} · {index + 1} / {total}
				</small>
				<h3>{step.title}</h3>
				<p>{step.body}</p>
				{step.todo && !step.next && <p className="lesson-todo">👉 {step.todo}</p>}
				{!step.over && <div className="btns">
					{onBack && step.next && <button onClick={onBack}>Back</button>}
					{ends?.map((e, k) => (
						<button key={e.label} className={k ? '' : 'primary'} onClick={e.run}>
							{e.label}
						</button>
					))}
					{step.next && !ends && (
						<button className="primary" onClick={onNext}>
							{index + 1 < total ? 'Next' : 'Got it'}
						</button>
					)}
					{!ends && (
						<button className="ghost" onClick={onSkip}>
							{skip}
						</button>
					)}
				</div>}
			</div>
		</>,
		document.body,
	)
}
