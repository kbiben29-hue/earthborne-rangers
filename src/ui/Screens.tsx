import { useEffect, useMemo, useState } from 'react'
import { GuideWindow, guidePack } from './guide'
import { Drawer, useQuestion } from './popup'
import { Spotlight, type SpotStep } from './spotlight'
import { ASPECTS, card, coreLocations, PATH_PACKS, placeFor, TERRAINS, type Aspect } from '../data/data'
import {
	aspectCards,
	BACKGROUNDS,
	buildProblems,
	buildToRanger,
	emptyBuild,
	EXPANSION_BACKGROUNDS,
	EXPANSION_SPECIALTIES,
	aspirationsOf,
	isExpert,
	personalReward,
	hasArcology,
	isUnder,
	underForDay,
	UNDER_WEATHER,
	meetsAspect,
	PREBUILT_NAMES,
	prebuiltRanger,
	rangerSet,
	readAtCamp,
	rewardCards,
	startChoices,
	startUnread,
	roles,
	SPECIALTIES,
	weatherOptions,
	weatherForDay,
	dailyWeather,
	withBox,
	entriesForDay,
	endingNow,
	endingsOf,
	storyTold,
	TRACKER_DAYS,
	WEATHER_MODES,
	type Build,
	type Ending,
	type Campaign,
	type CampaignRanger,
} from '../campaign/campaign'
import { missionChoices, missionPick, missionTitle, TODAY_ONLY } from '../engine/missions'
import { Choice } from './Choices'
import { cardImg, HandCard, RulesText } from './Card'
import { MapView } from './Board'
import { DeckBrowser } from './Decks'
import { JoinBox } from './Online'
import { canGoOn, chapterDue, chapterNo, chapterOf, CHAPTERS, learned, lessonAt, loadPlace, savePlace, stepCount, type Chapter } from './chapters'
import type { CampUI } from './lesson7'

// ------------------------------------------------------------------ home

export function Home({ campaigns, open, create, decks, remove, tutorial, join }: { campaigns: Campaign[]; join: (code: string) => void; open: (c: Campaign) => void; create: () => void; decks: () => void; remove: (c: Campaign) => void; tutorial: (chapter: Chapter, name: string) => void }) {
	const { ask, node } = useQuestion()
	const [{ done, name }] = useState(learned)
	const [tname, setTname] = useState(name)
	const practice = campaigns.find(canGoOn)
	const under = practice && chapterOf(practice.chapter)
	// part way through a chapter: go on with it. Otherwise the first one not done
	const midway = under && !done.includes(under.key)
	const due = chapterDue(done)
	const begin = (ch: Chapter) => tutorial(ch, tname.trim())
	const choose = (ch: Chapter) => {
		if (!practice || !midway) return begin(ch)
		ask({
			title: ch === under ? 'Start this chapter again?' : `Leave “${under.title}”?`,
			text: 'You are part way through a chapter. Starting one puts out a new table.',
			answers: [
				{ label: 'Go on where I was', run: () => open(practice) },
				{ label: ch === under ? 'Start again' : `Start “${ch.title}”`, run: () => begin(ch) },
			],
		})
	}
	return (
		<div className="screen home">
			{node}
			<header className="hero">
				<h1>
					Earthborne <span>Rangers</span>
				</h1>
				<p>Walk the Valley: the Lure of the Valley campaign, on your phone, tablet or computer.</p>
			</header>
			<div className="panel learn">
				<h3>New to Earthborne Rangers?</h3>
				<p>Learn by playing, in short chapters. Each one points at part of the table, explains it in plain words and lets you make the move yourself. Turn it off any time with the 🎓 button.</p>
				{!midway && (
					<div className="row-input">
						<input placeholder="Your Ranger’s name" value={tname} onChange={(e) => setTname(e.target.value)} />
					</div>
				)}
				<div className="learn-go">
					{midway ? (
						<button className="primary big" onClick={() => open(practice!)}>
							Continue the tutorial
						</button>
					) : (
						due && (
							<button className="primary big" onClick={() => begin(due)}>
								{done.length ? `Next: ${due.title}` : 'Start the tutorial'}
							</button>
						)
					)}
					{practice && !midway && (
						<button className="big" onClick={() => open(practice)}>
							Keep playing the practice day
						</button>
					)}
				</div>
				<ol className="chapters">
					{CHAPTERS.map((ch, k) => {
						const ticked = done.includes(ch.key)
						return (
							<li key={ch.key}>
								<button className={ticked ? 'ticked' : ''} onClick={() => choose(ch)}>
									<span className="num">{ticked ? '✓' : k + 1}</span>
									<span>
										<b>{ch.title}</b>
										<small>{ch.about}</small>
									</span>
									<em>{midway && ch === under ? 'Part way' : ticked ? 'Play again' : ''}</em>
								</button>
							</li>
						)
					})}
				</ol>
			</div>
			<div className="cards-list">
				{campaigns.filter((c) => !c.tutorial).map((c) => (
					<div key={c.id} className="campaign-card">
						<div>
							<b>{c.name}</b>
							<small>
								Day {c.day} · {card(c.location).name} · {c.rangers.map((r) => r.name).join(', ')}
								{!c.game && endingsOf(c).includes('story') ? ' · story finished' : ''}
								{c.game && !c.game.ended ? ' · day in progress' : c.game ? ' · day to record' : ''}
							</small>
						</div>
						<span className="btns">
							<button className="primary" onClick={() => open(c)}>
								Continue
							</button>
							<button
								onClick={() => {
									ask({ title: `Delete “${c.name}”?`, text: 'This can’t be undone.', answers: [{ label: 'Delete', run: () => remove(c) }] })
								}}
							>
								Delete
							</button>
						</span>
					</div>
				))}
			</div>
			<button className="primary big" onClick={create}>
				New campaign
			</button>{' '}
			<button className="big" onClick={decks}>
				Community decks
			</button>
			<JoinBox join={join} />
			<p className="fine">
				A fan project with no official standing. You need the Earthborne Rangers core box: the game shows you when to read campaign guide entries. Card data and pictures from the
				DragnCards Earthborne plugin and RangersDB. Earthborne Rangers is © Earthborne Games.
			</p>
		</div>
	)
}

