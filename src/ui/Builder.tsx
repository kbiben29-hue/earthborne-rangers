// Making a Ranger: the ready-made ones, and the builder, one choice per page (words and "Pick for me" in makeranger.ts).
import { useEffect, useRef, useState } from 'react'
import { ASPECTS, card, type Aspect } from '../data/data'
import { aspectCards, buildProblems, buildToRanger, emptyBuild, meetsAspect, PREBUILT_NAMES, prebuiltRanger, rangerSet, roles, withAspect, type Build, type CampaignRanger } from '../campaign/campaign'
import { HandCard } from './Card'
import { Choice } from './Choices'
import { ASPECT_WORDS, backgrounds, madeUp, MAKE_STEPS, needsConduit, outsideSets, pickForMe, READY_WORDS, SET_WORDS, specialties } from './makeranger'
import { useQuestion } from './popup'
import { useSwipeBack } from './swipe'

/** The four ready-made Rangers as cards to tap. */
export function ReadyMade({ name, pick }: { name: string; pick: (r: CampaignRanger) => void }) {
	return (
		<div className="choices ready-made">
			{Object.keys(READY_WORDS).map((k) => {
				const role = card(prebuiltRanger(k, '').role)
				return (
					<Choice
						key={k}
						face={{ id: role.id }}
						title={role.name}
						note={
							<>
								<small>{PREBUILT_NAMES[k]}</small>
								<span>{READY_WORDS[k]}</span>
							</>
						}
						onClick={() => pick(prebuiltRanger(k, name.trim() || role.name))}
					/>
				)
			})}
		</div>
	)
}

const GUIDE = 'earthborne.builder-guide'
const guideOn = () => {
	try {
		return localStorage.getItem(GUIDE) !== 'off'
	} catch {
		return true
	}
}

export function Builder({ done, cancel }: { done: (r: CampaignRanger) => void; cancel: () => void }) {
	const [b, setB] = useState<Build>(emptyBuild())
	const [sov, setSov] = useState(false)
	const [k, setK] = useState(0)
	const [guided, setGuided] = useState(guideOn)
	const { ask, node } = useQuestion()
	const go = (n: number) => {
		setK(n)
		scrollTo(0, 0)
	}
	const back = () => {
		if (k) return go(k - 1)
		if (!b.aspect) return cancel()
		ask({ title: 'Leave this Ranger?', text: 'The choices you made here are lost.', answers: [{ label: 'Leave', run: cancel }] })
	}
	const guide = () => {
		try {
			localStorage.setItem(GUIDE, guided ? 'off' : 'on')
		} catch {}
		setGuided(!guided)
	}
	return (
		<>
			{node}
			{/* a new page each step, so each one can be swiped back from */}
			<Page key={k} {...{ b, setB, sov, setSov, k, go, back, guided, guide }} done={() => done(buildToRanger(b))} />
		</>
	)
}

