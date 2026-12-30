import { useCallback, useEffect, useRef, useState } from 'react'
import { addCampaigns, daySetup, deleteCampaign, entriesForDay, finishDay, loadAll, hasArcology, newCampaign, saveCampaign, underForDay, type Campaign, type CampaignRanger } from './campaign/campaign'
import { migrate, newDay, tryApply } from './engine/engine'
import { TODAY_ONLY, type MissionPick } from './engine/missions'
import type { Game, Intent } from './engine/types'
import { HostTable } from './net/host'
import { codeInUrl, newCode, setCodeInUrl } from './net/online'
import { openTable, type Status } from './net/transport'
import { Board } from './ui/Board'
import { canGoOn, chapterAfter, chapterOf, loadPlace, practiceCampaign, savePlace, setLearnerName, type Chapter } from './ui/chapters'
import { Guest, Invite } from './ui/Online'
import { CampaignView, Home, NewCampaign } from './ui/Screens'
import { DeckBrowser } from './ui/Decks'
import { Drawer } from './ui/popup'
import { useLongPress } from './ui/look'
import { card } from './data/data'
import { cardImg } from './ui/Card'

/** Hold a card anywhere outside the table (builder, campaign page, deck editor) to read it. */
function LookLayer() {
	const [at, setAt] = useState<{ id: string } | null>(null)
	useLongPress(null, (el) => {
		if (el.closest('.board.tabletop') || !el.dataset.look) return false
		setAt({ id: el.dataset.look })
		return true
	})
	if (!at) return null
	return (
		<Drawer title={card(at.id).name} show={at} close={() => setAt(null)} className="peek" corner>
			<img src={cardImg(at.id)} alt={card(at.id).name} draggable={false} />
		</Drawer>
	)
}

type Screen = { s: 'home' } | { s: 'new'; rangers?: CampaignRanger[] } | { s: 'decks' } | { s: 'campaign'; id: string } | { s: 'day'; id: string }

/** The campaign being played online, kept so a reload opens the same table again. */
interface Table {
	id: string
	code: string
	owners: Record<string, number[]>
}
const TABLE = 'earthborne.table'
function loadTable(): Table | null {
	try {
		const t = JSON.parse(localStorage.getItem(TABLE) ?? 'null') as Table | null
		return t && loadAll().some((c) => c.id === t.id) ? t : null
	} catch {
		return null
	}
}

export default function App() {
	const [code, setCode] = useState(codeInUrl)
	const go = (c: string | null) => {
		setCodeInUrl(c)
		setCode(c)
	}
	const [toast, setToast] = useState<string | null>(null)
	const toastTimer = useRef<number>(0)
	const say = useCallback((m: string) => {
		setToast(m)
		clearTimeout(toastTimer.current)
		toastTimer.current = window.setTimeout(() => setToast(null), 3500)
	}, [])
	return (
		<>
			{code ? <Guest key={code} code={code} say={say} leave={() => go(null)} /> : <Own say={say} join={go} />}
			<LookLayer />
			{toast && <div className="toast">{toast}</div>}
		</>
	)
}