// ------------------------------------------------------------------ new campaign

/** The step Back goes to: the previous explanation, skipping steps you have already done. */
function prevStep(steps: { next?: boolean; done?: boolean; target: string | null }[], k: number): number {
	for (let j = Math.min(k, steps.length) - 1; j >= 0; j--) if (steps[j].next && !steps[j].done && (!steps[j].target || document.querySelector(steps[j].target!))) return j
	return -1
}

export function NewCampaign({ done, cancel, guideFirst = false, start = [] }: { done: (name: string, rangers: CampaignRanger[], expansions: string[], guided: boolean, story?: string) => void; cancel: () => void; guideFirst?: boolean; /** Rangers already chosen (from the community decks). */ start?: CampaignRanger[] }) {
	const [name, setName] = useState('Lure of the Valley')
	const [guided, setGuided] = useState(guideFirst)
	const [gk, setGk] = useState(0)
	const [exp, setExp] = useState<string[]>([])
	const [story, setStory] = useState<string | undefined>()
	const pickStory = (s?: string) => {
		setStory(s)
		// keep a name the player typed
		if (name === 'Lure of the Valley' || name === 'Legacy of the Ancestors') setName(s ? 'Legacy of the Ancestors' : 'Lure of the Valley')
		if (s) setExp([...new Set([...exp, s])])
	}
	const [rangers, setRangers] = useState<CampaignRanger[]>(start)
	const [building, setBuilding] = useState(false)
	const [browsing, setBrowsing] = useState(false)
	// back from the community decks: show the Rangers just added
	const toRangers = () => requestAnimationFrame(() => document.querySelector('[data-guide="rangers"]')?.scrollIntoView({ block: 'center' }))
	useEffect(() => {
		if (start.length) toRangers()
	}, [])
	const [pre, setPre] = useState('UndauntedSeeker')
	const [pname, setPname] = useState('')
	// the setup guide for new players
	const steps: (SpotStep & { done?: boolean })[] = [
		{ title: 'Starting a campaign', body: 'A campaign is one long story told over 30 in-game days. Each time you play, you play one day. This guide walks you through setting it up. (You can stop it any time.)', target: null, next: true },
		{ title: 'Give it a name', body: 'Any name you like, so you can find it later. “Lure of the Valley” is the name of the story in the core box.', target: '[data-guide="name"]', next: true },
		{ title: 'Expansions', body: 'Only tick boxes for expansion boxes you actually own and want to use. Not sure? Leave them all empty — the core box has everything you need.', target: '[data-guide="expansions"]', next: true },
		{ title: 'Your Rangers', body: 'Each player has their own Ranger (a character with their own deck of cards). You can play 1 to 4 Rangers; playing two yourself is a nice way to learn. Rangers you add show up here.', target: '[data-guide="rangers"]', next: true },
		{
			title: 'Pick a ready-made Ranger',
			body: 'Easiest start: choose one of the four ready-made Rangers from the list (the starter decks suggested in the rulebook), type a name for them, and tap Add. You can build your own later, once you know the cards.',
			target: '[data-guide="prebuilt"]',
			todo: 'Choose a Ranger, type a name, tap Add',
			done: rangers.length > 0,
		},
		{ title: 'More Rangers?', body: 'Add more Rangers the same way if you are playing with friends (or want to play two yourself). When you are ready, go on.', target: '[data-guide="prebuilt"]', next: true },
		{ title: 'Start!', body: 'Tap “Start the campaign”. Next you’ll set up day 1 — the guide will help with that too.', target: '[data-guide="start"]', todo: 'Tap “Start the campaign”' },
	]
	const gs = steps[Math.min(gk, steps.length - 1)]
	useEffect(() => {
		if (guided && gs.done) setGk(gk + 1)
	})
	if (browsing)
		return (
			<DeckBrowser
				room={4 - rangers.length}
				have={rangers.length}
				back={() => (setBrowsing(false), toRangers())}
				add={(r) => {
					setRangers([...rangers, ...r].slice(0, 4))
					setBrowsing(false)
					toRangers()
				}}
			/>
		)
	if (building)
		return (
			<Builder
				done={(r) => {
					setRangers([...rangers, r])
					setBuilding(false)
				}}
				cancel={() => setBuilding(false)}
			/>
		)
	return (
		<div className="screen">
			{guided && gk < steps.length && <Spotlight step={gs} index={gk} total={steps.length} label="Setup guide" onNext={() => setGk(gk + 1)} onBack={prevStep(steps, gk) >= 0 ? () => setGk(prevStep(steps, gk)) : undefined} onSkip={() => setGuided(false)} />}
			<div className="row-between">
				<h2>New campaign</h2>
				<button className={`ghost tut-toggle light ${guided ? 'on' : ''}`} onClick={() => setGuided(!guided)}>
					🎓 {guided ? 'Guide on' : 'Guide me'}
				</button>
			</div>
			<label className="field" data-guide="name">
				Campaign name
				<input value={name} onChange={(e) => setName(e.target.value)} />
			</label>
			<div className="panel" data-guide="story">
				<h4>Which story?</h4>
				<label className="check">
					<input type="radio" name="story" checked={!story} onChange={() => pickStory()} /> Lure of the Valley (the core box)
				</label>
				<label className="check">
					<input type="radio" name="story" checked={story === 'LoA'} onChange={() => pickStory('LoA')} /> Legacy of the Ancestors (down into the arcology)
				</label>
				<p className="sub">Legacy of the Ancestors follows on from Lure of the Valley. You can start it with new Rangers too.</p>
			</div>
			<div className="panel" data-guide="expansions">
				<h4>Expansions</h4>
				{PATH_PACKS.map((p) => (
					<label className="check" key={p.code}>
						<input type="checkbox" checked={exp.includes(p.code)} disabled={p.code === story} onChange={(e) => setExp(e.target.checked ? [...exp, p.code] : exp.filter((x) => x !== p.code))} /> {p.name}
					</label>
				))}
				<p className="sub">
					Spire in Bloom and Shadow of the Storm add their locations, path cards, missions and weather to the Valley. Legacy of the Ancestors opens the arcology under it: go down through the Arcology Threshold in Spire or an Arcology Sinkhole. Moments on the Path and Moments in the Valley shuffle one path moment per Ranger into the path deck at every location. You can change this later on the campaign page.
				</p>
			</div>
			<h3 data-guide="rangers">Rangers ({rangers.length}/4)</h3>
			<ul className="rangers-list">
				{rangers.map((r, k) => (
					<li key={k}>
						<img src={cardImg(r.role)} alt="" data-look={r.role} />
						<b>{r.name}</b> <small>{card(r.role).name}</small>
						<button onClick={() => setRangers(rangers.filter((_, j) => j !== k))}>Remove</button>
					</li>
				))}
			</ul>
			{rangers.length < 4 && (
				<div className="panel" data-guide="prebuilt">
					<h4>Add a ready-made Ranger</h4>
					<div className="row-input">
						<select value={pre} onChange={(e) => setPre(e.target.value)}>
							{Object.entries(PREBUILT_NAMES).map(([k, v]) => (
								<option key={k} value={k}>
									{k.replace(/([a-z])([A-Z])/g, '$1 $2')} ({v})
								</option>
							))}
						</select>
						<input placeholder="Name" value={pname} onChange={(e) => setPname(e.target.value)} />
						<button
							onClick={() => {
								setRangers([...rangers, prebuiltRanger(pre, pname.trim() || `Ranger ${rangers.length + 1}`)])
								setPname('')
							}}
						>
							Add
						</button>
					</div>
					<p className="sub">The four starter Rangers suggested in the core box, one per specialty.</p>
					<div className="btns">
						<button onClick={() => (setBrowsing(true), scrollTo(0, 0))}>Pick a community deck</button>
						<button onClick={() => setBuilding(true)}>Build your own Ranger</button>
					</div>
				</div>
			)}
			<div className="btns" data-guide="start">
				<button className="primary" disabled={!rangers.length} onClick={() => done(name.trim() || 'Campaign', rangers, exp, guided, story)}>
					Start the campaign
				</button>
				<button onClick={cancel}>Back</button>
			</div>
		</div>
	)
}

