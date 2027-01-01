import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useMotion } from './motion'
import { coachFor, eventNote, INTRO, type CoachStep } from './coach'
import { GuideWindow, guidePack } from './guide'
import { chapterNo, lessonAt, loadPlace, markDone, savePlace, stepCount, type Chapter } from './chapters'
import { Spotlight } from './spotlight'
import { useLongPress } from './look'
import { Drawer, MinButton, Pill, useMinimize, useQuestion, useWindows } from './popup'
import { isSideways, safeBox } from './safe'
import { ASPECTS, card, CARDS, CHALLENGE, SETS, stratumOf, TERRAINS, type Aspect } from '../data/data'
import {
	SYM_LABEL,
	baseTests,
	timingOf,
	attachments,
	availableTests,
	barred,
	between,
	canTakeTurn,
	commonTargetOk,
	freeTest,
	guideTest,
	costOf,
	equipLimit,
	equipUsed,
	isResponse,
	has,
	iconsFor,
	nameOf,
	P,
	presence,
	testOptions,
	tokenEffort,
	typeOf,
	othersCard,
	veiled,
	zoneCards,
} from '../engine/engine'

import { entryDoes, guideSays } from '../engine/guide'
import { missionChoices, missionPick, type MissionPick } from '../engine/missions'
import { answers } from '../net/online'
import type { Game, Intent, ManualOp, Prompt } from '../engine/types'
import { AskGemini } from './AskGemini'
import { Ask, Choice, PickHand, Travel } from './Choices'
import { CardTile, cardImg, HandCard, Icon, IconText, imgUrl, known, RulesText, shownName } from './Card'

type Dispatch = (it: Intent) => string | null
type Sel = { kind: 'inst'; uid: number } | { kind: 'hand'; ranger: number; index: number } | { kind: 'card'; id: string } | null
type Pick = { why: string; /** The common test being aimed. */ test?: string; ok: (uid: number) => boolean; done: (uid: number) => void } | null

export interface CampaignHooks {
	addEvent: (text: string) => void
	unlockReward: (id: string) => void
	addMission: (pick: MissionPick) => void
	rewards: string[]
}

const ASPECT_NAME: Record<Aspect, string> = { AWA: 'Awareness', FIT: 'Fitness', FOC: 'Focus', SPI: 'Spirit' }
const APPROACH_ICON: Record<string, React.ReactNode> = {
	conflict: <><Icon k="conflict" /> conflict</>,
	reason: <><Icon k="reason" /> reason</>,
	exploration: <><Icon k="exploration" /> exploration</>,
	connection: <><Icon k="connection" /> connection</>,
}

/** Playing with a friend. */
export interface Net {
	/** The Rangers played on this device; null = all of them (nobody else is here). */
	seat: number[] | null
	/** You pressed Done reading and the others haven't. */
	read: boolean
	/** You joined someone else's campaign. */
	guest?: boolean
	/** Shown on the top bar while a table is open. */
	label?: string
	/** The invite window, or leaving (a guest). */
	open: () => void
}

