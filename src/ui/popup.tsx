// Every pop-up goes through here, so every pop-up can be minimized: it hides (it stays mounted, so nothing typed or
// chosen is lost and nothing is answered) and leaves a pill in the dock that brings it back.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSwipeBack } from './swipe'

let dockEl: HTMLElement | null = null
/** The row of minimized pop-ups: above the hand on the table, at the bottom elsewhere, always clear of the safe areas. */
function dock() {
	if (!dockEl) {
		dockEl = document.createElement('div')
		dockEl.className = 'pop-dock'
		document.body.append(dockEl)
	}
	return dockEl
}

/** A minimized pop-up: tap it to get the pop-up back. */
export function Pill({ label, onClick }: { label: string; onClick: () => void }) {
	return createPortal(
		<button
			className="pop-pill"
			title={`Back to: ${label}`}
			onClick={(e) => {
				e.stopPropagation()
				onClick()
			}}
		>
			▴ {label}
		</button>,
		dock(),
	)
}

/** Minimized or not. It opens again when `on` changes (another prompt, or the same thing opened again). */
export function useMinimize(on: unknown) {
	const [min, setMin] = useState(false)
	useEffect(() => setMin(false), [on])
	return [min, setMin] as const
}

export interface Windows {
	/** Open, the top one last. */
	windows: string[]
	minimized: string[]
}
/** The windows there are, for the tutorial. */
let shown: { name: string; min: boolean }[] = []
let now: Windows = { windows: [], minimized: [] }
const watchers = new Set<() => void>()
function setShown(x: typeof shown) {
	shown = x
	now = { windows: x.filter((w) => !w.min).map((w) => w.name), minimized: x.filter((w) => w.min).map((w) => w.name) }
	for (const f of watchers) f()
}
const watch = (f: () => void) => (watchers.add(f), () => void watchers.delete(f))
export const useWindows = () => useSyncExternalStore(watch, () => now)

const Minimize = createContext<() => void>(() => {})

export function MinButton({ onClick }: { onClick?: () => void }) {
	const inDrawer = useContext(Minimize)
	return (
		<button
			className="min-btn"
			title="Minimize"
			onClick={(e) => {
				e.stopPropagation()
				;(onClick ?? inDrawer)()
			}}
		>
			<b>–</b> Minimize
		</button>
	)
}

/**
 * A pop-up over the whole screen; tapping beside it or swiping back closes it
 * (without `close`, the swipe minimizes it). `body` is the class of the side sheet.
 * Without `body` the children are the window: `corner` puts the minimize button in the corner, else they hold a MinButton.
 */
export function Drawer({ title, name = title, close, show, body, corner, className = '', children }: { title: string; /** What the tutorial knows it by, if the title varies. */ name?: string; close?: () => void; /** Changes when it's opened again. */ show?: unknown; body?: string; corner?: boolean; className?: string; children: ReactNode }) {
	const [min, setMin] = useMinimize(show)
	const root = useRef<HTMLDivElement>(null)
	useLayoutEffect(() => {
		const me = { name, min }
		setShown([...shown, me])
		return () => setShown(shown.filter((w) => w !== me))
	}, [name, min])
	useSwipeBack(root, !min, close ?? (() => setMin(true)))
	return (
		<Minimize.Provider value={() => setMin(true)}>
			<div ref={root} className={`drawer ${className} ${min ? 'mini' : ''}`} onClick={close}>
				{corner && <MinButton />}
				{body == null ? (
					children
				) : (
					<div className={`drawer-body ${body}`} onClick={(e) => e.stopPropagation()}>
						<MinButton />
						{children}
					</div>
				)}
			</div>
			{min && <Pill label={title} onClick={() => setMin(false)} />}
		</Minimize.Provider>
	)
}

interface Question {
	title: string
	text: string
	answers: { label: string; run: () => void }[]
}
/** Our own question window, in place of the browser's confirm() and prompt(), which can't be minimized. Render `node`. */
export function useQuestion() {
	const [q, ask] = useState<Question | null>(null)
	const node = q && (
		<Drawer title={q.title} show={q} close={() => ask(null)} className="question">
			<div className="intro-card" onClick={(e) => e.stopPropagation()}>
				<MinButton />
				<h2>{q.title}</h2>
				<p>{q.text}</p>
				<div className="btns">
					{q.answers.map((a) => (
						<button
							key={a.label}
							className="primary"
							onClick={() => {
								ask(null)
								a.run()
							}}
						>
							{a.label}
						</button>
					))}
					<button onClick={() => ask(null)}>Cancel</button>
				</div>
			</div>
		</Drawer>
	)
	return { ask, node }
}