// ------------------------------------------------------------------ builder

export function Builder({ done, cancel }: { done: (r: CampaignRanger) => void; cancel: () => void }) {
	const [b, setB] = useState<Build>(emptyBuild())
	const [sov, setSov] = useState(false)
	const [lookAt, setLookAt] = useState<{ id: string } | null>(null)
	const look = lookAt?.id ?? null
	const setLook = (id: string | null) => setLookAt(id ? { id } : null)
	const up = (p: Partial<Build>) => setB({ ...b, ...p })
	const asp = b.aspect ? card(b.aspect).aspects! : null
	const problems = buildProblems(b)
	const bgs = [...BACKGROUNDS, ...(sov ? EXPANSION_BACKGROUNDS : [])]
	const specs = [...SPECIALTIES, ...(sov ? EXPANSION_SPECIALTIES : [])]
	const personality = useMemo(() => rangerSet('Personality', sov), [sov])
	const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : list.length < 5 ? [...list, id] : list)
	const pickList = (set: string, chosen: string[], key: 'backgroundCards' | 'specialtyCards') => (
		<div className="pick-grid">
			{rangerSet(set, sov).map((c) => {
				const ok = !asp || meetsAspect(c, asp)
				return (
					<div key={c.id} className="pick">
						<HandCard id={c.id} selected={chosen.includes(c.id)} dim={!ok} note={chosen.includes(c.id) ? '×2' : !ok ? `needs ${c.aspect} ${c.level}` : undefined} onClick={() => ok && up({ [key]: toggle(chosen, c.id) } as Partial<Build>)} />
						<button className="link" onClick={() => setLook(c.id)}>
							read
						</button>
					</div>
				)
			})}
		</div>
	)
	const outsideOptions = [...bgs.filter((s) => s !== b.background), ...specs.filter((s) => s !== b.specialty)].flatMap((s) => rangerSet(s, sov)).filter((c) => !isExpert(c) && (!asp || meetsAspect(c, asp)))
	return (
		<div className="screen builder">
			<h2>Create your Ranger</h2>
			<label className="check">
				<input type="checkbox" checked={sov} onChange={(e) => setSov(e.target.checked)} /> Include Stewards of the Valley cards
			</label>
			<label className="field">
				Name
				<input value={b.name} onChange={(e) => up({ name: e.target.value })} />
			</label>

			<h3>1. Aspects</h3>
			<div className="pick-grid aspects">
				{aspectCards(sov).map((c) => (
					<button key={c.id} className={`aspect-pick ${b.aspect === c.id ? 'selected' : ''}`} onClick={() => up({ aspect: c.id })}>
						{ASPECTS.map((a) => (
							<span key={a} className={`asp-${a}`}>
								{a} {c.aspects![a]}
							</span>
						))}
					</button>
				))}
			</div>

			<h3>2. Personality (one of each aspect, 2 copies each)</h3>
			{(ASPECTS as Aspect[]).map((a) => (
				<div key={a}>
					<h4 className={`asp-${a}`}>{a}</h4>
					<div className="pick-grid">
						{personality
							.filter((c) => c.aspect === a)
							.map((c) => (
								<div key={c.id} className="pick">
									<HandCard id={c.id} selected={b.personality[a] === c.id} onClick={() => up({ personality: { ...b.personality, [a]: c.id } })} />
									<button className="link" onClick={() => setLook(c.id)}>
										read
									</button>
								</div>
							))}
					</div>
				</div>
			))}

			<h3>3. Background (5 cards)</h3>
			<div className="btns">
				{bgs.map((s) => (
					<button key={s} className={b.background === s ? 'on' : ''} onClick={() => up({ background: s, backgroundCards: [], outside: null })}>
						{s}
					</button>
				))}
			</div>
			{b.background && pickList(b.background, b.backgroundCards, 'backgroundCards')}

			<h3>4. Specialty (5 cards) and role</h3>
			<div className="btns">
				{specs.map((s) => (
					<button key={s} className={b.specialty === s ? 'on' : ''} onClick={() => up({ specialty: s, specialtyCards: [], role: null, outside: null })}>
						{s}
					</button>
				))}
			</div>
			{b.specialty && (
				<>
					<div className="pick-grid">
						{roles(b.specialty, sov).map((c) => (
							<div key={c.id} className="pick">
								<HandCard id={c.id} selected={b.role === c.id} note={b.role === c.id ? 'role' : undefined} onClick={() => up({ role: c.id })} />
								<button className="link" onClick={() => setLook(c.id)}>
									read
								</button>
							</div>
						))}
					</div>
					{pickList(b.specialty, b.specialtyCards, 'specialtyCards')}
				</>
			)}

			<h3>5. Outside interest (1 card from another background or specialty, not Expert)</h3>
			<select value={b.outside ?? ''} onChange={(e) => up({ outside: e.target.value || null })}>
				<option value="">Choose…</option>
				{outsideOptions.map((c) => (
					<option key={c.id} value={c.id}>
						{c.name} ({c.set}
						{c.aspect ? `, ${c.aspect} ${c.level}` : ''})
					</option>
				))}
			</select>

			{problems.length > 0 && (
				<ul className="problems">
					{problems.slice(0, 6).map((p) => (
						<li key={p}>{p}</li>
					))}
				</ul>
			)}
			<div className="btns sticky">
				<button className="primary" disabled={problems.length > 0} onClick={() => done(buildToRanger(b))}>
					Add this Ranger
				</button>
				<button onClick={cancel}>Back</button>
			</div>
			{look && (
				<Drawer title={card(look).name} show={lookAt} close={() => setLook(null)} body="">
					<img className="big" src={cardImg(look)} alt="" />
					<h3>{card(look).name}</h3>
					<RulesText text={card(look).text} />
				</Drawer>
			)}
		</div>
	)
}