export function Board({
	net,
	g,
	dispatch,
	undo,
	canUndo,
	onExit,
	onDayOver,
	hooks,
	coach = false,
	chapter,
	nextChapter,
}: {
	net?: Net
	g: Game
	dispatch: Dispatch
	undo: () => void
	canUndo: boolean
	onExit: () => void
	onDayOver: () => void
	hooks: CampaignHooks
	coach?: boolean
	/** The tutorial chapter being played (tutorial only). */
	chapter?: Chapter
	/** The chapter after it, if there is one. */
	nextChapter?: { title: string; start: () => void }
}) {
	const [sel, setSel] = useState<Sel>(null)
	const steps = chapter?.steps ?? []
	// the guided lesson (tutorial): step index, kept across reloads
	const [lk, setLkRaw] = useState(() => {
		return chapter ? loadPlace(steps) : 0
	})
	const setLk = (n: number) => {
		setLkRaw(n)
		savePlace(steps, n)
	}
	const [tutOff, setTutOff] = useState(false)
	const lessonOn = !!chapter && !tutOff && lk < steps.length
	const [intro, setIntro] = useState(-1)
	const [coachOn, setCoachOn] = useState(coach)
	const [coachMin, setCoachMin] = useState(isSideways)
	const [seen, setSeen] = useState<Set<string>>(() => new Set())
	const [note, setNote] = useState<CoachStep | null>(null)
	const prevG = useRef(g)
	const [pick, setPick] = useState<Pick>(null)
	const [bubble, setBubble] = useState<{ uid: number; x: number; y: number; below: number } | null>(null)
	const seat = net?.seat ?? null
	const [me, setMe] = useState(seat?.[0] ?? 0)
	// a Ranger someone else plays: you can look, not act
	const mine = !seat || seat.includes(me)
	const [manual, setManual] = useState(() => localStorage.getItem('earthborne.manual') === '1')
	const [panel, setPanelOnly] = useState<'none' | 'log' | 'menu' | 'search' | 'map'>('none')
	// each time a panel is opened, so opening one that is minimized brings it back
	const [panelAt, setPanelAt] = useState(0)
	const setPanel = (p: typeof panel) => {
		setPanelOnly(p)
		setPanelAt((n) => n + 1)
	}
	// the Ask window (questions to Gemini): goes up each time it's opened, 0 = closed
	const [asking, setAsking] = useState(0)
	const askCount = useRef(0)
	const openAsk = () => setAsking(++askCount.current)
	const [drag, setDrag] = useState<{ index: number; x: number; y: number } | null>(null)
	const [refZoom, setRefZoom] = useState<{ img: string } | null>(null)
	// a held card, shown big on top of the table (tap to put it back)
	const [peek, setPeekAt] = useState<{ url: string } | null>(null)
	const setPeek = (url: string | null) => setPeekAt(url ? { url } : null)
	const [pileView, setPileView] = useState<{ title: string; ids: string[] } | null>(null)
	const [lifted, setLifted] = useState<{ index: number; x: number; y: number } | null>(null)
	const boardRef = useRef<HTMLDivElement>(null)
	const { ask, node: question } = useQuestion()
	const gRef = useRef(g)
	gRef.current = g
	useMotion(boardRef, g, me, !!drag)
	// hold any card (in play, attached, on a pile, in a prompt, a reference card) to read it
	useLongPress(boardRef, (el) => {
		const img = el.dataset.lookImg
		const uid = el.dataset.uid != null ? Number(el.dataset.uid) : NaN
		const inst = Number.isNaN(uid) ? null : gRef.current.inst[uid]
		const url = img ? imgUrl(img) : inst ? (inst.faceDown ? imgUrl(card(inst.id).back === 'path' ? 'back-path.jpg' : 'back-player.jpg') : cardImg(inst.id, inst.side)) : el.dataset.look ? cardImg(el.dataset.look) : null
		if (!url) return false
		setBubble(null)
		setLifted(null)
		setPeek(url)
		return true
	})
	// keyboard: Enter = the highlighted button of the open prompt, Esc = close, Ctrl/⌘+Z or U = undo, L = log, 1–4 = Ranger
	const keys = useRef({ undo, canUndo })
	keys.current = { undo, canUndo }
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			const t = e.target as HTMLElement | null
			if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
			const k = e.key
			if ((k === 'z' && (e.ctrlKey || e.metaKey)) || (k === 'u' && !e.ctrlKey && !e.metaKey)) {
				if (keys.current.canUndo) keys.current.undo()
				e.preventDefault()
			} else if (k === 'Escape') {
				setSel(null)
				setBubble(null)
				setPick(null)
				setRefZoom(null)
				setPeek(null)
				setLifted(null)
				setPanel('none')
			} else if (k === 'Enter' && !e.repeat) {
				const b = boardRef.current?.querySelector<HTMLButtonElement>('.tray:not(.tucked) .prompt button.primary:not(:disabled), .lesson-card button.primary:not(:disabled)')
				if (b) {
					b.click()
					e.preventDefault()
				}
			} else if (k === 'l' && !e.ctrlKey && !e.metaKey) setPanelOnly((p) => (p === 'log' ? 'none' : 'log'))
			else if (/^[1-4]$/.test(k) && Number(k) <= g.rangers.length) setMe(Number(k) - 1)
		}
		window.addEventListener('keydown', onKey)
		return () => window.removeEventListener('keydown', onKey)
	}, [g.rangers.length])
	// turning the phone fits the cards again
	const [, refit] = useState(0)
	useEffect(() => {
		const on = () => refit((n) => n + 1)
		window.addEventListener('resize', on)
		return () => window.removeEventListener('resize', on)
	}, [])
	// every card on the table fits on screen: the table's card size shrinks (or grows a little) to fit
	useLayoutEffect(() => {
		const felt = boardRef.current?.querySelector<HTMLElement>('.felt')
		if (!felt) return
		const W = window.innerWidth
		const H = window.innerHeight
		// a phone on its side: the surroundings on the left, the Ranger mats on the right (styles.css, "phone on its side")
		const side = isSideways()
		const phone = W <= 760
		const base = phone ? Math.min(84, Math.max(56, W * 0.17)) : Math.min(140, Math.max(62, Math.min(H * 0.105, W * 0.076)))
		const lo = side ? 28 : phone ? 38 : 50
		const hi = side ? 84 : Math.min(base * 1.3, felt.clientWidth / 8)
		const contentH = () => {
			let top = Infinity
			let bottom = -Infinity
			for (const c of Array.from(felt.children)) {
				const r = (c as HTMLElement).getBoundingClientRect()
				top = Math.min(top, r.top)
				bottom = Math.max(bottom, r.bottom)
			}
			const st = getComputedStyle(felt)
			return bottom - top + parseFloat(st.paddingTop) + parseFloat(st.paddingBottom) + parseFloat(st.rowGap || '0') * 0
		}
		if (side) {
			if (drag) return // nothing on the table moves while a card is held
			// a card still gliding in sticks out of its row, and nothing would seem to fit: measure when it has landed
			const gliding = felt.style.getPropertyValue('--cw') ? felt.getAnimations({ subtree: true }).filter((a) => a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime)) : []
			if (gliding.length) {
				let gone = false
				Promise.allSettled(gliding.map((a) => a.finished)).then(() => gone || refit((n) => n + 1))
				return () => {
					gone = true
				}
			}
			// the biggest size where everything fits; a row can also be too wide for its half of the table
			const fits = (n: number) => {
				felt.style.setProperty('--cw', `${n}px`)
				return contentH() <= felt.clientHeight && Array.from(felt.querySelectorAll('.sky, .along, .mat')).every((el) => el.scrollWidth <= el.clientWidth)
			}
			// cards wrap, so a middling size can fail where a bigger one fits: try them from the top
			let n = hi
			while (n > lo && !fits(n)) n = Math.max(lo, n - 2)
			felt.style.setProperty('--cw', `${n}px`)
			return
		}
		let cw = parseFloat(felt.style.getPropertyValue('--cw')) || base
		for (let k = 0; k < 8; k++) {
			felt.style.setProperty('--cw', `${cw}px`)
			const need = contentH()
			const have = felt.clientHeight
			if (need <= have && need > have * 0.94) break
			const next = Math.max(lo, Math.min(hi, cw * (have / need) ** 0.9))
			if (Math.abs(next - cw) < 0.5) break
			cw = next
		}
	})
	// how tall the hand + test buttons are, so pop-ups (tray, aim bar) sit just above them
	useLayoutEffect(() => {
		const root = boardRef.current
		const hb = root?.querySelector<HTMLElement>('.handbar')
		if (!root || !hb) return
		const set = () => document.documentElement.style.setProperty('--handbar', `${hb.offsetHeight}px`)
		set()
		const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(set) : null
		ro?.observe(hb)
		return () => {
			ro?.disconnect()
			document.documentElement.style.removeProperty('--handbar')
		}
	}, [])
	const head = g.queue[0]
	// a prompt can be minimized to see the cards under it; the next prompt opens again
	const [tucked, setTucked] = useMinimize(head)
	const [aimMin, setAimMin] = useMinimize(pick ?? head)
	// the card being looked at: if it leaves the hand or play while its window is minimized, the window goes too
	const selId = sel && (sel.kind === 'card' ? sel.id : sel.kind === 'hand' ? g.rangers[sel.ranger]?.hand[sel.index] : g.inst[sel.uid]?.id)
	const selWas = useRef<{ sel: Sel | null; id?: string | null }>({ sel: null })
	useLayoutEffect(() => {
		if (selWas.current.sel !== sel) selWas.current = { sel, id: selId }
		else if (sel && selWas.current.id !== selId) setSel(null)
	}, [sel, selId])
	const selName = !sel || !selId ? 'Card' : sel.kind !== 'inst' ? card(selId).name : g.inst[sel.uid].faceDown ? shownName(g, g.inst[sel.uid]) : nameOf(g, sel.uid)
	useEffect(() => {
		// the lesson points at something on the table: fold the prompt so it isn't under it
		const sel = lessonOn ? steps[lk]?.target?.(g) : null
		const el = sel ? document.querySelector(sel) : null
		if (el) setTucked(!el.closest('.tray'))
	}, [lk, lessonOn, g])

	useEffect(() => {
		const r = head && 'ranger' in head ? head.ranger : (g.acting ?? g.bonus?.ranger)
		if (r != null && r >= 0 && r < g.rangers.length && (!seat || seat.includes(r))) setMe(r)
	}, [head, g.acting, g.bonus?.ranger, g.rangers.length, seat?.join()])
	// a Ranger just became someone else's: go to one of yours
	useEffect(() => {
		if (seat?.length && !seat.includes(me)) setMe(seat[0])
	}, [seat?.join()])
	// your friend moved while you were aiming: aim again
	useEffect(() => {
		if (seat) setPick(null)
	}, [g])
	useEffect(() => {
		try {
			localStorage.setItem('earthborne.manual', manual ? '1' : '0')
		} catch {}
	}, [manual])
	useEffect(() => {
		const k = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				setSel(null)
				setPick(null)
				setBubble(null)
				setPanel('none')
			}
		}
		window.addEventListener('keydown', k)
		return () => window.removeEventListener('keydown', k)
	}, [])

	// coach: one-off notes when something new happens, and the step for right now
	useEffect(() => {
		if (!coachOn) return
		const n = eventNote(prevG.current, g, seen)
		prevG.current = g
		if (n) {
			// (the lesson has just explained it itself)
			if (!lessonOn) setNote(n)
			setSeen((s) => new Set(s).add(n.key))
		}
	}, [g, coachOn, seen])
	const step = coachOn && !lessonOn ? coachFor(g, me, seen) : null
	const hint = step?.hint ?? {}
	const coachBtn = (k: string) => (hint.buttons?.includes(k) ? 'coach' : '')

	const R = g.rangers[me]
	// Dace, or Go Forth, Fearless Ranger: a test right away
	const again = g.bonus?.ranger === me
	const turnWhy = canTakeTurn(g, me, again)
	const myTurnOk = turnWhy == null || turnWhy === 'role'
	const useRole = turnWhy === 'role'
	// a question for a Ranger someone else plays
	const asked = answers(g, head)
	const waiting = !!seat && asked != null && !seat.includes(asked)
	const choosing = head?.kind === 'choose' && !waiting ? head : null
	// a card in play to choose: the cards light up, one tap takes a single one, several are marked and then confirmed
	const [chosen, setChosen] = useState<number[]>([])
	const [unseen, setUnseen] = useState<number[]>([])
	useEffect(() => setChosen([]), [head])
	useLayoutEffect(() => {
		// anything offered that has no place on the table is shown above the hand instead
		const l = (choosing?.options ?? []).filter((u) => !boardRef.current?.querySelector(`.felt [data-uid="${u}"]`)?.getClientRects().length)
		setUnseen((x) => (x.join() === l.join() ? x : l))
	}, [head])
	const choose = (uid: number) => {
		if (!choosing) return
		if (choosing.max === 1) dispatch({ t: 'choose', uids: [uid] })
		else setChosen((x) => (x.includes(uid) ? x.filter((y) => y !== uid) : x.length < choosing.max ? [...x, uid] : x))
	}
	const idle = !head && g.phase === 'turns'

	// What a tap on a card in play can do right now
	const cardActions = (uid: number) => {
		const out: { label: string; aspect?: Aspect; run: () => void }[] = []
		if (!idle || !mine || !g.inst[uid]) return out
		const no = barred(g, me, uid) // (the card's own window says why)
		for (const t of no ? [] : availableTests(g, me).filter((t) => t.src === uid))
			out.push({ label: t.name, aspect: t.aspect, run: () => dispatch({ t: 'test', ranger: me, src: uid, test: t.test, useRole }) })
		for (const t of no ? [] : baseTests(g, me).filter((t) => t.targets && commonTargetOk(g, t.key, uid, me)))
			out.push({ label: t.name, aspect: t.aspect, run: () => dispatch({ t: 'test', ranger: me, src: null, test: t.key, target: uid, useRole }) })
		P(g, uid).abilities.forEach((a, i) => {
			if (a.kind !== 'exhaust' || (a.timing && !/^Before your first turn/i.test(a.timing)) || /^Exhaust[^:]*: When (?:a Ranger|you) performs?/i.test(a.text)) return
			const inst = g.inst[uid]
			if (inst.exhausted || othersCard(g, me, uid)) return
			out.push({ label: a.text.replace(/^Exhaust(?: \(use [^)]*\))?:\s*/i, '').slice(0, 42), run: () => dispatch({ t: 'ability', ranger: me, uid, line: i }) })
		})
		return out
	}
	const usable = (uid: number) => idle && myTurnOk && cardActions(uid).some((a) => !a.aspect || R.energy[a.aspect] > 0 || freeTest(g, uid))

	const tap = (uid: number, e: React.MouseEvent) => {
		if (choosing?.options.includes(uid)) {
			choose(uid)
			return
		}
		if (pick) {
			if (pick.ok(uid)) {
				pick.done(uid)
				setPick(null)
			}
			return
		}
		const acts = cardActions(uid)
		if (acts.length) {
			const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
			setBubble({ uid, x: r.left + r.width / 2, y: r.top, below: r.bottom })
			setSel(null)
		} else {
			setBubble(null)
			setSel({ kind: 'inst', uid })
		}
	}
	const inspect = (uid: number, e?: React.MouseEvent) => {
		e?.preventDefault()
		setBubble(null)
		setSel({ kind: 'inst', uid })
	}

	const tile = (uid: number, small = false) => {
		const inst = g.inst[uid]
		if (!inst) return null
		const all = attachments(g, uid)
		const effigies = all.filter((a) => a.kind === 'effigy')
		const att = all.filter((a) => a.kind !== 'effigy')
		const glow = hint.uids?.includes(uid) && (!choosing || choosing.options.includes(uid)) && (!pick || pick.ok(uid)) ? 'coach' : choosing?.options.includes(uid) ? 'pick' : pick?.ok(uid) ? 'pick' : usable(uid) ? 'use' : ''
		return (
			<div className={`stack ${small ? 'small' : ''}`} key={uid}>
				<div onContextMenu={(e) => inspect(uid, e)} className={`glow-${glow}`}>
					<CardTile g={g} inst={inst} small={small} onClick={(e) => tap(uid, e)} selected={(sel?.kind === 'inst' && sel.uid === uid) || bubble?.uid === uid || chosen.includes(uid)} pickable={glow === 'pick' && !chosen.includes(uid)} />
				</div>
				{effigies.length > 0 && (
					<div className="effigies">
						{effigies.map((a) => (
							<CardTile key={a.uid} g={g} inst={a} small onClick={() => inspect(a.uid)} />
						))}
					</div>
				)}
				{att.map((a) => (
					<div className="attached" key={a.uid} onContextMenu={(e) => inspect(a.uid, e)}>
						<CardTile g={g} inst={a} small onClick={(e) => tap(a.uid, e)} selected={chosen.includes(a.uid)} pickable={(!!choosing?.options.includes(a.uid) && !chosen.includes(a.uid)) || (!!pick && pick.ok(a.uid))} />
					</div>
				))}
			</div>
		)
	}

	// ----- playing from hand
	const playable = (r: number, i: number): boolean => {
		const Rr = g.rangers[r]
		const id = Rr.hand[i]
		if (!id || !idle || (seat && !seat.includes(r))) return false
		const c = card(id)
		if (c.type === 'Attribute') return false
		const resp = isResponse(id)
		const why = canTakeTurn(g, r)
		if (!resp && why != null && why !== 'role') return false
		const cost = id === '01006' ? 0 : costOf(id)
		return Rr.energy[c.aspect ?? 'AWA'] >= (cost === 'X' ? 0 : cost)
	}
	/** How much for a card that costs X. The hand may change while the question is minimized: then it plays nothing. */
	const askX = (r: number, i: number, run: (x: number) => void) => {
		const id = g.rangers[r].hand[i]
		const c = card(id)
		const most = g.rangers[r].energy[c.aspect ?? 'AWA']
		ask({
			title: c.name,
			text: `Pay how much ${c.aspect ?? ''} for X?`,
			answers: Array.from({ length: most + 1 }, (_, x) => ({ label: String(x), run: () => gRef.current.rangers[r]?.hand[i] === id && run(x) })),
		})
	}
	const playHand = (r: number, i: number, dropOn?: number) => {
		const id = g.rangers[r].hand[i]
		const c = card(id)
		const cost = id === '01006' ? 0 : costOf(id)
		setLifted(null)
		if (cost === 'X') askX(r, i, (x) => layHand(r, i, dropOn, x))
		else layHand(r, i, dropOn)
	}
	const layHand = (r: number, i: number, dropOn?: number, x?: number) => {
		const c = card(g.rangers[r].hand[i])
		if (c.type === 'Attachment' && dropOn != null && g.inst[dropOn]) {
			dispatch({ t: 'play', ranger: r, hand: i, target: dropOn, x, useRole })
			return
		}
		if (c.type === 'Attachment' && !/^Search the path deck and discard for/i.test((c.text ?? '').replace(/<[^>]+>/g, ''))) {
			setPick({ why: `Attach ${c.name}: tap the card to attach it to`, ok: (u) => !!g.inst[u], done: (u) => dispatch({ t: 'play', ranger: r, hand: i, target: u, x, useRole }) })
			return
		}
		dispatch({ t: 'play', ranger: r, hand: i, x, useRole })
	}
	const onHandDown = (i: number, e: React.PointerEvent) => {
		if (e.button !== 0) return
		const sx = e.clientX
		const sy = e.clientY
		let moved = false
		let held = false
		// iPad / iPhone: while a card is held, the page must not scroll under your finger
		const noScroll = (ev: TouchEvent) => ev.preventDefault()
		window.addEventListener('touchmove', noScroll, { passive: false })
		// hold a card (touch) to look at it closely
		const timer = window.setTimeout(() => {
			if (moved) return
			held = true
			setLifted(null)
			setPeek(cardImg(g.rangers[me].hand[i]))
		}, 550)
		const move = (ev: PointerEvent) => {
			if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 14) return
			window.clearTimeout(timer)
			moved = true
			setDrag({ index: i, x: ev.clientX, y: ev.clientY })
		}
		const up = (ev: PointerEvent) => {
			window.removeEventListener('pointermove', move)
			window.removeEventListener('pointerup', up)
			window.removeEventListener('pointercancel', up)
			window.removeEventListener('touchmove', noScroll)
			window.clearTimeout(timer)
			setDrag(null)
			if (held) return
			const handTop = document.querySelector('.handbar')?.getBoundingClientRect().top ?? 9999
			if (moved && ev.clientY < handTop - 20) {
				// dropped on a card? (attachments go onto the card you drop them on)
				const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-uid]')
				const dropOn = under ? Number(under.dataset.uid) : undefined
				if (!mine || gRef.current.rangers[me]?.hand[i] !== g.rangers[me].hand[i]) return // your friend's card, or your hand changed meanwhile
				if (playable(me, i)) playHand(me, i, dropOn)
				else dispatch({ t: 'play', ranger: me, hand: i, useRole })
			} else if (!moved) {
				// a tap lifts the card: you lay it on the table yourself by dragging it there
				const r = (ev.target as HTMLElement).closest('.hcard')?.getBoundingClientRect()
				setBubble(null)
				setLifted(lifted?.index === i ? null : { index: i, x: r ? r.left + r.width / 2 : ev.clientX, y: r ? r.top : ev.clientY })
			}
		}
		window.addEventListener('pointermove', move)
		window.addEventListener('pointerup', up)
		window.addEventListener('pointercancel', up)
	}

	const startCommon = (key: string) => {
		const t = baseTests(g, me).find((x) => x.key === key)!
		setBubble(null)
		if (!t.targets) {
			dispatch({ t: 'test', ranger: me, src: null, test: key, useRole })
			return
		}
		setSel(null)
		setPick({
			why: `${t.name}: tap a ${t.targets}`,
			test: key,
			ok: (uid) => commonTargetOk(g, key, uid, me),
			done: (uid) => dispatch({ t: 'test', ranger: me, src: null, test: key, target: uid, useRole }),
		})
	}

	const weather = g.weather.filter((u) => g.inst[u])
	// (attached missions are drawn with their card; a mission that became a gear is with the Ranger who equipped it: Biscuit Basket)
	const missions = g.missions.filter((u) => g.inst[u] && g.inst[u].zone !== 'player' && g.inst[u].attachedTo == null)
	// path moments: the one being resolved, and any that stay in the surroundings
	const moments = zoneCards(g, 'surroundings')
		.filter((i) => i.kind === 'path')
		.map((i) => i.uid)
	const along = zoneCards(g, 'along').map((i) => i.uid)
	const banner =
		g.phase === 'turns' && !head
			? g.rangers.every((r) => r.rested)
				? ''
				: `${R.name}${again ? (g.bonus?.bold != null ? ': ×2 difficulty test' : g.bonus?.boost != null ? ` may take another test (+${g.bonus.boost} effort)` : ' may take another test (dodging every path card)') : `'s turn${useRole ? ' (exhausts role)' : ''}`}`
			: PHASE[g.phase]
	const lastPath = g.pathDiscard[g.pathDiscard.length - 1]

	return (
		<div className={`board tabletop ${pick || choosing ? 'picking' : ''} ${drag ? 'dropping' : ''}`} ref={boardRef} onContextMenu={(e) => e.preventDefault()} onClick={(e) => e.target === e.currentTarget && setBubble(null)}>
			<header className={`topbar ${net?.label ? 'online' : ''}`}>
				<button className="ghost" onClick={() => setPanel('menu')} title="Menu">
					☰
				</button>
				<div className="title">
					<b>Day {g.day}</b> · Round {g.round}
				</div>
				<div className="phase-pill">{banner}</div>
				<button
					className={`ghost tut-toggle ${(coach ? !tutOff : coachOn) ? 'on' : ''}`}
					onClick={() => {
						const on = coach ? tutOff : !coachOn
						setTutOff(!on)
						setCoachOn(on)
					}}
					title={(coach ? !tutOff : coachOn) ? 'Turn the tutorial off' : 'Turn the tutorial on'}
				>
					🎓<span className="tut-label">{(coach ? !tutOff : coachOn) ? ' Tutorial on' : ' Tutorial off'}</span>
				</button>
				{net?.label && (
					<button className="ghost" onClick={net.guest ? () => setPanel('menu') : net.open} title={seat ? 'Playing with a friend' : 'Waiting for your friend'}>
						{net.label}
					</button>
				)}
				<button className="ghost" onClick={undo} disabled={!canUndo} title="Undo">
					↶
				</button>
				<button className="ghost" onClick={() => setPanel('log')} title="Log">
					☷
				</button>
			</header>

			<aside className="siderail" title="Reference cards (tap to read)">
				{(R.spiritspeak ? ['03206.jpg'] : R.spiritOnce ? ['01431A.jpg', '03206.jpg'] : ['01431A.jpg']).concat('01431B.jpg').map((f) => (
					<button key={f} className="ref-card" data-look-img={f} onClick={() => setRefZoom({ img: f })}>
						<img src={imgUrl(f)} alt={f === '01431B.jpg' ? 'Round structure' : f === '03206.jpg' ? 'Spirit Speaker tests' : 'Common tests'} />
					</button>
				))}
				<button className="ask-btn" onClick={openAsk} title="Ask about the game">
					<b>?</b>Ask
				</button>
			</aside>
			<main
				className="felt"
				onClick={(e) => {
					if (e.target === e.currentTarget) setBubble(null)
					setLifted(null)
				}}
			>
				<section className="sky">
					<div className="row">{weather.map((u) => tile(u))}</div>
					{moments.length > 0 && (
						<div className="row moments">
							{moments.map((u) => (
								<div key={u} className={u === g.moment ? 'resolving' : ''} title={u === g.moment ? 'Path moment being resolved' : 'In the surroundings'}>
									{tile(u)}
								</div>
							))}
						</div>
					)}
					<div className="loc">{tile(g.location)}</div>
					<div className="row">{missions.map((u) => tile(u, true))}</div>
					<div className="piles">
						<Pile label="Path" n={g.pathDeck.length} back="back-path.jpg" anchor="path-deck" onClick={() => setPanel('search')} />
						<Pile label="Discard" n={g.pathDiscard.length} face={lastPath} anchor="path-discard" onClick={() => g.pathDiscard.length && setPileView({ title: 'Path discard', ids: g.pathDiscard.slice().reverse() })} />
						<Pile label="Challenge" n={g.challenge.length} back="back-challenge.jpg" anchor="challenge" />
						{Object.entries(g.decks ?? {}).map(([name, d]) => (
							<Pile key={name} label={name} n={d.length} back="back-path.jpg" anchor={`side-${name}`} />
						))}
					</div>
				</section>
				<section className="along" data-drop="play">
					<span className="zone-label">Along the way</span>
					<div className="row center">{along.map((u) => tile(u))}</div>
				</section>
				<section className="mats">
					{g.rangers.map((r, k) => (
						<div key={k} className={`mat r${k} ${k === me ? 'me' : ''} ${r.rested ? 'rested' : ''}`} onClick={() => k !== me && setMe(k)}>
							<div className="mat-head" data-anchor={`mat-${k}`}>
								<span className={`chip r${k}`}>{r.name}</span>
								{k === g.lead && <span className="lead">lead</span>}
								{r.rested && <span className="lead">rested</span>}
								<span className="energy">
									{ASPECTS.map((a) => (
										<span key={a} className={`en en-${a}`} title={`${ASPECT_NAME[a]}: ${r.energy[a]} of ${r.aspects[a]}`}>
											{r.energy[a]}
											<small>{a}</small>
										</span>
									))}
								</span>
								{r.injuries > 0 && <span className="hurt">✚ {r.injuries}</span>}
							</div>
							<div className="mat-body">
								<div className="gear">{[r.roleUid, ...zoneCards(g, 'player', k).filter((i) => i.uid !== r.roleUid).map((i) => i.uid)].map((u) => tile(u, true))}</div>
								<div className="reach" data-drop="play">
									{zoneCards(g, 'reach', k).map((i) => tile(i.uid))}
									{!zoneCards(g, 'reach', k).length && <span className="zone-label">within reach</span>}
								</div>
								<div className="piles small">
									<Pile label="Deck" n={r.deck.length} back="back-player.jpg" anchor={`deck-${k}`} />
									<Pile label="Fatigue" n={r.fatigue.length} back="back-player.jpg" anchor={`fatigue-${k}`} tilt />
									<Pile label="Discard" n={r.discard.length} face={r.discard[r.discard.length - 1]} anchor={`discard-${k}`} onClick={() => r.discard.length && setPileView({ title: `${r.name}'s discard`, ids: r.discard.slice().reverse() })} />
								</div>
							</div>
						</div>
					))}
				</section>
			</main>

			<section className="handbar">
				<div className="dock">
					{g.rangers.length > 1 && (
						<span className="switch">
							{g.rangers.map((r, k) => (
								<button key={k} className={`chip-btn r${k} ${k === me ? 'on' : ''}`} onClick={() => setMe(k)}>
									{r.name}
								</button>
							))}
						</span>
					)}
					{idle && !mine && <span className="hint">You’re looking at {R.name}, played by your friend.</span>}
					{idle && mine && (
						<span className="acts">
							{R.spiritspeak && <span className="spirit-tag" title="Spiritspeaking: Spirit Speaker tests replace the common tests until your role readies">✧ Spiritspeaking</span>}
							{baseTests(g, me).map((t) => (
								<button key={t.key} data-act={t.key} className={`act act-${t.aspect} ${coachBtn(t.key)}`} disabled={!myTurnOk || (R.energy[t.aspect] < 1 && !(t.targets && Object.values(g.inst).some((i) => freeTest(g, i.uid))))} onClick={() => startCommon(t.key)} title={t.text}>
									<b>{t.aspect}</b>
									{t.name}
								</button>
							))}
							<button disabled={R.rested} data-act="rest" onClick={() => dispatch({ t: 'rest', ranger: me })} className={`act rest ${coachBtn('rest')}`} title="Done for this round">
								<b>✓</b>Rest
							</button>
						</span>
					)}
					{turnWhy && turnWhy !== 'role' && idle && mine && <span className="hint">{turnWhy}</span>}
				</div>
				<div className="hand fan" data-anchor={`hand-${me}`} data-look-skip style={{ ['--n' as string]: R.hand.length }}>
					{R.hand.map((id, i) => {
						const n = R.hand.length
						const mid = (n - 1) / 2
						const can = playable(me, i)
						const nth = R.hand.slice(0, i).filter((x) => x === id).length
						return (
							<div
								key={`${id}#${nth}`}
								data-card={id}
								className={`hcard ${can ? 'glow-play' : ''} ${hint.hand?.includes(i) ? 'coach' : ''} ${drag?.index === i ? 'dragging' : ''} ${lifted?.index === i ? 'lifted' : ''}`}
								style={{ ['--r' as string]: `${(i - mid) * Math.min(4, 24 / n)}deg`, ['--y' as string]: `${Math.abs(i - mid) ** 1.6 * 2}px` }}
								onPointerDown={(e) => onHandDown(i, e)}
								onContextMenu={(e) => {
									e.preventDefault()
									setSel({ kind: 'hand', ranger: me, index: i })
								}}
							>
								<img src={cardImg(id)} alt={card(id).name} draggable={false} />
							</div>
						)
					})}
					{!R.hand.length && <p className="empty">No cards in hand.</p>}
				</div>
				{drag && R.hand[drag.index] && <img className="drag-ghost" src={cardImg(R.hand[drag.index])} style={{ left: drag.x, top: drag.y }} alt="" />}
				{lifted && R.hand[lifted.index] && !drag && (
					<Floating className="bubble hand-tip" x={lifted.x} y={lifted.y - 70}>
						<b>{card(R.hand[lifted.index]).name}</b>
						<p className="sub">
							{card(R.hand[lifted.index]).type === 'Attribute'
								? 'Attributes are committed to tests for their icons.'
								: playable(me, lifted.index)
									? card(R.hand[lifted.index]).type === 'Attachment'
										? 'Drag it onto the card you want to attach it to.'
										: 'Drag it up onto the table to play it.'
									: 'You can’t play this right now.'}
						</p>
						<button
							className="ghost"
							onClick={() => {
								setSel({ kind: 'hand', ranger: me, index: lifted.index })
								setLifted(null)
							}}
						>
							Look closer…
						</button>
					</Floating>
				)}
			</section>

			{(pick || choosing) && aimMin && <Pill label={pick ? pick.why : choosing!.title || 'Choose a card'} onClick={() => setAimMin(false)} />}
			{(pick || choosing) && !aimMin && (
				<div className={`aimbar ${!pick && unseen.length ? 'with-cards' : ''}`}>
					{!pick && unseen.length > 0 && (
						<div className="choices">
							{unseen.filter((u) => g.inst[u]).map((u) => {
								const i = g.inst[u]
								return <Choice key={u} className={chosen.includes(u) ? 'on' : ''} face={i.faceDown ? undefined : { id: i.id, side: i.side }} img={i.faceDown ? imgUrl(card(i.id).back === 'path' ? 'back-path.jpg' : 'back-player.jpg') : undefined} title={shownName(g, i)} onClick={() => choose(u)} />
							})}
						</div>
					)}
					<span>
						{pick ? pick.why : `${choosing!.title}: ${choosing!.text}`}
						{!pick && choosing!.max > 1 && ` (${chosen.length} of ${choosing!.min < choosing!.max ? 'up to ' : ''}${choosing!.max})`}
					</span>
					<MinButton onClick={() => setAimMin(true)} />
					{pick && <button onClick={() => setPick(null)}>Cancel</button>}
					{!pick && choosing!.max === 1 && choosing!.min === 0 && <button onClick={() => dispatch({ t: 'choose', uids: [] })}>None</button>}
					{!pick && choosing!.max > 1 && (
						<button disabled={chosen.length < choosing!.min} onClick={() => dispatch({ t: 'choose', uids: chosen })}>
							{chosen.length || choosing!.min ? 'Done' : 'None'}
						</button>
					)}
				</div>
			)}

			{coachOn && intro >= 0 && (
				<Drawer title="Tutorial" className="intro">
					<div className="intro-card">
						<MinButton />
						<small>
							Tutorial · {intro + 1} / {INTRO.length}
						</small>
						<h2>{INTRO[intro].title}</h2>
						{INTRO[intro].body.split('\n').map((l, k) => (
							<p key={k}>{l}</p>
						))}
						<div className="btns">
							{intro > 0 && <button onClick={() => setIntro(intro - 1)}>Back</button>}
							<button className="primary" onClick={() => setIntro(intro + 1 < INTRO.length ? intro + 1 : -1)}>
								{intro + 1 < INTRO.length ? 'Next' : 'Let’s go'}
							</button>
							<button className="ghost" onClick={() => setIntro(-1)}>
								Skip
							</button>
						</div>
					</div>
				</Drawer>
			)}

			<AskGemini show={asking} close={() => setAsking(0)} g={g} me={me} seat={seat} />
			<div className={`tray ${head && !choosing ? 'asking' : ''} ${head && !choosing && tucked ? 'tucked' : ''}`} data-anchor="tray">
				{head && !choosing && (tucked ? <Pill label={waiting ? 'Your friend is choosing' : 'title' in head && head.title ? `Your choice: ${head.title}` : 'Back to your choice'} onClick={() => setTucked(false)} /> : (
					<>
						{/* an upright phone's prompt can cover the button beside the table */}
						<button className="tray-ask" onClick={openAsk}>
							? Ask
						</button>
						<MinButton onClick={() => setTucked(true)} />
					</>
				))}
				{coachOn && !lessonOn && intro < 0 && (step || note) && (
					<div className={`coach-panel ${coachMin ? 'min' : ''}`}>
						{coachMin ? (
							<button className="coach-pill" onClick={() => setCoachMin(false)}>
								🧭 Coach
							</button>
						) : (
							<>
								<div className="coach-head">
									<b>🧭 {note ? note.title : step!.title}</b>
									<span>
										<button className="ghost" title="Make smaller" onClick={() => setCoachMin(true)}>
											–
										</button>
										<button className="ghost" title="Turn the coach off" onClick={() => setCoachOn(false)}>
											×
										</button>
									</span>
								</div>
								<p>{note ? note.body : step!.body}</p>
								{note && (
									<button
										className="primary"
										onClick={() => {
											setNote(null)
										}}
									>
										Got it
									</button>
								)}
							</>
						)}
					</div>
				)}
				<LastTest g={g} keep={lessonOn ? steps[lk]?.keepResult : undefined} />
				{head && g.moment != null && g.inst[g.moment] && head.kind !== 'guide' && (
					<button className="moment-tag" onClick={() => setSel({ kind: 'inst', uid: g.moment! })}>
						<img src={cardImg(g.inst[g.moment].id)} alt="" />
						<span>
							Path moment: <b>{nameOf(g, g.moment)}</b>
							<small> · tap to read the card</small>
						</span>
					</button>
				)}
				{head && !choosing && (
					<div className={`asks ${coachOn && hint.buttons?.length ? `coached ${hint.buttons.map((b) => `c-${b}`).join(' ')}` : ''}`}>
						{waiting ? <Waiting g={g} head={head} who={asked!} /> : <PromptPanel net={net} g={g} head={head} dispatch={dispatch} setPick={setPick} onDayOver={onDayOver} hooks={hooks} coachEnergy={coachOn ? hint.energy : undefined} tutorial={chapter && { next: nextChapter }} />}
					</div>
				)}
			</div>

			{bubble && g.inst[bubble.uid] && (
				<Floating className="bubble" x={bubble.x} y={bubble.y} below={bubble.below}>
					<b>{nameOf(g, bubble.uid)}</b>
					{cardActions(bubble.uid).map((a, k) => (
						<button
							key={k}
							disabled={(!!a.aspect && R.energy[a.aspect] < 1 && !freeTest(g, bubble.uid)) || !myTurnOk}
							onClick={() => {
								setBubble(null)
								a.run()
							}}
						>
							{a.aspect && <span className={`asp-${a.aspect}`}>{a.aspect} </span>}
							{a.label}
						</button>
					))}
					<button className="ghost" onClick={() => inspect(bubble.uid)}>
						Look closer…
					</button>
				</Floating>
			)}

			{lessonOn && <Lesson chapter={chapter!} next={nextChapter} home={onExit} g={g} k={lk} setK={setLk} picking={pick ? (pick.test ?? '') : null} />}

			{refZoom && (
				<Drawer title="Reference card" show={refZoom} close={() => setRefZoom(null)} className="ref-zoom" corner>
					<img src={imgUrl(refZoom.img)} alt="" />
				</Drawer>
			)}

			{pileView && (
				<Drawer title={pileView.title} name="Pile" show={pileView} close={() => setPileView(null)} body="wide">
					<h3>
						{pileView.title} <small>({pileView.ids.length}, newest first · hold a card to read it)</small>
					</h3>
					<div className="hand mini pile-list">
						{pileView.ids.map((id, k) => (
							<HandCard key={k} id={id} onClick={() => setPeek(cardImg(id))} />
						))}
					</div>
					<button onClick={() => setPileView(null)}>Close</button>
				</Drawer>
			)}
			{sel && (
				<Drawer title={selName} show={sel} close={() => setSel(null)} body="">
					<Viewer
						g={g}
						sel={sel}
						me={me}
						manual={manual}
						dispatch={(it) => {
							const e = dispatch(it)
							if (!e) setSel(null)
							return e
						}}
						setPick={setPick}
						askX={askX}
						close={() => setSel(null)}
						useRole={useRole}
						turnOk={myTurnOk}
					/>
				</Drawer>
			)}

			{panel === 'log' && (
				<Drawer title="Log" show={panelAt} close={() => setPanel('none')} body="">
					<h3>Log</h3>
					<ol className="log">
						{g.log
							.slice(-150)
							.reverse()
							.map((l, i) => (
								<li key={i}>
									<IconText text={l} />
								</li>
							))}
					</ol>
				</Drawer>
			)}
			{panel === 'menu' && (
				<Menu show={panelAt} ask={ask} net={net} coachOn={coachOn} setCoachOn={setCoachOn} g={g} me={me} manual={manual} setManual={setManual} dispatch={dispatch} close={() => setPanel('none')} openSearch={() => setPanel('search')} openMap={() => setPanel('map')} onExit={onExit} hooks={hooks} />
			)}
			{panel === 'search' && <Search show={panelAt} g={g} me={me} dispatch={dispatch} close={() => setPanel('none')} />}
			{panel === 'map' && (
				<Drawer title="Map" show={panelAt} close={() => setPanel('none')} body="wide">
					<MapView g={g} />
				</Drawer>
			)}
			{question}
			{peek && (
				<Drawer title="Card" show={peek} close={() => setPeek(null)} className="peek" corner>
					<img src={peek.url} alt="" draggable={false} />
				</Drawer>
			)}
		</div>
	)
}