function Page({ b, setB, sov, setSov, k, go, back, guided, guide, done }: { b: Build; setB: (b: Build) => void; sov: boolean; setSov: (on: boolean) => void; k: number; go: (k: number) => void; back: () => void; guided: boolean; guide: () => void; done: () => void }) {
	const root = useRef<HTMLDivElement>(null)
	useSwipeBack(root, true, back)
	const step = MAKE_STEPS[k]
	const next = MAKE_STEPS[k + 1]
	const up = (p: Partial<Build>) => setB({ ...b, ...p })
	const asp = b.aspect ? card(b.aspect).aspects! : null
	const problems = buildProblems(b)
	const ready = madeUp(b, step.key)
	const canPick = !ready && (['personality', 'outside'].includes(step.key) || (step.key === 'background' && !!b.background) || (step.key === 'specialty' && !!b.specialty))
	const count = step.key === 'background' ? b.backgroundCards.length : step.key === 'specialty' ? b.specialtyCards.length : null
	const boxes = (on: boolean) => {
		setSov(on)
		// without the box, nothing from it can stay
		const ids = [b.aspect, b.role, b.outside, ...Object.values(b.personality), ...b.backgroundCards, ...b.specialtyCards].filter(Boolean) as string[]
		if (!on && (ids.some((id) => card(id).pack === 'SoV') || ![...backgrounds(false), null].includes(b.background) || ![...specialties(false), null].includes(b.specialty))) setB({ ...emptyBuild(), name: b.name })
	}
	return (
		<div className="screen builder" ref={root}>
			<div className="row-between">
				<h2>{step.title}</h2>
				<button className={`ghost tut-toggle light ${guided ? 'on' : ''}`} onClick={guide}>
					🎓 {guided ? 'Guide on' : 'Guide me'}
				</button>
			</div>
			<nav className="make-steps">
				{MAKE_STEPS.map((s, j) => (
					<button key={s.key} className={`${j === k ? 'here' : ''} ${madeUp(b, s.key) ? 'ticked' : ''}`} aria-label={s.title} aria-current={j === k ? 'step' : undefined} onClick={() => go(j)}>
						{madeUp(b, s.key) && j !== k ? '✓' : j + 1}
					</button>
				))}
			</nav>
			{guided && <p className="panel make-guide">{step.body}</p>}
			<p className="make-todo">
				👉 {step.todo}
				{step.key !== 'name' && <small> Hold a card to read it.</small>}
			</p>

			{step.key === 'aspect' && (
				<>
					{(ASPECTS as Aspect[]).map((a) => (
						<section key={a}>
							<h4>
								<span className={`asp-${a}`}>{ASPECT_WORDS[a].name}</span> <small>best at {ASPECT_WORDS[a].about}</small>
							</h4>
							<div className="pick-grid">
								{aspectCards(sov)
									.filter((c) => c.aspects![a] >= 3)
									.map((c) => (
										<HandCard key={c.id} id={c.id} selected={b.aspect === c.id} onClick={() => setB(withAspect(b, c.id))} />
									))}
							</div>
						</section>
					))}
					<label className="check">
						<input type="checkbox" checked={sov} onChange={(e) => boxes(e.target.checked)} /> Include Stewards of the Valley cards (an expansion)
					</label>
				</>
			)}

			{step.key === 'personality' &&
				(ASPECTS as Aspect[]).map((a) => (
					<section key={a}>
						<h4 className={`asp-${a}`}>{ASPECT_WORDS[a].name}</h4>
						<div className="pick-grid">
							{rangerSet('Personality', sov)
								.filter((c) => c.aspect === a)
								.map((c) => {
									const ok = !asp || meetsAspect(c, asp)
									return <HandCard key={c.id} id={c.id} selected={b.personality[a] === c.id} dim={!ok} note={ok ? undefined : `needs ${c.level} ${c.aspect}`} onClick={() => ok && up({ personality: { ...b.personality, [a]: c.id } })} />
								})}
						</div>
					</section>
				))}

			{step.key === 'background' && <FromSet sets={backgrounds(sov)} set={b.background} chosen={b.backgroundCards} asp={asp} sov={sov} pickSet={(s) => up({ background: s, backgroundCards: [], outside: b.outside && card(b.outside).set === s ? null : b.outside })} pick={(l) => up({ backgroundCards: l })} />}
			{step.key === 'specialty' && (
				<>
					<FromSet sets={specialties(sov)} set={b.specialty} chosen={b.specialtyCards} asp={asp} sov={sov} pickSet={(s) => up({ specialty: s, specialtyCards: [], role: null, outside: b.outside && card(b.outside).set === s ? null : b.outside })} pick={(l) => up({ specialtyCards: l })} />
					{b.specialty === 'Shaper' && (guided || needsConduit(b)) && <p className={needsConduit(b) ? 'warn' : 'sub'}>To play a manifestation you spend a token from a conduit, so take a card that says Conduit too. It can start each day in play.</p>}
				</>
			)}

			{step.key === 'role' &&
				(b.specialty ? (
					<div className="pick-grid roles">
						{roles(b.specialty, sov).map((c) => (
							<HandCard key={c.id} id={c.id} selected={b.role === c.id} onClick={() => up({ role: c.id })} />
						))}
					</div>
				) : (
					<p className="empty">Your role comes from your specialty: choose that first.</p>
				))}

			{step.key === 'outside' && (
				<>
					{needsConduit(b) && b.specialty !== 'Shaper' && <p className="warn">A manifestation can’t be played without a conduit, and your deck has none. You can still add it to tests for its symbols.</p>}
					{outsideSets(b, sov).map((x) => (
						<section key={x.set}>
							<h4>
								{x.set} {guided && <small>{SET_WORDS[x.set]}</small>}
							</h4>
							<div className="pick-grid">
								{x.cards.map((c) => (
									<HandCard key={c.id} id={c.id} selected={b.outside === c.id} onClick={() => up({ outside: c.id })} />
								))}
							</div>
						</section>
					))}
				</>
			)}

			{step.key === 'name' && (
				<>
					<div className="row-input">
						<input placeholder="Your Ranger’s name" maxLength={30} value={b.name} onChange={(e) => up({ name: e.target.value })} />
					</div>
					{problems.filter((p) => !/name\.$/.test(p)).length > 0 && (
						<ul className="problems">
							{problems.filter((p) => !/name\.$/.test(p)).map((p) => (
								<li key={p}>{p}</li>
							))}
						</ul>
					)}
					<div className="pick-grid">
						{[b.role, b.aspect].filter((id): id is string => !!id).map((id) => (
							<HandCard key={id} id={id} />
						))}
						{[...ASPECTS.map((a) => b.personality[a as Aspect]), ...b.backgroundCards, ...b.specialtyCards, b.outside].filter((id): id is string => !!id).map((id) => (
							<HandCard key={id} id={id} note="×2" />
						))}
					</div>
				</>
			)}

			<div className="btns sticky">
				{next ? (
					<button className="primary" disabled={!ready} onClick={() => go(k + 1)}>
						{!ready && count ? `${count} of 5 chosen` : `Next: ${next.short}`}
					</button>
				) : (
					<button className="primary" disabled={problems.length > 0} onClick={done}>
						Add this Ranger
					</button>
				)}
				{canPick && <button onClick={() => setB(pickForMe(b, step.key, sov))}>Pick for me</button>}
				<button onClick={back}>Back</button>
			</div>
		</div>
	)
}