// ------------------------------------------------------------------ campaign tracker

const WEATHER_GLYPH: Record<string, string> = { '01373': '☀', '01374': '☂', '01375': '≋', '04005': '✿' }

/** "Write entry X above day Y" (the campaign guide asks for this). */
function DayEntries({ c, set }: { c: Campaign; set: (p: Partial<Campaign>) => void }) {
	const [day, setDay] = useState(String(c.day + 1))
	const [entry, setEntry] = useState('')
	const all = Object.entries(c.dayEntries ?? {}).filter(([d, l]) => Number(d) >= c.day && l.length)
	return (
		<details className="day-entries">
			<summary>The guide says to write an entry above a day?</summary>
			<div className="row-input">
				<input inputMode="decimal" placeholder="Entry" value={entry} onChange={(e) => setEntry(e.target.value)} style={{ width: '6em' }} />
				<span>above day</span>
				<input inputMode="numeric" value={day} onChange={(e) => setDay(e.target.value)} style={{ width: '4em' }} />
				<button
					disabled={!entry.trim() || !(Number(day) >= 1)}
					onClick={() => {
						const d = Number(day)
						set({ dayEntries: { ...(c.dayEntries ?? {}), [d]: [...new Set([...(c.dayEntries?.[d] ?? []), entry.trim()])] } })
						setEntry('')
					}}
				>
					Write it
				</button>
			</div>
			{all.length > 0 && (
				<ul>
					{all.map(([d, l]) => (
						<li key={d}>
							Day {d}: {l.join(', ')}{' '}
							<button className="link" onClick={() => set({ dayEntries: { ...c.dayEntries, [d]: [] } })}>
								remove
							</button>
						</li>
					))}
				</ul>
			)}
		</details>
	)
}

/** The end of the campaign: how the story came out and what the Rangers did, then the two cards to tap. */
function CampaignEnd({ c, ending, goOn, back }: { c: Campaign; ending: Ending; goOn: () => void; back: () => void }) {
	const all = endingsOf(c)
	const told = all.includes('story')
	const left = TRACKER_DAYS - c.day + 1
	const days = c.history.length ? c.day - 1 : 0
	const places = new Set(c.history.map((h) => h.summary.match(/\(([^()]*)\)$/)?.[1]).filter(Boolean)).size
	const done = c.events.filter((e) => e.startsWith('Completed: ')).length
	const notes = c.events.filter((e) => !e.startsWith('Completed: '))
	const title = ending === 'secrets' ? 'Every secret found' : ending === 'story' ? 'Your story is told' : told ? 'The last day is over' : 'The 30 days are over'
	const body =
		ending === 'secrets'
			? 'You finished the story, and everything there was to find after it.'
			: ending === 'story'
				? left > 0
					? `The main story is finished, with ${left} day${left > 1 ? 's' : ''} left on the tracker. You can stop here, or go on ranging and look for the secrets on your last mission card.`
					: 'The main story is finished, and so are the tracker’s 30 days.'
				: told
					? 'The main story is finished, and the tracker’s 30 days are used up.'
					: 'The tracker’s days are used up before the main story was finished. You can stop here, or play on to finish it: days 31–45 have their own weather.'
	const story = storyTold(c)
	return (
		<div className="screen campaign ending">
			<header className="hero">
				<h1>{title}</h1>
				<p>{c.name}: {c.rangers.map((r) => r.name).join(', ')}</p>
			</header>
			<div className="panel">
				<p>{body}</p>
				<div className="choices">
					<Choice className="go-btn" face={{ id: placeFor(c.location, c.expansions) }} title="Go on ranging" note={<small>Day {c.day}, from {card(c.location).name}</small>} onClick={goOn} />
					<Choice face={{ id: c.rangers[0].role }} title="End the campaign here" note={<small>It stays in your list</small>} onClick={back} />
				</div>
			</div>
			{story.length > 0 && (
				<div className="panel">
					<h3>What became of the Valley</h3>
					{story.map((s) => (
						<p className="ending-story" key={s.card}>
							<img src={cardImg(s.card)} alt="" data-look={s.card} />
							{s.says}
						</p>
					))}
				</div>
			)}
			<div className="panel">
				<h3>Your time as Rangers</h3>
				<p>
					{days} day{days === 1 ? '' : 's'} · {places} place{places === 1 ? '' : 's'} where a day ended · {done} mission{done === 1 ? '' : 's'} completed · {c.rewards.length} reward{c.rewards.length === 1 ? '' : 's'}
				</p>
				{c.rewards.length > 0 && (
					<div className="ending-cards">
						{c.rewards.map((id) => (
							<img key={id} src={cardImg(id)} alt={card(id).name} data-look={id} />
						))}
					</div>
				)}
				{notes.length > 0 && (
					<ul>
						{notes.map((e, k) => (
							<li key={k}>{e}</li>
						))}
					</ul>
				)}
			</div>
		</div>
	)
}