/** The guided lesson: dims the table except the part being explained, and says what to do. */
function Lesson({ chapter, next, home, g, k, setK, picking }: { chapter: Chapter; next?: { title: string; start: () => void }; home: () => void; g: Game; k: number; setK: (n: number) => void; picking: string | null }) {
	const ui = { picking, ...useWindows() }
	const { steps } = chapter
	const at = lessonAt(steps, g, k, ui)
	const last = at >= steps.length - 1
	const s = steps[Math.min(at, steps.length - 1)]
	useEffect(() => {
		if (at !== k) setK(at)
	}, [at, k])
	// its last step is on screen (or the day is over and only explanations are left): the chapter is done, however the player leaves it
	const learnt = last || (!!g.ended && steps.slice(at).every((x) => x.next))
	useEffect(() => {
		if (learnt) markDone(chapter)
	}, [learnt, chapter])
	// Back goes to the previous explanation that still makes sense (not a step you already did)
	let back = at - 1
	while (back >= 0) {
		const b = steps[back]
		const tgt = b.target?.(g)
		if (b.next && !b.done?.(g, ui) && !b.skip?.(g) && !b.back?.(g, ui) && (!b.target || (tgt && document.querySelector(tgt)))) break
		back--
	}
	return (
		<Spotlight
			step={{ title: s.title, body: typeof s.body === 'string' ? s.body : s.body(g), todo: s.todo, next: s.next, target: s.target?.(g) ?? null, over: s.over }}
			index={stepCount(chapter) - steps.length + Math.min(at, steps.length - 1)}
			total={stepCount(chapter)}
			label={`Chapter ${chapterNo(chapter)}`}
			skip="Skip lesson"
			ends={
				last
					? [
							...(next ? [{ label: `Next: ${next.title}`, run: next.start }] : []),
							...(g.ended ? [] : [{ label: 'Keep playing', run: () => setK(steps.length) }]),
							{ label: 'Home', run: () => (setK(steps.length), home()) },
						]
					: undefined
			}
			onNext={() => setK(at + 1)}
			onBack={back >= 0 ? () => setK(back) : undefined}
			onSkip={() => setK(steps.length)}
		/>
	)
}

