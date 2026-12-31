// Prompts where the cards themselves are the buttons: either/or questions, travelling, picking from a pile.
// (Choosing a card in play is done on the table itself: see `choosing` in Board.tsx.)
import { useState } from 'react'
import { card, CHALLENGE, TERRAINS } from '../data/data'
import { canTravel, nameOf, travelWays, type Way } from '../engine/engine'
import type { Game, Intent, Prompt } from '../engine/types'
import { cardImg, IconText, imgUrl } from './Card'

type Dispatch = (it: Intent) => string | null
/** A card face to put on a choice. */
interface Face {
	id: string
	side?: 'A' | 'B'
}

/** One choice: a card to tap, with what it does written under it. */
export function Choice({ face, img, land, title, note, camp, disabled, className = '', on, tut, onClick }: { face?: Face; img?: string; land?: boolean; title: string; note?: React.ReactNode; camp?: boolean; disabled?: boolean; className?: string; /** One that stays chosen until the prompt is confirmed. */ on?: boolean; /** What the lesson points at (`data-tut`). */ tut?: string; onClick: () => void }) {
	const src = img ?? cardImg(face!.id, face!.side)
	const wide = land ?? (!!face && card(face.id).type === 'Location')
	return (
		<button className={`choice ${wide ? 'land' : ''} ${camp ? 'camp' : ''} ${on ? 'on' : ''} ${className}`} aria-pressed={on} disabled={disabled} onClick={onClick} data-look={!img ? face!.id : undefined} data-tut={tut}>
			<span className="choice-pic">
				<img src={src} alt="" draggable={false} />
				{camp && <span className="choice-camp">⛺</span>}
			</span>
			<span className="choice-text">
				<b>
					<IconText text={title} />
				</b>
				{note}
			</span>
		</button>
	)
}

/** The faceup card in play, or in a hand, that a text names (the longest name wins). */
function cardNamed(g: Game, text: string): Face | undefined {
	const all: { name: string; face: Face }[] = [
		...Object.values(g.inst).filter((i) => !i.faceDown).map((i) => ({ name: nameOf(g, i.uid), face: { id: i.id, side: i.side } })),
		...g.rangers.flatMap((r) => r.hand.map((id) => ({ name: card(id).name, face: { id } }))),
	]
	const says = (name: string) => {
		const at = name ? text.indexOf(name) : -1
		return at >= 0 && !/\w/.test(text[at - 1] ?? '') && !/\w/.test(text[at + name.length] ?? '')
	}
	return all.filter((x) => says(x.name)).sort((a, b) => b.name.length - a.name.length)[0]?.face
}
/** The card a question is about: the one whose effect is being carried out. */
function askedBy(g: Game, title: string): Face | undefined {
	const i = g.jobs[0]?.src != null ? g.inst[g.jobs[0].src] : undefined
	return i && !i.faceDown ? { id: i.id, side: i.side } : cardNamed(g, title)
}
/** Answers no card stands for: they stay as words. */
const PLAIN = /^(yes|no|no thanks|ok|done|stop|stay|not now|play on|leave it|take (it|the injury)|let it (happen|resolve)|(scout )?\d+)$/i

export function Ask({ g, head, dispatch }: { g: Game; head: Extract<Prompt, { kind: 'ask' }>; dispatch: Dispatch }) {
	const labels = head.options?.length ? head.options : [head.yes ?? 'Yes', head.no ?? 'No']
	const about = askedBy(g, head.title)
	const answer = (k: number) => dispatch(head.options?.length ? { t: 'answer', yes: k === 0, pick: k } : { t: 'answer', yes: k === 0 })
	const all = labels.map((label, k) => {
		const beat = head.faces?.[k] ?? (head.cards && !head.cards[k] ? head.reveal : undefined)
		const img = beat != null ? imgUrl(`${CHALLENGE[beat].id}.jpg`) : undefined
		const face: Face | undefined = head.cards?.[k] ? { id: head.cards[k]! } : img || PLAIN.test(label.trim()) ? undefined : (cardNamed(g, label) ?? about)
		return { k, label, img, face }
	})
	const cards = all.filter((o) => o.img || o.face)
	const words = all.filter((o) => !o.img && !o.face)
	return (
		<div className="panel prompt">
			<h3>{head.title}</h3>
			{head.reveal != null && !head.cards && <img className="revealed" src={imgUrl(`${CHALLENGE[head.reveal].id}.jpg`)} alt="The challenge card you revealed" />}
			{!cards.length && head.reveal == null && about && <img className={`revealed ${card(about.id).type === 'Location' ? 'land' : ''}`} src={cardImg(about.id, about.side)} alt={card(about.id).name} data-look={about.id} />}
			{head.yes ? (
				<p>{head.text}</p>
			) : (
				<p>
					Is this true right now? <b>“{head.text}”</b>
				</p>
			)}
			{cards.length > 0 && (
				<div className="choices">
					{cards.map((o) => (
						<Choice key={o.k} face={o.face} img={o.img} title={o.label} camp={/make camp$/.test(o.label)} onClick={() => answer(o.k)} />
					))}
				</div>
			)}
			{words.length > 0 && (
				<div className="btns">
					{words.map((o) => (
						<button key={o.k} className={o.k === 0 ? 'primary' : ''} onClick={() => answer(o.k)}>
							<IconText text={o.label} />
						</button>
					))}
				</div>
			)}
		</div>
	)
}