/** A background or specialty: the sets as cards to tap, then the cards of the one chosen. */
function FromSet({ sets, set, chosen, asp, sov, pickSet, pick }: { sets: string[]; set: string | null; chosen: string[]; asp: Record<Aspect, number> | null; sov: boolean; pickSet: (s: string) => void; pick: (l: string[]) => void }) {
	const [changing, setChanging] = useState(false)
	useEffect(() => setChanging(false), [set])
	if (!set || changing)
		return (
			<div className="choices ready-made">
				{sets.map((s) => (
					<Choice key={s} face={{ id: rangerSet(s, sov)[0].id }} title={s} note={<span>{SET_WORDS[s]}</span>} className={s === set ? 'on' : ''} onClick={() => (s === set ? setChanging(false) : pickSet(s))} />
				))}
			</div>
		)
	const full = chosen.length === 5
	return (
		<>
			<div className="row-between">
				<h3>
					{set} <small>{full ? '5 of 5: tap one to take it out' : `${chosen.length} of 5`}</small>
				</h3>
				<button onClick={() => setChanging(true)}>Change</button>
			</div>
			<div className="pick-grid">
				{rangerSet(set, sov).map((c) => {
					const ok = !asp || meetsAspect(c, asp)
					const on = chosen.includes(c.id)
					return <HandCard key={c.id} id={c.id} selected={on} dim={!ok || (full && !on)} note={on ? '×2' : ok ? undefined : `needs ${c.level} ${c.aspect}`} onClick={() => (on ? pick(chosen.filter((x) => x !== c.id)) : ok && !full && pick([...chosen, c.id]))} />
				})}
			</div>
		</>
	)
}