/** A pop-up above a card that stays on screen: it flips below the card near the top, and slides in from the edges. */
function Floating({ x, y, below, className, children }: { x: number; y: number; below?: number; className: string; children: React.ReactNode }) {
	const ref = useRef<HTMLDivElement>(null)
	const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
	useLayoutEffect(() => {
		const el = ref.current
		if (!el) return
		const w = el.offsetWidth
		const h = el.offsetHeight
		const box = safeBox()
		let top = y - h - 10
		if (top < box.top) top = below != null ? below + 10 : box.top
		if (top + h > box.bottom) top = Math.max(box.top, box.bottom - h)
		const left = Math.min(Math.max(box.left, x - w / 2), box.right - w)
		setPos({ left, top })
	}, [x, y, below])
	return (
		<div ref={ref} className={`${className} floating`} style={pos ? { left: pos.left, top: pos.top } : { left: x, top: y, visibility: 'hidden' }} onClick={(e) => e.stopPropagation()}>
			{children}
		</div>
	)
}

function Pile({ label, n, back, face, anchor, onClick, tilt }: { label: string; n: number; back?: string; face?: string; anchor: string; onClick?: () => void; tilt?: boolean }) {
	return (
		<div className={`pile ${tilt ? 'tilt' : ''}`} onClick={onClick} title={`${label}: ${n}`}>
			<div className="pile-card" data-anchor={anchor}>
				{n > 0 ? face ? <img src={cardImg(face)} alt="" data-look={face} /> : <img src={imgUrl(back!)} alt="" /> : <div className="pile-empty" />}
				{n > 1 && <div className="pile-shadow" />}
				<span className="pile-n">{n}</span>
			</div>
			<span className="pile-label">{label}</span>
		</div>
	)
}