export function PickHand({ g, head, dispatch }: { g: Game; head: Extract<Prompt, { kind: 'pickHand' }>; dispatch: Dispatch }) {
	const R = g.rangers[head.ranger]
	const pile = head.from === 'list' ? (head.cards ?? []) : head.from === 'hand' ? R.hand : R.discard
	return (
		<div className="panel prompt">
			<h3>{head.title}</h3>
			<p>{head.text}</p>
			<p className="sub">Tap the card you want. Hold a card to read it.</p>
			<div className="choices">
				{head.options.map((k) => (
					<Choice key={k} face={{ id: pile[k] }} title={card(pile[k]).name} onClick={() => dispatch({ t: 'pickHand', index: k })} />
				))}
			</div>
			{head.optional && (
				<div className="btns">
					<button onClick={() => dispatch({ t: 'pickHand', index: null })}>Skip</button>
				</div>
			)}
		</div>
	)
}

/** Tap the location to walk to, then its day or night card (travel, or travel and camp). `children` = the map. */
export function Travel({ g, dispatch, children }: { g: Game; dispatch: Dispatch; children?: React.ReactNode }) {
	const [to, setTo] = useState<Way | null>(null)
	const why = canTravel(g)
	const here = g.inst[g.location]
	const by = (l: Way) => `by ${TERRAINS[l.path] ?? l.path}`
	if (to && !why) {
		const go = (camp: boolean) => dispatch({ t: 'travel', to: to.to, camp, path: to.path })
		return (
			<div className="panel prompt">
				<h3>
					{card(to.to).name} <small>{by(to)}</small>
				</h3>
				<p>Travel there and play on, or make camp there and end the day?</p>
				<div className="choices">
					<Choice className="go-btn" face={{ id: to.to }} title="Travel" note={<small>The day goes on</small>} onClick={() => go(false)} />
					<Choice face={{ id: to.to }} camp title="Travel & camp" note={<small>The day ends there</small>} onClick={() => go(true)} />
				</div>
				<div className="btns">
					<button onClick={() => setTo(null)}>Back</button>
				</div>
			</div>
		)
	}
	return (
		<div className="panel prompt">
			<h3>Travel?</h3>
			{why ? <p className="warn">{why}</p> : <p>Tap the place to travel to, or stay at {card(here.id).name}.</p>}
			<div className="choices">
				<Choice className="stay-btn" face={{ id: here.id, side: here.side }} title="Stay here" note={<small>{card(here.id).name}</small>} onClick={() => dispatch({ t: 'stay' })} />
				{/* places a card adds can be many (Elevated Passage): the map's own paths first */}
				{!why &&
					travelWays(g).map((l) => (
						<Choice
							key={l.to + l.path + (l.via ?? '')}
							className="go-btn"
							face={{ id: l.to }}
							disabled={!!l.why}
							title={card(l.to).name}
							note={
								<small>
									{by(l)}
									{card(l.to).pivotal && ' ✦ pivotal'}
									{l.via && ` · ${l.via}`}
									{l.why && ` 🔒 ${l.path === 'river' ? 'needs a card for river paths' : l.why}`}
								</small>
							}
							onClick={() => setTo(l)}
						/>
					))}
			</div>
			{children}
		</div>
	)
}
