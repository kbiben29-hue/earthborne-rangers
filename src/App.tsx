import { useCallback, useEffect, useRef, useState } from 'react'
import { deleteCampaign, entriesForDay, finishDay, loadAll, hasArcology, newCampaign, saveCampaign, tutorialCampaign, underForDay, type Campaign, type CampaignRanger } from './campaign/campaign'
import { migrate, newDay, tryApply } from './engine/engine'
import { TODAY_ONLY } from './engine/missions'
import type { Game, Intent } from './engine/types'
import { Board } from './ui/Board'
import { tutorialSetup } from './ui/lesson'
import { CampaignView, Home, NewCampaign } from './ui/Screens'
import { DeckBrowser } from './ui/Decks'
import { useLongPress } from './ui/look'
import { card } from './data/data'
import { cardImg } from './ui/Card'

/** Hold a card anywhere outside the table (builder, campaign page, deck editor) to read it. */
function LookLayer() {
	const [id, setId] = useState<string | null>(null)
	useLongPress(null, (el) => {
		if (el.closest('.board.tabletop') || !el.dataset.look) return false
		setId(el.dataset.look)
		return true
	})
	if (!id) return null
	return (
		<div className="peek" onClick={() => setId(null)} onContextMenu={(e) => e.preventDefault()}>
			<img src={cardImg(id)} alt={card(id).name} draggable={false} />
		</div>
	)
}

type Screen = { s: 'home' } | { s: 'new'; rangers?: CampaignRanger[] } | { s: 'decks' } | { s: 'campaign'; id: string } | { s: 'day'; id: string }

export default function App() {
	const [campaigns, setCampaigns] = useState<Campaign[]>(() => loadAll())
	const [screen, setScreen] = useState<Screen>(() => {
		const id = localStorage.getItem('earthborne.open')
		return id && loadAll().some((c) => c.id === id) ? { s: 'campaign', id } : { s: 'home' }
	})
	const [history, setHistory] = useState<Game[]>([])
	const [toast, setToast] = useState<string | null>(null)
	const toastTimer = useRef<number>(0)

	const current = 'id' in screen ? campaigns.find((c) => c.id === screen.id) : undefined
	if (current?.game) migrate(current.game)
	const update = useCallback((c: Campaign) => {
		const ok = saveCampaign(c)
		// keep playing from memory even if the browser couldn't store it
		setCampaigns(ok ? loadAll() : (prev) => [c, ...prev.filter((x) => x.id !== c.id)])
		if (!ok) say('Your browser’s storage is full, so this isn’t being saved. Delete an old campaign to free space.')
	}, [])
	useEffect(() => {
		try {
			localStorage.setItem('earthborne.open', 'id' in screen ? screen.id : '')
		} catch {}
	}, [screen])

	const say = (m: string) => {
		setToast(m)
		clearTimeout(toastTimer.current)
		toastTimer.current = window.setTimeout(() => setToast(null), 3500)
	}

	const dispatch = (it: Intent): string | null => {
		if (!current?.game) return 'No day in progress.'
		const { g, err } = tryApply(current.game, it)
		if (err) {
			say(err)
			return err
		}
		setHistory((h) => [...h.slice(-60), current.game!])
		update({ ...current, game: g })
		return null
	}
	const undo = () => {
		if (!current || !history.length) return
		const prev = history[history.length - 1]
		setHistory(history.slice(0, -1))
		update({ ...current, game: prev })
	}

	const startDay = (c: Campaign) => {
		const g = newDay({
			seed: c.tutorial ? 20261124 : Math.floor(Math.random() * 2 ** 31),
			day: c.day,
			rangers: c.rangers.map((r) => ({ name: r.name, role: r.role, aspect: r.aspect, deck: r.deck })),
			location: c.location,
			terrain: c.terrain,
			weather: c.weather,
			weatherSide: c.weatherSide,
			missions: c.missions.map((m) => ({ id: m.id, side: m.side, subject: m.subject, day: m.day, boxes: m.boxes, checked: m.checked, place: m.place })),
			rewards: c.rewards,
			lead: c.lead,
			packs: c.expansions ?? [],
			under: hasArcology(c) ? (c.under ?? underForDay(c.day)) : undefined,
			story: c.story,
			events: c.events,
			entries: c.tutorial || (c.day === 1 && c.history.length === 0) ? [] : entriesForDay(c, c.day),
		})
		if (c.tutorial) {
			tutorialSetup(g)
			try {
				localStorage.setItem('earthborne.lesson', '0')
			} catch {}
		}
		setHistory([])
		update({ ...c, game: g })
		setScreen({ s: 'day', id: c.id })
	}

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
		body = <CampaignView c={current} update={update} startDay={startDay} resume={() => setScreen({ s: 'day', id: current.id })} back={() => setScreen({ s: 'home' })} />
	else if (screen.s === 'day' && current?.game)
		body = (
			<Board
				g={current.game}
				dispatch={dispatch}
				undo={undo}
				canUndo={history.length > 0}
				onExit={() => setScreen(current.tutorial ? { s: 'home' } : { s: 'campaign', id: current.id })}
				coach={!!current.tutorial || (!!current.guided && current.day === 1)}
				lesson={!!current.tutorial}
				onDayOver={() => {
					if (current.tutorial) {
						deleteCampaign(current.id)
						setCampaigns(loadAll())
						setScreen({ s: 'home' })
						return
					}
					update(finishDay(current, current.game!))
					setHistory([])
					setScreen({ s: 'campaign', id: current.id })
				}}
				hooks={{
					rewards: current.rewards,
					addEvent: (t) => update({ ...current, events: [...current.events, t] }),
					unlockReward: (id) => update({ ...current, rewards: [...new Set([...current.rewards, id])] }),
					addMission: (pick) => {
						const { g } = tryApply(current.game!, { t: 'manual', op: { op: 'mission', ...pick } })
						setHistory((h) => [...h.slice(-60), current.game!])
						update({ ...current, game: g, missions: TODAY_ONLY.includes(pick.id) ? current.missions : [...current.missions, { ...pick, day: current.day, note: '', boxes: 0 }] })
					},
				}}
			/>
		)
	else
		body = (
			<Home
				campaigns={campaigns}
				open={(c) => setScreen(c.tutorial ? { s: 'day', id: c.id } : { s: 'campaign', id: c.id })}
				create={() => setScreen({ s: 'new' })}
				decks={() => (setScreen({ s: 'decks' }), scrollTo(0, 0))}
				tutorial={(name) => {
					try {
						for (const o of loadAll().filter((x) => x.tutorial)) deleteCampaign(o.id)
						startDay(tutorialCampaign(name))
					} catch (e) {
						say(`The tutorial couldn’t start: ${e instanceof Error ? e.message : String(e)}`)
					}
				}}
				remove={(c) => {
					deleteCampaign(c.id)
					setCampaigns(loadAll())
				}}
			/>
		)
	return (
		<>
			{body}
			<LookLayer />
			{toast && <div className="toast">{toast}</div>}
		</>
	)
}