export function CampaignView(props: Parameters<typeof CampaignPage>[0]) {
	const { c, update, back } = props
	const ending = endingNow(c)
	// (in braces: newer browsers give scrollTo a value, which React would take for a clean-up)
	useEffect(() => {
		scrollTo(0, 0)
	}, [ending])
	return ending ? <CampaignEnd c={c} ending={ending} back={back} goOn={() => update({ ...c, endings: endingsOf(c) })} /> : <CampaignPage {...props} />
}
/** The part of a tutorial chapter that happens on the campaign page (`Chapter.camp`), before the day starts. */
function CampLesson({ c, ui, k, setK }: { c: Campaign; ui: CampUI; k: number; setK: (n: number) => void }) {
	const chapter = chapterOf(c.chapter)
	const steps = chapter.camp!.steps
	const at = lessonAt(steps, c, k, ui)
	useEffect(() => {
		if (at !== k) setK(at)
	}, [at, k])
	const s = steps[at]
	if (!s || ui.reading) return null
	// Back: the last explanation that still makes sense
	let back = at - 1
	while (back >= 0 && !(steps[back].next && !steps[back].skip?.(c) && !steps[back].back?.(c, ui))) back--
	return (
		<Spotlight
			step={{ title: s.title, body: typeof s.body === 'string' ? s.body : s.body(c), todo: s.todo, next: s.next, target: s.target?.(c) ?? null }}
			index={at}
			total={stepCount(chapter)}
			label={`Chapter ${chapterNo(chapter)}`}
			skip="Skip lesson"
			onNext={() => setK(at + 1)}
			onBack={back >= 0 ? () => setK(back) : undefined}
			onSkip={() => setK(steps.length)}
		/>
	)
}
function CampaignPage({ c, update, startDay, resume, back, invite, online }: { c: Campaign; /** Opens the invite window. */ invite: () => void; /** Playing with a friend: how that's going. */ online: string | false; update: (c: Campaign) => void; startDay: (c: Campaign) => void; resume: () => void; back: () => void }) {
	const [ev, setEv] = useState('')
	const [mission, setMission] = useState('')
	const [reward, setReward] = useState('')
	const [entry, setEntry] = useState('')
	const [guideAt, setGuideAt] = useState<{ entry: string } | null>(null)
	const guide = guideAt?.entry ?? null
	const setGuide = (entry: string | null) => setGuideAt(entry ? { entry } : null)
	const [swap, setSwap] = useState<number | null>(null)
	const set = (p: Partial<Campaign>) => update({ ...c, ...p })
	const locs = coreLocations(['Core', ...(c.expansions ?? [])])
	// (a day that ended stays here until it's recorded, or its results would be lost)
	const inProgress = !!c.game
	const underNow = c.under ?? underForDay(c.day)
	// setup guide for day 1
	const [gk, setGk] = useState(0)
	const [opened, setOpened] = useState(false)
	// the parts of the page that fold open
	const [open, setOpen] = useState<string[]>([])
	const fold = (key: string) => ({
		'data-guide': key,
		open: open.includes(key),
		onToggle: (e: React.SyntheticEvent<HTMLDetailsElement>) => {
			const on = e.currentTarget.open
			setOpen((l) => (l.includes(key) === on ? l : on ? [...l, key] : l.filter((x) => x !== key)))
		},
	})
	// a tutorial chapter that starts here
	const camp = c.tutorial ? chapterOf(c.chapter).camp?.steps : undefined
	const [lk, setLkRaw] = useState(() => (camp ? loadPlace(camp) : 0))
	const setLk = (n: number) => {
		setLkRaw(n)
		savePlace(camp!, n)
	}
	const [out, setOut] = useState(false)
	const firstDay = c.day === 1 && c.history.length === 0 && !inProgress
	const guiding = !!c.guided && firstDay
	const fresh = startUnread(c)
	const steps: (SpotStep & { done?: boolean })[] = [
		{ title: 'Your campaign page', body: 'This page is your campaign tracker. Between play sessions you come back here to set up the next day. The guide will walk you through day 1.', target: null, next: true },
		{ title: '30 days', body: 'The story lasts 30 days. Each time you play, you play one day, and it is marked off here. Some days have events (on the printed tracker in your box) — the guide will tell you when that matters.', target: '[data-guide="days"]', next: true },
		{
			title: 'Read entry 1 first',
			body: 'The story starts in the campaign guide. Entry 1 introduces the Valley, tells you where you start and gives you your first mission. Tap “Open entry 1”, read it, then close the window.',
			target: '[data-guide="entry1"]',
			todo: 'Open entry 1, read it, close it',
			done: opened && !guide,
		},
		{
			title: 'Your first mission',
			body: c.story === 'LoA' ? 'Tap the card to take the mission from entry 1. Missions are your goals; they sit next to the location while you play.' : 'Entry 1 ends with a choice: tap the card for what you do. The game writes it down and adds your first mission, Biscuit Delivery. Missions are your goals; they sit next to the location while you play.',
			target: '[data-guide="entry1"]',
			todo: 'Tap a card',
			done: c.missions.length > 0,
		},
		{ title: 'Where you are', body: 'Your Rangers start the campaign at Lone Tree Station, the Rangers’ home. After each day the game remembers where you ended up and fills this in.', target: '[data-guide="location"]', next: true },
		{ title: 'The terrain', body: 'The kind of path you took to get here (woods, grassland…). It decides which wild cards you meet. For day 1 leave it as it is.', target: '[data-guide="terrain"]', next: true },
		{ title: 'The weather', body: 'The printed campaign tracker in your box lists the weather for each day (the little symbols under the day numbers). The game picks it for you each day; change it here only if a card or the guide says so.', target: '[data-guide="weather"]', next: true },
		{ title: 'The lead Ranger', body: 'The lead Ranger takes the first turn each round and follows any card text that says “Lead Ranger”. With one Ranger, that is you.', target: '[data-guide="lead"]', next: true },
		{ title: 'Ready!', body: 'Tap “Start day 1”. The game shuffles and deals everything. On day 1 a coach will suggest good moves while you play (turn it off with the 🎓 button).', target: '[data-guide="start"]', todo: 'Tap “Start day 1”' },
	]
	const gs = steps[Math.min(gk, steps.length - 1)]
	useEffect(() => {
		if (guiding && gs.done && gk < steps.length) setGk(gk + 1)
	})
	useEffect(() => {
		if (guide) setOpened(true)
	}, [guide])
	return (
		<div className={`screen campaign ${camp && lk < camp.length ? 'learning' : ''}`}>
			{guide && <GuideWindow at={guideAt} entry={guide} pack={guidePack(undefined, c.story)} onClose={() => setGuide(null)} rewards={c.rewards} onUnlock={(id) => set({ rewards: [...new Set([...c.rewards, id])] })} />}
			{camp && !inProgress && <CampLesson c={c} k={lk} setK={setLk} ui={{ open, deck: swap === 0, out, reading: !!guide, read: opened }} />}
			{guiding && gk < steps.length && !guide && <Spotlight step={gs} index={gk} total={steps.length} label="Setup guide" onNext={() => setGk(gk + 1)} onBack={prevStep(steps, gk) >= 0 ? () => setGk(prevStep(steps, gk)) : undefined} onSkip={() => set({ guided: false })} />}
			<div className="row-between">
				<button onClick={back}>← Campaigns</button>
				<h2>{c.name}</h2>
				{camp && !inProgress && (
					<button className={`ghost tut-toggle light ${lk < camp.length ? 'on' : ''}`} onClick={() => setLk(lk < camp.length ? camp.length : 0)}>
						🎓 {lk < camp.length ? 'Lesson on' : 'Teach me'}
					</button>
				)}
				{firstDay && !c.tutorial && (
					<button className={`ghost tut-toggle light ${c.guided ? 'on' : ''}`} onClick={() => set({ guided: !c.guided })}>
						🎓 {c.guided ? 'Guide on' : 'Guide me'}
					</button>
				)}
			</div>
			{!c.tutorial && (
				<button className={`friend-bar ${online ? 'on' : ''}`} onClick={invite}>
					👥 {online || 'Play with a friend'}
				</button>
			)}
			<div className="tracker" data-guide="days">
				<div className="days">
					{Array.from({ length: c.day > 30 ? 45 : 30 }, (_, k) => {
						const w = dailyWeather(c, k + 1)
						return (
							<span key={k} className={`day ${k + 1 < c.day ? 'past' : k + 1 === c.day ? 'now' : ''}`} title={`Day ${k + 1}: ${card(w).name}${entriesForDay(c, k + 1).length ? ` · read entry ${entriesForDay(c, k + 1).join(', ')}` : ''}`}>
								{k + 1}
								<i className="wx">
									{WEATHER_GLYPH[w] ?? ''}
									{entriesForDay(c, k + 1).length > 0 && k + 1 > 1 ? '📖' : ''}
								</i>
							</span>
						)
					})}
				</div>
				{c.day > 30 && <p className="warn">The tracker’s 30 days are over. If your story isn’t finished, you can keep going: days 31–45 follow the extended tracker’s weather.</p>}
			</div>

			{inProgress ? (
				<div className="panel">
					<h3>{c.game?.ended ? `Day ${c.day} is over: record it before you go on` : `Day ${c.day} is in progress`}</h3>
					<button className="primary big" onClick={resume}>
						{c.game?.ended ? 'Finish the day' : 'Back to the day'}
					</button>
				</div>
			) : (
				<div className="panel">
					<h3>Set up day {c.day}</h3>
					{c.entries.length > 0 && c.day === 1 && c.history.length === 0 && (
						<div className="guide-note" data-guide="entry1">
							📖 {fresh ? <>New campaign: read <b>entry 1</b> of the campaign guide first, then tap a card. The game adds your first mission and writes down what you chose.</> : <>Entry 1 is done: your first mission is in the list below.</>}{' '}
							<button className="link" onClick={() => setGuide('1')}>
								Open entry 1
							</button>
							{fresh && (
								<div className="choices">
									{startChoices(c).map((o, k) => (
										<Choice key={o.card} face={{ id: o.card }} title={o.label} onClick={() => update(readAtCamp(c, '1', k))} />
									))}
								</div>
							)}
						</div>
					)}
					{entriesForDay(c, c.day).length > 0 && !(c.day === 1 && c.history.length === 0) ? (
						<p className="guide-note">
							📖 Listed above day {c.day} on the tracker:{' '}
							{entriesForDay(c, c.day).map((e, k) => (
								<span key={e}>
									{k > 0 && ', '}
									<button className="link" onClick={() => setGuide(e)}>
										entry {e}
									</button>
								</span>
							))}
							{'. '}The game opens {entriesForDay(c, c.day).length > 1 ? 'them' : 'it'} for you when the day starts.
						</p>
					) : (
						<p className="sub">No campaign guide entries are listed above day {c.day}.</p>
					)}
					{!c.tutorial && <DayEntries c={c} set={set} />}
					<label className="field" data-guide="location">
						Current location
						<select disabled={c.tutorial} value={placeFor(c.location, c.expansions)} onChange={(e) => set({ location: e.target.value })}>
							{locs.map((l) => (
								<option key={l.id} value={l.id}>
									{l.name}
									{l.pack !== 'Core' ? ` (${l.pack})` : ''}
								</option>
							))}
						</select>
					</label>
					<label className="field" data-guide="terrain">
						Terrain you were travelling on
						<select disabled={c.tutorial} value={c.terrain} onChange={(e) => set({ terrain: e.target.value })}>
							{Object.entries(TERRAINS).map(([k, v]) => (
								<option key={k} value={k}>
									{v}
								</option>
							))}
						</select>
					</label>
					<label className="field" data-guide="weather">
						Weather <small>({c.weatherMode && c.weatherMode !== 'tracker' ? 'difficulty setting' : 'the tracker says'}: {card(dailyWeather(c, c.day)).name} for day {c.day})</small>
						<select disabled={c.tutorial} value={c.weather} onChange={(e) => set({ weather: e.target.value, weatherManual: e.target.value !== dailyWeather(c, c.day) })}>
							{weatherOptions(c).map((w) => (
								<option key={w.id} value={w.id}>
									{w.label}
								</option>
							))}
						</select>
					</label>
					{hasArcology(c) && (
						<label className="field">
							Weather under the Valley <small>(the tracker says: {UNDER_WEATHER.find((w) => w.id === underForDay(c.day).id && w.side === underForDay(c.day).side)?.label} for day {c.day}{isUnder(c) ? '; you start the day down there' : ''})</small>
							<select value={underNow.id + underNow.side} onChange={(e) => set({ under: UNDER_WEATHER.filter((w) => w.id + w.side === e.target.value).map((w) => ({ id: w.id, side: w.side }))[0] })}>
								{UNDER_WEATHER.map((w) => (
									<option key={w.id + w.side} value={w.id + w.side}>
										{w.label}
									</option>
								))}
							</select>
						</label>
					)}
					{!c.tutorial && (
						<>
							<label className="field">
								Weather each day (difficulty)
								<select value={c.weatherMode ?? 'tracker'} onChange={(e) => set({ weatherMode: e.target.value, weather: dailyWeather({ ...c, weatherMode: e.target.value }, c.day), weatherManual: false })}>
									{WEATHER_MODES.map((w) => (
										<option key={w.id} value={w.id}>
											{w.label}
										</option>
									))}
								</select>
							</label>
							<div className="field">
								Expansions
								{PATH_PACKS.map((p) => (
									<label className="check" key={p.code}>
										<input
											type="checkbox"
											checked={(c.expansions ?? []).includes(p.code)}
											onChange={(e) => set(withBox(c, p.code, e.target.checked))}
										/>{' '}
										{p.name}
									</label>
								))}
							</div>
						</>
					)}
					<label className="field" data-guide="lead">
						Lead Ranger
						<select value={c.lead} onChange={(e) => set({ lead: Number(e.target.value) })}>
							{c.rangers.map((r, k) => (
								<option key={k} value={k}>
									{r.name}
								</option>
							))}
						</select>
					</label>
					{c.camped && c.rewards.length > 0 && <p className="sub">You camped last night: you can swap reward cards into your decks below.</p>}
					<button className="primary big" data-guide="start" onClick={() => startDay(c)}>
						Start day {c.day}
					</button>
				</div>
			)}

			<details className="panel fold" {...fold('missions')}>
				<summary>
					<h3>Missions</h3>
				</summary>
				<ul className="missions">
					{c.missions.map((m, k) => (
						<li key={m.id + k}>
							<img src={cardImg(m.id, m.side)} alt="" data-look={m.id} />
							<div>
								<b>{missionTitle(m.id, m.side, m.subject)}</b> <small>since day {m.day}</small>
								<div className="tools">
									Bubbles <button onClick={() => set({ missions: c.missions.map((x, j) => (j === k ? { ...x, boxes: Math.max(0, x.boxes - 1), ...(x.checked ? { checked: x.checked.slice(0, Math.max(0, x.boxes - 1)) } : {}) } : x)) })}>−</button>
									<b>{m.boxes}</b>
									<button onClick={() => set({ missions: c.missions.map((x, j) => (j === k ? { ...x, boxes: x.boxes + 1 } : x)) })}>+</button>
								</div>
								<input placeholder="Notes" value={m.note} onChange={(e) => set({ missions: c.missions.map((x, j) => (j === k ? { ...x, note: e.target.value } : x)) })} />
								<div className="btns">
									<button onClick={() => set({ missions: c.missions.map((x, j) => (j === k ? { ...x, side: x.side === 'A' ? 'B' : 'A' } : x)) })}>Flip</button>
									<button onClick={() => set({ missions: c.missions.filter((_, j) => j !== k), events: [...c.events, `Completed: ${missionTitle(m.id, m.side, m.subject)} (day ${c.day})`] })}>Complete</button>
								</div>
							</div>
						</li>
					))}
				</ul>
				<div className="row-input">
					<select value={mission} onChange={(e) => setMission(e.target.value)}>
						<option value="">Add a mission…</option>
						{missionChoices(['Core', ...(c.expansions ?? [])]).filter((m) => !TODAY_ONLY.includes(m.pick.id)).map((m) => (
							<option key={m.key} value={m.key}>
								{m.label}
							</option>
						))}
					</select>
					<button
						disabled={!mission}
						onClick={() => {
							set({ missions: [...c.missions, { ...missionPick(mission), day: c.day, note: '', boxes: 0 }] })
							setMission('')
						}}
					>
						Add
					</button>
				</div>
			</details>

			<details className="panel fold" {...fold('rewards')}>
				<summary>
					<h3>Rewards unlocked</h3>
				</summary>
				<p className="sub">
					Reward cards are unlocked when the campaign guide says “Gain the … reward card” (usually after a mission or a story moment). When you open such an entry here or during a day, the
					window shows an “Unlock” button for it. You can also pick one from the list below. Unlocked rewards can be swapped into a Ranger’s deck after a day that ended by camping.
				</p>
				<div className="hand mini">
					{c.rewards.map((id) => (
						<HandCard key={id} id={id} />
					))}
				</div>
				<div className="row-input">
					<select value={reward} onChange={(e) => setReward(e.target.value)}>
						<option value="">Unlock a reward…</option>
						{rewardCards()
							.filter((r) => ['Core', ...(c.expansions ?? [])].includes(r.pack) && !/Personal Reward/i.test(r.text ?? '') && !c.rewards.includes(r.id))
							.map((r) => (
								<option key={r.id} value={r.id}>
									{r.name}
								</option>
							))}
					</select>
					<button
						disabled={!reward}
						onClick={() => {
							set({ rewards: [...c.rewards, reward] })
							setReward('')
						}}
					>
						Unlock
					</button>
				</div>
			</details>

			{aspirationsOf(c).length > 0 && (
				<details className="panel fold" open>
					<summary>
						<h3>Aspirations</h3>
					</summary>
					{aspirationsOf(c).map((a) => {
						const R = c.rangers[a.ranger]
						const reward = personalReward(a.card)
						const bump = (d: number) => {
							const list = aspirationsOf(c).map((x) => (x === a ? { ...x, marks: Math.max(0, x.marks + d) } : x))
							const me = list.find((x) => x.card === a.card && x.ranger === a.ranger)!
							let rangers = c.rangers
							if (!me.done && me.marks >= me.goal && reward) {
								me.done = true
								rangers = c.rangers.map((x, k) => (k === a.ranger ? { ...x, personal: [...new Set([...(x.personal ?? []), reward])] } : x))
							}
							update({ ...c, aspirations: list, rangers })
						}
						return (
							<div key={a.ranger + a.card} className="asp-row">
								<b>{R.name}:</b> {card(a.card).name} — {a.marks}/{a.goal} {a.what}
								{a.goal === 1 ? '' : 's'} {a.done ? '✓ complete' : ''}
								{reward && <small className="dim"> (reward: {card(reward).name})</small>}
								<span className="mini-btns">
									<button onClick={() => bump(-1)}>−</button>
									<button onClick={() => bump(1)}>+</button>
								</span>
							</div>
						)
					})}
					<p className="sub">The game counts records made during play and tokens left on objective gear at the end of each day. Use − / + for anything recorded by hand.</p>
				</details>
			)}

			<details className="panel fold" {...fold('rangers')}>
				<summary>
					<h3>Rangers</h3>
				</summary>
				{c.rangers.map((r, k) => (
					<div key={k} className="ranger-row">
						<div className="ranger-name">
							<b>{r.name}</b> <small>{card(r.role).name}</small> <small>· {r.deck.length} cards</small>
							{r.deck.includes('01240') && <small className="warn"> · Lingering Injury</small>}
						</div>
						<button className="deck-open" disabled={!!inProgress} onClick={() => setSwap(swap === k ? null : k)}>
							{swap === k ? 'Close' : c.camped ? 'Deck & rewards' : 'Deck'}
						</button>
						{swap === k && <DeckEditor c={c} r={k} update={update} picked={setOut} />}
					</div>
				))}
			</details>

			<details className="panel fold" {...fold('events')}>
				<summary>
					<h3>Notable events</h3>
				</summary>
				<ul className="events">
					{c.events.map((e, k) => (
						<li key={k}>
							{e} <button className="link" onClick={() => set({ events: c.events.filter((_, j) => j !== k) })}>remove</button>
						</li>
					))}
				</ul>
				<div className="row-input">
					<input placeholder="Write the phrase from the guide" value={ev} onChange={(e) => setEv(e.target.value)} />
					<button
						disabled={!ev.trim()}
						onClick={() => {
							set({ events: [...c.events, ev.trim()] })
							setEv('')
						}}
					>
						Record
					</button>
				</div>
			</details>

			<details className="panel fold" {...fold('guide')}>
				<summary>
					<h3>Guide entries &amp; history</h3>
				</summary>
				<div className="row-input">
					<input placeholder="Entry you were sent to (to remember where you are)" value={entry} onChange={(e) => setEntry(e.target.value)} />
					<button
						disabled={!entry.trim()}
						onClick={() => {
							set({ entries: [...c.entries, entry.trim()] })
							setEntry('')
						}}
					>
						Note
					</button>
				</div>
				<p className="sub entries-noted">
					Entries noted:{' '}
					{c.entries.length
						? c.entries.map((e, k) => (
								<button key={k} className="link" onClick={() => setGuide(e)}>
									{e}
								</button>
							))
						: 'none'}
				</p>
				<div className="row-input">
					<input placeholder="Open a guide entry (e.g. 3 or 1.02)" id="open-entry" onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).value.trim() && setGuide((e.target as HTMLInputElement).value.trim())} />
					<button onClick={() => { const v = (document.getElementById('open-entry') as HTMLInputElement | null)?.value.trim(); if (v) setGuide(v) }}>📖 Open</button>
				</div>

				<ol className="history">
					{c.history.map((h) => (
						<li key={h.day}>
							Day {h.day}: {h.summary}
						</li>
					))}
				</ol>
				<details>
					<summary>Map of the Valley</summary>
					<MapView loa={hasArcology(c)} />
				</details>
			</details>
		</div>
	)
}