/** Your own campaigns, alone or with friends at your table. */
function Own({ say, join }: { say: (m: string) => void; join: (code: string) => void }) {
	const [campaigns, setCampaigns] = useState<Campaign[]>(() => loadAll())
	const [screen, setScreen] = useState<Screen>(() => {
		const id = localStorage.getItem('earthborne.open')
		const c = id ? loadAll().find((x) => x.id === id) : undefined
		// the tutorial goes straight back to its table (or its campaign page, in a chapter that starts there)
		if (c?.tutorial) return canGoOn(c) ? { s: c.game ? 'day' : 'campaign', id: c.id } : { s: 'home' }
		return c ? { s: 'campaign', id: c.id } : { s: 'home' }
	})
	// earlier states of one campaign's day, for undo
	const [, redraw] = useState(0)
	const past = useRef<{ id: string; games: Game[] }>({ id: '', games: [] })
	// the newest campaigns: a friend's moves can arrive between two draws of the screen
	const now = useRef(campaigns)
	const find = (id?: string) => now.current.find((c) => c.id === id)
	const table = useRef<HostTable | null>(null)
	const [online, setOnline] = useState<Table | null>(loadTable)
	const onlineRef = useRef(online)
	onlineRef.current = online
	const [line, setLine] = useState<Status>('opening')
	const [inviting, setInviting] = useState(0)

	const current = 'id' in screen ? campaigns.find((c) => c.id === screen.id) : undefined
	if (current?.game) migrate(current.game)
	const update = useCallback((c: Campaign) => {
		const ok = saveCampaign(c)
		// keep playing from memory even if the browser couldn't store it
		now.current = ok ? loadAll() : [c, ...now.current.filter((x) => x.id !== c.id)]
		setCampaigns(now.current)
		if (onlineRef.current?.id === c.id) table.current?.moved()
		if (!ok) say('Your browser’s storage is full, so this isn’t being saved. Delete an old campaign to free space.')
	}, [])
	useEffect(() => {
		try {
			localStorage.setItem('earthborne.open', 'id' in screen ? screen.id : '')
		} catch {}
	}, [screen])

	const keep = (c: Campaign) => {
		past.current = { id: c.id, games: past.current.id === c.id ? [...past.current.games.slice(-60), c.game!] : [c.game!] }
	}
	const forget = () => {
		past.current = { id: '', games: [] }
	}
	const canUndo = (id?: string) => past.current.id === id && past.current.games.length > 0

	// everything that changes a day in progress, whoever does it
	const play = (id: string, it: Intent): string | null => {
		const c = find(id)
		if (!c?.game) return 'No day in progress.'
		const { g, err } = tryApply(c.game, it)
		if (err) return err
		keep(c)
		update({ ...c, game: g })
		return null
	}
	const undoOn = (id: string) => {
		const c = find(id)
		if (!c?.game || !canUndo(id)) return
		update({ ...c, game: past.current.games.pop()! })
	}
	const hooksOn = (id: string) => ({
		addEvent: (t: string) => {
			const c = find(id)
			if (c) update({ ...c, events: [...c.events, t] })
		},
		unlockReward: (r: string) => {
			const c = find(id)
			if (c) update({ ...c, rewards: [...new Set([...c.rewards, r])] })
		},
		addMission: (pick: MissionPick) => {
			const c = find(id)
			if (!c?.game) return
			const { g } = tryApply(c.game, { t: 'manual', op: { op: 'mission', ...pick } })
			keep(c)
			update({ ...c, game: g, missions: TODAY_ONLY.includes(pick.id) ? c.missions : [...c.missions, { ...pick, day: c.day, note: '', boxes: 0 }] })
		},
	})

	// ----- playing with a friend: this browser is the table (src/net/host.ts)
	useEffect(() => {
		if (!online) return
		const id = online.id
		const t = new HostTable(
			{
				camp: () => find(id) ?? null,
				apply: (it) => play(id, it),
				undo: () => undoOn(id),
				canUndo: () => canUndo(id),
				...hooksOn(id),
				addRanger: (r) => {
					const c = find(id)
					if (c) update({ ...c, rangers: [...c.rangers, r] })
				},
				changed: () => {
					try {
						localStorage.setItem(TABLE, JSON.stringify({ id, code: online.code, owners: t.owners }))
					} catch {}
					redraw((n) => n + 1)
				},
			},
			online.owners,
		)
		table.current = t
		const stop = openTable(online.code, { conn: (c) => t.connect(c), status: setLine })
		return () => {
			table.current = null
			t.end('Your friend stopped playing online.')
			// (a moment for the goodbye to go out)
			setTimeout(stop, 500)
		}
	}, [online])
	const startOnline = (id: string) => {
		const t: Table = { id, code: newCode(), owners: {} }
		try {
			localStorage.setItem(TABLE, JSON.stringify(t))
		} catch {}
		setLine('opening')
		setOnline(t)
	}
	const stopOnline = () => {
		localStorage.removeItem(TABLE)
		setOnline(null)
	}
	const host = online && online.id === current?.id ? table.current : null
	const friends = host?.conns.size ?? 0

	const dispatch = (it: Intent): string | null => {
		if (!current) return 'No day in progress.'
		const err = host ? host.act(it) : play(current.id, it)
		if (err) say(err)
		return err
	}

	const startDay = (c: Campaign) => {
		const ch = c.tutorial ? chapterOf(c.chapter) : null
		let g = newDay(daySetup(c, ch ? ch.seed : Math.floor(Math.random() * 2 ** 31)))
		if (ch) {
			g = ch.setup(g)
			// (a lesson skipped on the campaign page stays skipped)
			if (!ch.camp || loadPlace(ch.camp.steps) < ch.camp.steps.length) savePlace(ch.steps, 0)
		}
		forget()
		update({ ...c, game: g })
		setScreen({ s: 'day', id: c.id })
	}
	/** Starts a tutorial chapter on a fresh table (there is one practice day at a time). */
	const startChapter = (ch: Chapter, name: string) => {
		try {
			for (const o of loadAll().filter((x) => x.tutorial)) deleteCampaign(o.id)
			const c = practiceCampaign(ch, name)
			if (!ch.camp) return startDay(c)
			savePlace(ch.camp.steps, 0)
			forget()
			update(c)
			setScreen({ s: 'campaign', id: c.id })
		} catch (e) {
			say(`The tutorial couldn’t start: ${e instanceof Error ? e.message : String(e)}`)
		}
	}
	const chapter = current?.tutorial ? chapterOf(current.chapter) : undefined
	const nextChapter = chapter && chapterAfter(chapter)

	let body: React.ReactNode
	if (screen.s === 'new')
		body = (
			<NewCampaign
				cancel={() => setScreen({ s: 'home' })}
				guideFirst={!screen.rangers && !campaigns.some((x) => !x.tutorial)}
				start={screen.rangers}
				done={(name, rangers, expansions, guided, story) => {
					const c = { ...newCampaign(name, rangers, expansions, story), guided }
					update(c)
					setScreen({ s: 'campaign', id: c.id })
				}}
			/>
		)
	else if (screen.s === 'decks')
		body = <DeckBrowser room={4} have={0} back={() => setScreen({ s: 'home' })} add={(rangers) => setScreen({ s: 'new', rangers })} />
	else if (screen.s === 'campaign' && current)
		body = <CampaignView c={current} update={update} startDay={startDay} resume={() => setScreen({ s: 'day', id: current.id })} back={() => setScreen({ s: 'home' })} invite={() => setInviting((n) => n + 1)} online={!!host && (friends ? 'Your friend is here' : 'Waiting for your friend')} />
	else if (screen.s === 'day' && current?.game)
		body = (
			<Board
				key={current.id}
				g={current.game}
				dispatch={dispatch}
				undo={() => undoOn(current.id)}
				canUndo={canUndo(current.id)}
				net={current.tutorial ? undefined : { seat: friends ? host!.hostSeat() : null, read: !!host?.read.has('host'), label: host ? (friends ? '👥' : '👥…') : undefined, open: () => setInviting((n) => n + 1) }}
				onExit={() => setScreen(current.tutorial ? { s: 'home' } : { s: 'campaign', id: current.id })}
				coach={!!current.tutorial || (!!current.guided && current.day === 1)}
				chapter={chapter}
				nextChapter={nextChapter && { title: nextChapter.title, start: () => startChapter(nextChapter, current.rangers[0].name) }}
				onDayOver={() => {
					if (current.tutorial) {
						deleteCampaign(current.id)
						now.current = loadAll()
						setCampaigns(now.current)
						setScreen({ s: 'home' })
						return
					}
					update(finishDay(current, current.game!))
					forget()
					setScreen({ s: 'campaign', id: current.id })
				}}
				hooks={{
					rewards: current.rewards,
					...hooksOn(current.id),
				}}
			/>
		)
	else
		body = (
			<Home
				campaigns={campaigns}
				join={join}
				open={(c) => setScreen(c.tutorial && c.game ? { s: 'day', id: c.id } : { s: 'campaign', id: c.id })}
				create={() => setScreen({ s: 'new' })}
				decks={() => (setScreen({ s: 'decks' }), scrollTo(0, 0))}
				tutorial={(ch, name) => {
					setLearnerName(name)
					startChapter(ch, name)
				}}
				say={say}
				load={(cs) => {
					if (!addCampaigns(cs)) return false
					if (cs.some((c) => c.id === online?.id)) stopOnline()
					forget()
					now.current = loadAll()
					setCampaigns(now.current)
					return true
				}}
				remove={(c) => {
					if (online?.id === c.id) stopOnline()
					deleteCampaign(c.id)
					now.current = loadAll()
					setCampaigns(now.current)
				}}
			/>
		)
	return (
		<>
			{body}
			{inviting > 0 && current && <Invite show={inviting} c={current} code={host || online?.id === current.id ? online!.code : null} status={line} friends={friends} seated={host?.friends() ?? []} start={() => startOnline(current.id)} stop={() => (stopOnline(), setInviting(0))} close={() => setInviting(0)} />}
		</>
	)
}