const PHASE: Record<Game['phase'], string> = { setup: 'Setting up', path: 'Path cards', turns: 'Ranger turns', travel: 'Travel', refresh: 'Refresh', over: 'Day over' }

/** Your friend is deciding: what about, so you can talk it over. */
function Waiting({ g, head, who }: { g: Game; head: Prompt; who: number }) {
	const R = g.rangers[who]
	const what =
		head.kind === 'test'
			? `${head.name}${head.target != null && g.inst[head.target] ? `: ${nameOf(g, head.target)}` : ''}`
			: head.kind === 'mulligan'
				? 'Choosing a starting hand'
				: head.kind === 'scout'
					? `Scouting ${head.cards.length} card${head.cards.length === 1 ? '' : 's'}`
					: head.kind === 'equip'
						? 'Too much gear: choosing what to discard'
						: 'title' in head
							? head.title
							: ''
	return (
		<div className="panel prompt waiting">
			<h3>Waiting for {R.name}…</h3>
			<p>{what}</p>
			{'text' in head && head.text && (
				<p className="sub">
					<IconText text={head.text} />
				</p>
			)}
		</div>
	)
}

function PromptPanel({ net, g, head, dispatch, setPick, onDayOver, hooks, coachEnergy, tutorial }: { net?: Net; g: Game; head: Prompt; dispatch: Dispatch; setPick: (p: Pick) => void; onDayOver: () => void; hooks: CampaignHooks; coachEnergy?: number; tutorial?: { next?: { title: string; start: () => void } } }) {
	switch (head.kind) {
		case 'mulligan':
			return <Mulligan g={g} r={head.ranger} dispatch={dispatch} />
		case 'test':
			return <Commit key={g.log.length} g={g} head={head} dispatch={dispatch} coachEnergy={coachEnergy} />
		case 'choose':
			return null // on the table: see `choosing`
		case 'ask':
			return <Ask key={g.log.length + head.title + head.text} g={g} head={head} dispatch={dispatch} />
		case 'pickHand':
			return <PickHand key={head.key + g.log.length} g={g} head={head} dispatch={dispatch} />
		case 'manual':
			return <Manual head={head} dispatch={dispatch} />
		case 'aspect':
			return (
				<div className="panel prompt">
					<h3>{head.title}</h3>
					<p>{head.text}</p>
					<div className="btns">
						{head.options.map((a) => (
							<button key={a} className={`en en-${a}`} onClick={() => dispatch({ t: 'aspect', a })}>
								{a}
							</button>
						))}
					</div>
				</div>
			)
		case 'guide':
			return <Guide key={head.entry} read={!!net?.read} g={g} entry={head.entry} why={head.why} drawn={head.drawn} pack={head.pack} story={g.story} dispatch={dispatch} hooks={hooks} />
		case 'scout':
			return <Scout key={head.cards.join()} g={g} head={head} dispatch={dispatch} />
		case 'equip':
			return (
				<div className="panel prompt">
					<h3>Too much gear</h3>
					<p>
						{g.rangers[head.ranger].name} has more than {equipLimit(g, head.ranger)} equip squares in their player area ({equipUsed(g, head.ranger)}). Tap gear and choose <b>Discard</b> until {equipLimit(g, head.ranger)} or fewer remain.
					</p>
				</div>
			)
		case 'travel':
			return (
				<Travel g={g} dispatch={dispatch}>
					<details>
						<summary>{stratumOf(g.inst[g.location].id) ? 'Map of the arcology' : 'Map of the Valley'}</summary>
						<MapView g={g} />
					</details>
				</Travel>
			)
		case 'dayOver':
			return (
				<div className="panel prompt over">
					<h3>The day is over</h3>
					<p>{head.reason}</p>
					{g.lingering.length > 0 && <p>{g.lingering.map((r) => g.rangers[r].name).join(' and ')} add{g.lingering.length === 1 ? 's' : ''} a Lingering Injury to their deck.</p>}
					{!!g.ended?.entries?.length && <DayEnd entries={g.ended.entries} story={g.story} hooks={hooks} />}
					{net?.guest ? (
						<p>
							<b>Your friend records the day in their campaign.</b>
						</p>
					) : tutorial?.next ? (
						<>
							<button className="primary" onClick={tutorial.next.start}>
								Next: {tutorial.next.title}
							</button>{' '}
							<button onClick={onDayOver}>Home</button>
						</>
					) : (
						<button className="primary" onClick={onDayOver}>
							{tutorial ? 'Finish the tutorial' : 'Record the day in the campaign'}
						</button>
					)}
				</div>
			)
	}
}

/** Campaign guide entries to read as the day ends (missions left undone, entries met on the way out). */
function DayEnd({ entries, story, hooks }: { entries: { entry: string; why: string; pack?: string }[]; story?: string; hooks: CampaignHooks }) {
	const [open, setOpen] = useState<{ k: number } | null>(null)
	const e = open == null ? null : entries[open.k]
	return (
		<>
			<p>Before you record the day, read:</p>
			{entries.map((x, k) => (
				<p key={k}>
					<button onClick={() => setOpen({ k })}>📖 Open entry {x.entry}</button> <small>{x.why}</small>
				</p>
			))}
			{e && <GuideWindow entry={e.entry} pack={guidePack(e.pack, story)} at={open} onClose={() => setOpen(null)} rewards={hooks.rewards} onUnlock={hooks.unlockReward} />}
		</>
	)
}

function Mulligan({ g, r, dispatch }: { g: Game; r: number; dispatch: Dispatch }) {
	const R = g.rangers[r]
	const [aside, setAside] = useState<number[]>([])
	const [setup, setSetup] = useState<string>('')
	const setupCards = [...new Set(R.deck.filter((id) => /\bSetup\b/.test((card(id).text || '').split('\n')[0])))]
	return (
		<div className="panel prompt">
			<h3>{R.name}: starting hand</h3>
			<p>Tap cards to set them aside and draw new ones (mulligan), or keep your hand.</p>
			<div className="hand mini">
				{R.hand.map((id, i) => (
					<HandCard key={i} id={id} selected={aside.includes(i)} note={aside.includes(i) ? 'set aside' : undefined} onClick={() => setAside((a) => (a.includes(i) ? a.filter((x) => x !== i) : [...a, i]))} />
				))}
			</div>
			{setupCards.length > 0 && (
				<label className="field">
					Setup card to put into play
					<select value={setup} onChange={(e) => setSetup(e.target.value)}>
						<option value="">None</option>
						{setupCards.map((id) => (
							<option key={id} value={id}>
								{card(id).name}
							</option>
						))}
					</select>
				</label>
			)}
			<button className="primary" onClick={() => dispatch({ t: 'keep', ranger: r, mulligan: aside, setup: setup || undefined })}>
				{aside.length ? `Mulligan ${aside.length}` : 'Keep hand'}
			</button>
		</div>
	)
}