/** Swap rewards in (after camping) or make permanent changes the guide asks for. */
function DeckEditor({ c, r, update, picked }: { c: Campaign; r: number; update: (c: Campaign) => void; /** Told whether a card to take out is chosen. */ picked: (on: boolean) => void }) {
	const R = c.rangers[r]
	const asp = card(R.aspect).aspects!
	const [out, setOut] = useState<number | null>(null)
	useEffect(() => {
		picked(out != null)
		return () => picked(false)
	}, [out])
	const counts = new Map<string, number>()
	for (const id of R.deck) counts.set(id, (counts.get(id) ?? 0) + 1)
	const replace = (inId: string) => {
		if (out == null) return
		const deck = R.deck.slice()
		const [removed] = deck.splice(out, 1)
		deck.push(inId)
		const setAside = /^Rewards?$/.test(card(removed).set) ? R.setAside : [...R.setAside, removed]
		const rangers = c.rangers.map((x, k) => (k === r ? { ...x, deck, setAside: setAside.filter((id, i) => !(id === inId && i === setAside.indexOf(inId))) } : x))
		update({ ...c, rangers })
		setOut(null)
	}
	const options = [...new Set([...(c.camped ? [...c.rewards, ...(R.personal ?? [])] : []), ...R.setAside])].filter((id) => meetsAspect(card(id), asp) && (counts.get(id) ?? 0) < 2)
	return (
		<div className="deck-editor">
			<p className="sub">
				{c.camped ? 'Tap a card to take out, then a reward (or a card you set aside earlier) to put in. Maladies stay.' : 'You can only swap rewards in after ending the day by camping.'}
			</p>
			<div className="hand mini">
				{R.deck.map((id, i) => (
					<HandCard key={i} id={id} selected={out === i} dim={id === '01240'} onClick={() => id !== '01240' && setOut(out === i ? null : i)} />
				))}
			</div>
			{out != null && (
				<div className="swap-in">
					<p>Put in instead of {card(R.deck[out]).name}:</p>
					<div className="hand mini">
						{options.map((id) => (
							<HandCard key={id} id={id} onClick={() => replace(id)} />
						))}
						{!options.length && <p className="empty">No rewards or set-aside cards available{c.camped ? '' : ' (camp first)'}.</p>}
					</div>
				</div>
			)}
		</div>
	)
}