function Commit({ g, head, dispatch, coachEnergy }: { g: Game; head: Extract<Prompt, { kind: 'test' }>; dispatch: Dispatch; coachEnergy?: number }) {
	const R = g.rangers[head.ranger]
	const opt = testOptions(g, head)
	const [swap, setSwap] = useState(false)
	const aspect = swap && opt.swap ? opt.swap.to : head.aspect
	const max = R.energy[aspect]
	const [energy, setEnergy] = useState(Math.min(max, coachEnergy ?? Math.max(1, head.diff)))
	const [disc, setDisc] = useState<number[]>([])
	const [vers, setVers] = useState<number[]>([])
	const [extra, setExtra] = useState(0)
	const [diff, setDiff] = useState(head.diff)
	const [dodgeRole, setDodgeRole] = useState(false)
	const [buffers, setBuffers] = useState(0)
	const [boosts, setBoosts] = useState<number[]>([])
	const [resp, setResp] = useState<number[]>([])
	const [xs, setXs] = useState<string[]>([])
	// group tests: what the other Rangers add
	const helpers = head.group ? g.rangers.map((_, k) => k).filter((k) => k !== head.ranger) : []
	const [help, setHelp] = useState<Record<number, { energy: number; discards: number[] }>>({})
	const helpOf = (k: number) => help[k] ?? { energy: 0, discards: [] }
	const helpEnergy = helpers.reduce((n, k) => n + Math.min(helpOf(k).energy, g.rangers[k].energy[head.aspect]), 0)
	const helpIcons = helpers.reduce((n, k) => n + helpOf(k).discards.reduce((m, i) => m + iconsFor(g, k, g.rangers[k].hand[i], head.approach), 0), 0)
	const toggleX = (x: { key: string; group?: string }) => setXs(xs.includes(x.key) ? xs.filter((k) => k !== x.key) : [...xs.filter((k) => !x.group || opt.extras.find((y) => y.key === k)?.group !== x.group), x.key])
	const xsOn = opt.extras.filter((x) => xs.includes(x.key))
	const pool = { ...R.energy, [aspect]: R.energy[aspect] - energy }
	const iconsOf = (i: number) => iconsFor(g, head.ranger, R.hand[i], head.approach, pool) + (vers.includes(i) ? 1 : 0)
	const icons = disc.reduce((s, i) => s + iconsOf(i), 0)
	const tok = tokenEffort(g, head.ranger, head.target)
	const free = xsOn.some((x) => x.free)
	const minE = free || (head.group && helpEnergy > 0) ? 0 : 1
	const times = 2 ** xsOn.filter((x) => x.double).length
	const total = Math.max(0, (Math.min(energy, max) + helpEnergy) * times + icons + tok + extra + boosts.length + helpIcons + xsOn.reduce((n, x) => n + x.effort, 0) + opt.mods.reduce((n, m) => n + m.effort, 0))
	const dodges = (dodgeRole ? 1 : 0) + xsOn.reduce((n, x) => n + x.dodge, 0) + resp.reduce((n, h) => n + (opt.responses.find((x) => x.hand === h && x.kind === 'dodge')?.n ?? 0), 0)
	const hurting = opt.inWay.filter((u) => !has(g, u, 'Friendly')).sort((a, b) => presence(g, b) - presence(g, a))
	const fat = hurting.slice(dodges).reduce((n, u) => n + Math.max(0, presence(g, u) - buffers), 0)
	const toggle = (list: number[], set: (x: number[]) => void, v: number) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
	const respIdx = new Set(resp)
	const faceOf = (uid: number) => ({ id: g.inst[uid].id, side: g.inst[uid].side })
	const canDodge = opt.dodgeRole != null && hurting.length > 0
	const canDodgeMore = (canDodge && !dodgeRole) || opt.extras.some((x) => x.dodge && !xs.includes(x.key)) || opt.responses.some((x) => x.kind === 'dodge' && !resp.includes(x.hand) && R.energy[x.aspect] >= x.cost)
	const aids = canDodge || !!opt.swap || opt.boosts.length > 0 || opt.responses.length > 0 || opt.extras.some((x) => x.face)
	return (
		<div className="panel prompt">
			<h3>
				{head.name} <small className={`asp-${aspect}`}>{aspect}</small> + <small>{APPROACH_ICON[head.approach]}</small>
				{head.group && <small className="group-tag">group test</small>}
			</h3>
			{head.mt != null && head.src != null && g.inst[head.src] && <p className="sub">{nameOf(g, head.src)} asks for this test{head.group ? ': every Ranger can add energy and icons.' : '.'} Difficulty {head.diff}.</p>}
			{head.bold && <p className="sub">Go Forth, Fearless Ranger: the difficulty is doubled, from {head.bold.n} to {2 * head.bold.n}.</p>}
			{head.card && <p className="sub">From {card(head.card).name}. Difficulty {head.diff}.</p>}
			{head.target != null && g.inst[head.target] && <p className="sub">Interacting with {nameOf(g, head.target)}.</p>}
			{hurting.length > 0 && (
				<p className={fat ? 'warn' : 'sub'} data-tut="in-way">
					In the way: {hurting.map((u) => `${nameOf(g, u)} (${presence(g, u)})`).join(', ')} → you suffer {fat} fatigue.{fat > 0 && canDodgeMore ? ' You can dodge: see the cards below.' : ''}
				</p>
			)}
			{opt.greaves && hurting.length > 0 && (
				<div className="stepper">
					<span>{nameOf(g, opt.greaves.uid)}: buffers to use</span>
					<button onClick={() => setBuffers(Math.max(0, buffers - 1))}>−</button>
					<b>{buffers}</b>
					<button onClick={() => setBuffers(Math.min(opt.greaves!.max, buffers + 1))}>+</button>
				</div>
			)}
			<div className="stepper" data-tut="energy">
				<span>
					{aspect} energy <small>(have {max})</small>
				</span>
				<button onClick={() => setEnergy(Math.max(minE, energy - 1))}>−</button>
				<b>{Math.min(energy, max)}</b>
				<button onClick={() => setEnergy(Math.min(max, energy + 1))}>+</button>
			</div>
			<p className="sub">Discard cards with {APPROACH_ICON[head.approach]} icons for more effort:</p>
			<div className="hand mini" data-tut="commit-hand">
				{R.hand.map((id, i) => {
					if (respIdx.has(i)) return null
					const n = iconsOf(i)
					const canV = opt.versatile.includes(i)
					const any = opt.extras.find((x) => x.hand === i)
					if (any) return <HandCard key={i} id={id} selected={xs.includes(any.key)} note="energy ×2" onClick={() => toggleX(any)} />
					return (
						<HandCard
							key={i}
							id={id}
							dim={!n && !canV}
							selected={disc.includes(i)}
							note={n ? `+${n}` : canV ? '+1?' : undefined}
							onClick={() => {
								if (canV && !n && !vers.includes(i)) {
									setVers([...vers, i])
									setDisc([...disc, i])
								} else if (n || canV) {
									toggle(disc, setDisc, i)
									if (disc.includes(i)) setVers(vers.filter((x) => x !== i))
								}
							}}
						/>
					)
				})}
			</div>
			{times > 1 && <p className="sub">Conductor: your energy counts double. It costs 1 token from a conduit and 1 fatigue each.</p>}
			{vers.length > 0 && <p className="sub">Versatile: you suffer 1 fatigue for each one you commit this way.</p>}
			{(opt.extras.some((x) => x.card) || opt.mods.length > 0) && (
				<div className="checks">
					{opt.mods.map((m, k) => (
						<p className="sub" key={k}>
							{m.label}: {m.effort > 0 ? '+' : ''}
							{m.effort} effort
						</p>
					))}
					{opt.extras.some((x) => x.card) && (
						<>
							<p className="sub">Commit a card from under {nameOf(g, Number(opt.extras.find((x) => x.card)!.key.slice(1).split(':')[0]))} (exhausts it):</p>
							<div className="hand mini">
								{opt.extras.filter((x) => x.card).map((x) => (
									<HandCard key={x.key} id={x.card!} selected={xs.includes(x.key)} note={`+${x.effort}`} onClick={() => toggleX(x)} />
								))}
							</div>
						</>
					)}
				</div>
			)}
			{aids && (
				<>
					<p className="sub">Tap a card to use it in this test:</p>
					<div className="choices">
						{canDodge && <Choice face={faceOf(opt.dodgeRole!)} title="Dodge 1 card (exhaust your role)" on={dodgeRole} tut="dodge" onClick={() => setDodgeRole(!dodgeRole)} />}
						{opt.swap && <Choice face={faceOf(opt.swap.uid)} title={`Use ${opt.swap.to} instead of ${head.aspect}`} on={swap} onClick={() => setSwap(!swap)} />}
						{opt.boosts.map((b) => (
							<Choice key={b.uid} face={faceOf(b.uid)} title={b.does} on={boosts.includes(b.uid)} tut="boosts" onClick={() => toggle(boosts, setBoosts, b.uid)} />
						))}
						{opt.extras.filter((x) => x.face).map((x) => (
							<Choice key={x.key} face={x.face} title={x.face!.does} on={xs.includes(x.key)} onClick={() => toggleX(x)} />
						))}
						{opt.responses.map((rs) => (
							<Choice key={`r${rs.hand}`} face={{ id: rs.id }} title={`Play ${rs.label}`} note={<small>({rs.cost} {rs.aspect})</small>} on={resp.includes(rs.hand)} disabled={R.energy[rs.aspect] < rs.cost} tut="responses" onClick={() => toggle(resp, setResp, rs.hand)} />
						))}
					</div>
				</>
			)}
			{helpers.map((k) => {
				const H = g.rangers[k]
				const h = helpOf(k)
				const set = (x: Partial<typeof h>) => setHelp({ ...help, [k]: { ...h, ...x } })
				return (
					<div className="helper" key={k}>
						<div className="stepper">
							<span>
								{H.name} adds {head.aspect} <small>(has {H.energy[head.aspect]})</small>
							</span>
							<button onClick={() => set({ energy: Math.max(0, h.energy - 1) })}>−</button>
							<b>{Math.min(h.energy, H.energy[head.aspect])}</b>
							<button onClick={() => set({ energy: Math.min(H.energy[head.aspect], h.energy + 1) })}>+</button>
						</div>
						<div className="hand mini">
							{H.hand.map((id, i) => {
								const n = iconsFor(g, k, id, head.approach)
								return <HandCard key={i} id={id} dim={!n} selected={h.discards.includes(i)} note={n ? `+${n}` : undefined} onClick={() => n && set({ discards: h.discards.includes(i) ? h.discards.filter((x) => x !== i) : [...h.discards, i] })} />
							})}
						</div>
					</div>
				)
			})}
			<details>
				<summary>More (other effort, difficulty)</summary>
				<div className="stepper">
					<span>Other effort</span>
					<button onClick={() => setExtra(extra - 1)}>−</button>
					<b>{extra}</b>
					<button onClick={() => setExtra(extra + 1)}>+</button>
				</div>
				<div className="stepper">
					<span>Difficulty</span>
					<button onClick={() => setDiff(Math.max(0, diff - 1))}>−</button>
					<b>{diff}</b>
					<button onClick={() => setDiff(diff + 1)}>+</button>
				</div>
			</details>
			<p className="total">
				Effort before the challenge card: <b>{total}</b>
				{tok ? ` (incl. ${tok} from Ranger tokens)` : ''} vs difficulty <b>{diff}</b>
			</p>
			<div className="btns">
				<button
					className="primary commit-btn"
					disabled={!free && Math.min(energy, max) + helpEnergy < 1}
					onClick={() =>
						dispatch({
							t: 'commit',
							energy: Math.max(minE, Math.min(energy, max)),
							discards: disc,
							extra,
							diff,
							dodgeRole,
							buffers,
							boosts,
							swap,
							responses: resp,
							versatile: vers,
							extras: xs,
							others: helpers.map((k) => ({ ranger: k, energy: helpOf(k).energy, discards: helpOf(k).discards })),
						})
					}
				>
					Draw a challenge card
				</button>
				{head.mt == null && <button onClick={() => dispatch({ t: 'cancelTest' })}>Cancel</button>}
			</div>
		</div>
	)
}

function Manual({ head, dispatch }: { head: Extract<Prompt, { kind: 'manual' }>; dispatch: Dispatch }) {
	return (
		<div className="panel prompt">
			<h3>{head.title}</h3>
			<p>
				Do this by hand (tap cards for their tools): <b>{head.text}</b>
			</p>
			<button className="primary" onClick={() => dispatch({ t: 'manualDone' })}>
				Done
			</button>
		</div>
	)
}

export function LastTest({ g, keep }: { g: Game; /** true: it stays; false: it isn't shown (it would cover what a lesson points at) */ keep?: boolean }) {
	const t = g.lastTest
	// the result shows for a few seconds after each test, then gets out of the way (tap it to hide it sooner)
	const stamp = t ? `${t.name}|${t.ranger}|${t.challenge}|${t.effort}|${g.challengeDiscard.length}|${g.challenge.length}` : ''
	const [hidden, setHidden] = useState<string | null>(null)
	const [seenAt, setSeenAt] = useState<string>('')
	useEffect(() => {
		if (!stamp || stamp === seenAt) return
		setSeenAt(stamp)
		setHidden(null)
	}, [stamp, seenAt])
	useEffect(() => {
		if (!stamp || keep) return
		const tm = window.setTimeout(() => setHidden(stamp), 4500)
		return () => window.clearTimeout(tm)
	}, [stamp, keep])
	if (!t || keep === false || (hidden === stamp && !keep)) return null
	const ch = CHALLENGE[t.challenge]
	return (
		<div className={`last-test ${t.success ? 'ok' : 'bad'} ${keep ? '' : 'fading'}`} onClick={() => setHidden(stamp)} title="Tap to hide">
			<img src={imgUrl(`${ch.id}.jpg`)} alt="Challenge card" />
			<div>
				<b>
					{t.name}: {t.success ? 'success' : 'failed'}
				</b>
				<span>
					Effort {t.base} {t.mod >= 0 ? '+' : '−'} {Math.abs(t.mod)} = {t.effort} vs {t.diff} · <Icon k={t.symbol} />
				</span>
			</div>
		</div>
	)
}

function Guide({ read, g, entry, why, drawn, pack, story, dispatch, hooks }: { /** You're done, your friend is still reading. */ read: boolean; g: Game; entry: string; why: string; drawn?: number[]; pack?: string; story?: string; dispatch: Dispatch; hooks: CampaignHooks }) {
	const [note, setNote] = useState('')
	const [open, setOpen] = useState(0)
	const does = entryDoes(entry, pack, story)
	const says = does ? guideSays(does, guideTest(g), g.day) : []
	return (
		<div className="panel prompt guide">
			<h3>📖 Campaign guide entry {entry}</h3>
			{does ? (
				<p>
					{why}: read entry <b>{entry}</b>. {says.length ? <>When you tap Done reading, the game {says.length > 1 ? <>{says.slice(0, -1).join(', ')} and {says[says.length - 1]}</> : says[0]}.</> : 'There is nothing else to do.'}
				</p>
			) : (
				<p>
					{why}: read entry <b>{entry}</b> of the campaign guide and follow it. Use the menu (☰) to add missions, rewards or notable events, and the card tools for anything else it
					tells you to do.
				</p>
			)}
			{!!drawn?.length && (
				<>
					<p>
						Drawn from the challenge deck: <b>{drawn.map((c) => SYM_LABEL[CHALLENGE[c].symbol]).join(' and ')}</b>. Read the part with {drawn.length > 1 ? 'those icons' : 'that icon'}.
					</p>
					<div className="drawn">
						{drawn.map((c) => (
							<img key={c} src={imgUrl(`${CHALLENGE[c].id}.jpg`)} alt={SYM_LABEL[CHALLENGE[c].symbol]} />
						))}
					</div>
				</>
			)}
			<button className="primary" onClick={() => setOpen((n) => n + 1)}>
				📖 Open entry {entry}
			</button>
			{open > 0 && <GuideWindow entry={entry} pack={guidePack(pack, story)} at={open} onClose={() => setOpen(0)} rewards={hooks.rewards} onUnlock={does ? undefined : hooks.unlockReward} />}
			{!does && (
				<div className="row-input">
					<input placeholder="Notable event to record (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
					<button
						disabled={!note.trim()}
						onClick={() => {
							hooks.addEvent(note.trim())
							setNote('')
						}}
					>
						Record
					</button>
				</div>
			)}
			{read ? (
				<p className="still">
					<b>Waiting for your friend to finish reading…</b>
					<button className="link" onClick={() => dispatch({ t: 'guideRead' })}>
						Go on without waiting
					</button>
				</p>
			) : (
				<button onClick={() => dispatch({ t: 'guideRead' })}>Done reading</button>
			)}
		</div>
	)
}

function Scout({ g, head, dispatch }: { g: Game; head: Extract<Prompt, { kind: 'scout' }>; dispatch: Dispatch }) {
	const [order, setOrder] = useState(head.cards.map((id, i) => ({ id, i, bottom: false })))
	const move = (k: number, d: number) => {
		const o = order.slice()
		const j = k + d
		if (j < 0 || j >= o.length) return
		;[o[k], o[j]] = [o[j], o[k]]
		setOrder(o)
	}
	return (
		<div className="panel prompt">
			<h3>
				Scout {head.cards.length} {head.deck === 'path' ? 'path' : head.deck === 'fatigue' ? 'fatigue' : 'Ranger'} card{head.cards.length === 1 ? '' : 's'}
			</h3>
			<p className="sub">Put each card on the top or bottom of {head.deck === 'path' ? 'the path deck' : `${g.rangers[head.ranger].name}'s ${head.deck === 'fatigue' ? 'fatigue stack' : 'deck'}`}, in any order. The first card listed ends up on top.</p>
			<ul className="scout">
				{order.map((c, k) => (
					<li key={c.i}>
						<HandCard id={c.id} />
						<div>
							<b>{card(c.id).name}</b>
							<div className="btns">
								<button onClick={() => move(k, -1)}>↑</button>
								<button onClick={() => move(k, 1)}>↓</button>
								<button className={c.bottom ? 'on' : ''} onClick={() => setOrder(order.map((x, j) => (j === k ? { ...x, bottom: !x.bottom } : x)))}>
									{c.bottom ? 'Bottom' : 'Top'}
								</button>
							</div>
						</div>
					</li>
				))}
			</ul>
			<button className="primary" onClick={() => dispatch({ t: 'scouted', top: order.filter((x) => !x.bottom).map((x) => x.id), bottom: order.filter((x) => x.bottom).map((x) => x.id) })}>
				Done{head.drawAfter ? ' and draw' : ''}
			</button>
		</div>
	)
}

export function MapView({ g, loa }: { g?: Game; loa?: boolean }) {
	const under = !!g && stratumOf(g.inst[g.location].id) > 0
	const arcology = (
		<>
			<img src={imgUrl('03380A.jpg')} alt="Arcology map, strata 1 and 2" loading="lazy" />
			<img src={imgUrl('03379A.jpg')} alt="Arcology map, stratum 3" loading="lazy" />
		</>
	)
	return (
		<div className="map">
			{g && <p>You are at {nameOf(g, g.location)}.</p>}
			{under && arcology}
			<img src={imgUrl('01432A.jpg')} alt="Valley map, north" loading="lazy" />
			<img src={imgUrl('01433A.jpg')} alt="Valley map, south" loading="lazy" />
			{!under && (loa ?? g?.packs?.includes('LoA')) && arcology}
		</div>
	)
}

// ------------------------------------------------------------------ card viewer

function Viewer({
	askX,
	g,
	sel,
	me,
	manual,
	dispatch,
	setPick,
	close,
	useRole,
	turnOk,
}: {
	g: Game
	sel: NonNullable<Sel>
	me: number
	manual: boolean
	dispatch: Dispatch
	setPick: (p: Pick) => void
	askX: (r: number, i: number, run: (x: number) => void) => void
	close: () => void
	useRole: boolean
	turnOk: boolean
}) {
	if (sel.kind === 'card') {
		const c = card(sel.id)
		return (
			<div className="viewer">
				<img className="big" src={cardImg(sel.id)} alt={c.name} />
				<h3>{c.name}</h3>
				<RulesText text={c.text} />
				{c.B && (
					<>
						<h4>Other side: {c.B.name}</h4>
						<img className="big" src={cardImg(sel.id, 'B')} alt={c.B.name} />
						<RulesText text={c.B.text} />
					</>
				)}
				<button onClick={close}>Close</button>
			</div>
		)
	}
	if (sel.kind === 'hand') {
		const R = g.rangers[sel.ranger]
		const id = R.hand[sel.index]
		if (!id) return null
		const c = card(id)
		const cost = id === '01006' ? 0 : costOf(id)
		const canPlay = c.type !== 'Attribute'
		const play = (x?: number) => {
			if (c.type === 'Attachment' && !/^Search the path deck and discard for/i.test((c.text ?? '').replace(/<[^>]+>/g, ''))) {
				setPick({ why: `Attach ${c.name}: tap the card to attach it to`, ok: (uid) => !!g.inst[uid], done: (uid) => dispatch({ t: 'play', ranger: sel.ranger, hand: sel.index, target: uid, x, useRole }) })
				close()
				return
			}
			dispatch({ t: 'play', ranger: sel.ranger, hand: sel.index, x, useRole })
		}
		return (
			<div className="panel viewer">
				<button className="close" onClick={close}>×</button>
				<img className="big" src={cardImg(id)} alt={c.name} />
				<h3>{c.name}</h3>
				<p className="sub">
					{c.type}
					{c.traits ? ` · ${c.traits}` : ''} · {c.set}
				</p>
				<RulesText text={c.text} />
				<div className="btns">
					{canPlay && (
						<button className="primary" disabled={!turnOk && !/Response:/.test(c.text || '')} onClick={() => (cost === 'X' ? askX(sel.ranger, sel.index, play) : play())}>
							Play ({cost} {c.aspect})
						</button>
					)}
					{manual && <button onClick={() => dispatch({ t: 'manual', op: { op: 'discardHand', ranger: sel.ranger, index: sel.index } })}>Discard</button>}
				</div>
				{!canPlay && <p className="sub">Attributes are only committed to tests for their approach icons.</p>}
			</div>
		)
	}
	const inst = g.inst[sel.uid]
	if (!inst) return null
	const c = card(inst.id)
	const side = inst.side === 'B' && c.B ? c.B : null
	const down = inst.faceDown && !known(g, inst)
	const text = side ? side.text : c.text
	const p = P(g, inst.uid)
	const tests = availableTests(g, me).filter((t) => t.src === inst.uid)
	const commons = baseTests(g, me).filter((t) => t.targets && commonTargetOk(g, t.key, inst.uid, me))
	const R = g.rangers[me]
	const op = (o: ManualOp) => dispatch({ t: 'manual', op: o })
	const keep = (o: ManualOp) => {
		dispatch({ t: 'manual', op: o })
	}
	const fat = between(g, me, inst.uid).filter((u) => !has(g, u, 'Friendly')).reduce((s, u) => s + presence(g, u, me), 0)
	const no = barred(g, me, inst.uid)
	const abilities = p.abilities.map((a, i) => ({ l: a.text, i, kind: a.kind })).filter((a) => a.kind === 'exhaust' && !othersCard(g, me, inst.uid) && !(p.abilities[a.i].timing && !/^Before your first turn/i.test(p.abilities[a.i].timing!)) && !/^Exhaust[^:]*: When (?:a Ranger|you) performs?/i.test(a.l))
	return (
		<div className="panel viewer">
			<button className="close" onClick={close}>×</button>
			<img className={`big ${c.type === 'Location' ? 'land' : ''}`} src={down ? imgUrl(c.back === 'path' ? 'back-path.jpg' : 'back-player.jpg') : cardImg(inst.id, inst.side)} alt={shownName(g, inst)} />
			<h3>{down ? shownName(g, inst) : nameOf(g, inst.uid)}</h3>
			<p className="sub">
				{veiled(g, inst.uid) ? `Feature${veiled(g, inst.uid) === 'garden' ? ' · obstacle' : ''} · presence ${presence(g, inst.uid, me)}` : down ? 'You can’t see what it is' : `${typeOf(g, inst.uid)}${c.traits ? ` · ${side?.traits ?? c.traits}` : ''} · presence ${presence(g, inst.uid, me)}`}
				{inst.faceDown && !down ? ' · facedown' : ''}
				{inst.exhausted ? ' · exhausted' : ''}
			</p>
			{!down && <RulesText text={text} />}
			{veiled(g, inst.uid) === 'desert' && <RulesText text={'Nobody can tell what this is. It turns faceup as soon as its area is illuminated.'} />}
			{veiled(g, inst.uid) === 'shimmer' && <RulesText text={'The top card of a Ranger deck (True Colors). Succeed at its <b>[FOC] + [exploration]: Follow</b> test to set it aside.'} />}
			{veiled(g, inst.uid) === 'garden' && <RulesText text={'Nobody can tell what this is. Succeed at its <b>[AWA] + [reason]: Identify</b> test to turn it faceup.'} />}
			{fat > 0 && g.phase === 'turns' && <p className="warn">Interacting with this fatigues {R.name} by {fat} (cards in the way).</p>}
			{no && (tests.length > 0 || commons.length > 0) && g.phase === 'turns' && <p className="warn">{no}</p>}
			{(tests.length > 0 || commons.length > 0) && g.phase === 'turns' && (
				<div className="btns">
					{tests.map((t) => (
						<button key={String(t.test)} className="primary" disabled={!turnOk || !!no || (R.energy[t.aspect] < 1 && !freeTest(g, inst.uid))} onClick={() => dispatch({ t: 'test', ranger: me, src: inst.uid, test: t.test, useRole })}>
							{t.name} <small className={`asp-${t.aspect}`}>{t.aspect}</small> [{t.diff === 'X' ? `X=${Math.max(1, presence(g, inst.uid))}` : t.diff}]
						</button>
					))}
					{commons.map((t) => (
						<button key={t.key} disabled={!turnOk || !!no || (R.energy[t.aspect] < 1 && !freeTest(g, inst.uid))} onClick={() => dispatch({ t: 'test', ranger: me, src: null, test: t.key, target: inst.uid, useRole })}>
							{t.name} <small className={`asp-${t.aspect}`}>{t.aspect}</small>
						</button>
					))}
				</div>
			)}
			{abilities.length > 0 && (
				<div className="btns">
					{abilities.map(({ l, i }) => (
						<button key={i} onClick={() => dispatch({ t: 'ability', ranger: me, uid: inst.uid, line: i })}>
							Use: {l.slice(0, 48)}{l.length > 48 ? '…' : ''}
						</button>
					))}
				</div>
			)}
			<details open={manual}>
				<summary>Card tools</summary>
				<div className="tools">
					<span>
						Progress <button onClick={() => keep({ op: 'tokens', uid: inst.uid, what: 'progress', delta: -1 })}>−</button>
						<b>{inst.progress}</b>
						<button onClick={() => keep({ op: 'tokens', uid: inst.uid, what: 'progress', delta: 1 })}>+</button>
					</span>
					<span>
						Harm <button onClick={() => keep({ op: 'tokens', uid: inst.uid, what: 'harm', delta: -1 })}>−</button>
						<b>{inst.harm}</b>
						<button onClick={() => keep({ op: 'tokens', uid: inst.uid, what: 'harm', delta: 1 })}>+</button>
					</span>
					<span>
						{(!inst.faceDown && c.tokens?.name) || 'Tokens'} <button onClick={() => keep({ op: 'tokens', uid: inst.uid, what: 'tokens', delta: -1 })}>−</button>
						<b>{inst.tokens}</b>
						<button onClick={() => keep({ op: 'tokens', uid: inst.uid, what: 'tokens', delta: 1 })}>+</button>
					</span>
				</div>
				<div className="btns">
					<button onClick={() => keep({ op: 'exhaust', uid: inst.uid })}>{inst.exhausted ? 'Ready' : 'Exhaust'}</button>
					{c.B && !inst.faceDown && <button onClick={() => keep({ op: 'flip', uid: inst.uid })}>Flip</button>}
					{(inst.kind === 'path' || inst.kind === 'ranger') && (
						<>
							<button onClick={() => op({ op: 'move', uid: inst.uid, zone: 'along' })}>Move along the way</button>
							{g.rangers.map((r, k) => (
								<button key={k} onClick={() => op({ op: 'move', uid: inst.uid, zone: 'reach', owner: k })}>
									Within reach of {r.name}
								</button>
							))}
							<button
								onClick={() => {
									setPick({ why: `Attach ${nameOf(g, inst.uid)}: tap the card`, ok: (u) => u !== inst.uid, done: (u) => dispatch({ t: 'manual', op: { op: 'attach', uid: inst.uid, to: u } }) })
									close()
								}}
							>
								Attach to…
							</button>
							<button onClick={() => op({ op: 'discard', uid: inst.uid })}>Discard</button>
						</>
					)}
					{inst.kind === 'path' && <button onClick={() => op({ op: 'shuffleIn', uid: inst.uid })}>Shuffle into path deck</button>}
					{inst.kind === 'ranger' && <button onClick={() => op({ op: 'toHand', uid: inst.uid })}>Return to hand</button>}
					{inst.kind === 'mission' && <button onClick={() => op({ op: 'removeMission', uid: inst.uid })}>Mission complete</button>}
					{inst.id === '01418' && <button onClick={() => op({ op: 'flip', uid: inst.uid })}>Change your mind: help {inst.side === 'A' ? 'Kordo' : 'Nal'} instead</button>}
					<button onClick={() => keep({ op: 'rangerToken', ranger: me, to: R.token === inst.uid ? null : inst.uid })}>
						{R.token === inst.uid ? `Remove ${R.name}'s Ranger token` : `Put ${R.name}'s Ranger token here`}
					</button>
				</div>
			</details>
		</div>
	)
}

// ------------------------------------------------------------------ menu, search

function Menu({
	show,
	ask,
	net,
	coachOn,
	setCoachOn,
	g,
	me,
	manual,
	setManual,
	dispatch,
	close,
	openSearch,
	openMap,
	onExit,
	hooks,
}: {
	net?: Net
	coachOn: boolean
	setCoachOn: (b: boolean) => void
	g: Game
	me: number
	manual: boolean
	setManual: (b: boolean) => void
	dispatch: Dispatch
	close: () => void
	openSearch: () => void
	show: number
	ask: ReturnType<typeof useQuestion>['ask']
	openMap: () => void
	onExit: () => void
	hooks: CampaignHooks
}) {
	const R = g.rangers[me]
	const [n, setN] = useState(1)
	const [ev, setEv] = useState('')
	const [mission, setMission] = useState('')
	const [reward, setReward] = useState('')
	const op = (o: ManualOp) => dispatch({ t: 'manual', op: o })
	const rewards = useMemo(() => Object.values(CARDS).filter((c) => c.back === 'player' && /^Rewards?$/.test(c.set) && c.pack === 'Core'), [])
	return (
		<Drawer title="Menu" show={show} close={close} body="">
			<h3>Menu</h3>
			<div className="btns">
				<button data-tut="map" onClick={openMap}>Map</button>
				<button onClick={openSearch}>Search for a card…</button>
				{net && !net.guest && (
					<button
						onClick={() => {
							close()
							net.open()
						}}
					>
						👥 Play with a friend
					</button>
				)}
				<button onClick={onExit}>{net?.guest ? 'Leave your friend’s game' : <>Save &amp; back to campaign</>}</button>
			</div>
			<label className="check">
				<input type="checkbox" checked={coachOn} onChange={(e) => setCoachOn(e.target.checked)} /> Coach (explains each step, makes a good move glow)
			</label>
			<label className="check">
				<input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} /> Show card tools open (manual fixes)
			</label>
			<p className="sub keys">
				Keyboard: <kbd>Enter</kbd> main button · <kbd>Esc</kbd> close · <kbd>U</kbd> or <kbd>⌘/Ctrl Z</kbd> undo · <kbd>L</kbd> log · <kbd>1</kbd>–<kbd>4</kbd> switch Ranger
			</p>
			<h4>
				{R.name} <small>(tap a Ranger's area to switch)</small>
			</h4>
			<div className="stepper">
				<span>Amount</span>
				<button onClick={() => setN(Math.max(1, n - 1))}>−</button>
				<b>{n}</b>
				<button onClick={() => setN(n + 1)}>+</button>
			</div>
			<div className="btns">
				<button onClick={() => op({ op: 'fatigue', ranger: me, n })}>Suffer {n} fatigue</button>
				<button onClick={() => op({ op: 'soothe', ranger: me, n })}>Soothe {n}</button>
				<button onClick={() => op({ op: 'injure', ranger: me, n: 1 })}>Suffer injury</button>
				<button onClick={() => op({ op: 'heal', ranger: me, n: 1 })}>Heal injury</button>
				<button onClick={() => op({ op: 'drawRanger', ranger: me, n })}>Draw {n} Ranger</button>
				<button onClick={() => op({ op: 'drawPath', ranger: me, n })}>Draw {n} path</button>
				<button onClick={() => op({ op: 'scoutPath', ranger: me, n })}>Scout {n} path</button>
				<button onClick={() => op({ op: 'scoutRanger', ranger: me, n })}>Scout {n} Ranger</button>
			</div>
			<div className="btns">
				{ASPECTS.map((a) => (
					<span key={a} className="tools">
						{a} <button onClick={() => op({ op: 'energy', ranger: me, aspect: a, delta: -1 })}>−</button>
						<b>{R.energy[a]}</b>
						<button onClick={() => op({ op: 'energy', ranger: me, aspect: a, delta: 1 })}>+</button>
					</span>
				))}
			</div>
			<h4>Campaign</h4>
			<div className="row-input">
				<select value={mission} onChange={(e) => setMission(e.target.value)}>
					<option value="">Add a mission…</option>
					{missionChoices(g.packs ?? ['Core']).map((m) => (
						<option key={m.key} value={m.key}>
							{m.label}
						</option>
					))}
				</select>
				<button
					disabled={!mission}
					onClick={() => {
						hooks.addMission(missionPick(mission))
						setMission('')
					}}
				>
					Add
				</button>
			</div>
			<div className="row-input">
				<select value={reward} onChange={(e) => setReward(e.target.value)}>
					<option value="">Unlock a reward…</option>
					{rewards
						.filter((c) => !hooks.rewards.includes(c.id))
						.map((c) => (
							<option key={c.id} value={c.id}>
								{c.name}
							</option>
						))}
				</select>
				<button
					disabled={!reward}
					onClick={() => {
						hooks.unlockReward(reward)
						setReward('')
					}}
				>
					Unlock
				</button>
			</div>
			<div className="row-input">
				<input placeholder="Notable event" value={ev} onChange={(e) => setEv(e.target.value)} />
				<button
					disabled={!ev.trim()}
					onClick={() => {
						hooks.addEvent(ev.trim())
						setEv('')
					}}
				>
					Record
				</button>
			</div>
			<h4>End the day</h4>
			<div className="btns">
				<button
					onClick={() => {
							ask({
							title: 'End the day now?',
							text: 'A campaign guide entry, an ally in peril, or a completed mission can end the day.',
							answers: [{ label: 'End the day', run: () => dispatch({ t: 'endDay', reason: 'The campaign guide ended the day.' }) }],
						})
					}}
				>
					End the day now
				</button>
			</div>
		</Drawer>
	)
}

function Search({ show, g, me, dispatch, close }: { show: number; g: Game; me: number; dispatch: Dispatch; close: () => void }) {
	const [from, setFrom] = useState<'pathDeck' | 'pathDiscard' | 'collection' | 'rangerDeck' | 'rangerDiscard'>('pathDeck')
	const [set, setSet] = useState('Core:The Valley')
	const [place, setPlace] = useState<'play' | 'hand' | 'shuffle' | 'discard' | 'top' | 'along' | 'reach'>('play')
	const [q, setQ] = useState('')
	const R = g.rangers[me]
	const pool: string[] =
		from === 'pathDeck' ? g.pathDeck : from === 'pathDiscard' ? g.pathDiscard : from === 'rangerDeck' ? R.deck : from === 'rangerDiscard' ? R.discard : (SETS[set] ?? [])
	const ids = [...new Set(pool)].filter((id) => !q || (card(id).name + ' ' + (card(id).traits ?? '')).toLowerCase().includes(q.toLowerCase()))
	const sets = Object.keys(SETS).filter((k) => k.startsWith('Core:'))
	return (
		<Drawer title="Search for a card" show={show} close={close} body="">
			<h3>Search for a card</h3>
			<label className="field">
				Look in
				<select value={from} onChange={(e) => setFrom(e.target.value as typeof from)}>
					<option value="pathDeck">Path deck ({g.pathDeck.length})</option>
					<option value="pathDiscard">Path discard ({g.pathDiscard.length})</option>
					<option value="collection">A set in the collection</option>
					<option value="rangerDeck">{R.name}'s deck</option>
					<option value="rangerDiscard">{R.name}'s discard</option>
				</select>
			</label>
			{from === 'collection' && (
				<label className="field">
					Set
					<select value={set} onChange={(e) => setSet(e.target.value)}>
						{sets.map((s) => (
							<option key={s} value={s}>
								{s.slice(5)}
							</option>
						))}
					</select>
				</label>
			)}
			<label className="field">
				Then
				<select value={place} onChange={(e) => setPlace(e.target.value as typeof place)}>
					<option value="play">Put it into play (its usual area)</option>
					<option value="along">Put it along the way</option>
					<option value="reach">Put it within reach</option>
					<option value="hand">Add it to {R.name}'s hand</option>
					<option value="shuffle">Shuffle it into the path deck</option>
					<option value="top">Put it on top of the path deck</option>
					<option value="discard">Discard it</option>
				</select>
			</label>
			<input placeholder="Filter by name or trait (e.g. predator, human)" value={q} onChange={(e) => setQ(e.target.value)} />
			<ul className="search">
				{ids.map((id) => (
					<li key={id}>
						<img src={cardImg(id)} alt="" loading="lazy" />
						<span>
							<b>{card(id).name}</b>
							<small>{card(id).traits}</small>
						</span>
						<button
							onClick={() => {
								const e = dispatch({ t: 'manual', op: { op: 'search', from, id, ranger: me, place } })
								if (!e) close()
							}}
						>
							Choose
						</button>
					</li>
				))}
				{!ids.length && <li className="empty">No matching cards.</li>}
			</ul>
		</Drawer>
	)
}
