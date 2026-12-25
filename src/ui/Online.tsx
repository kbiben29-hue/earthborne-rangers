// Online play on screen: the invite window (link, code, QR), typing a code, and everything a friend who joined sees.
import { useEffect, useRef, useState } from 'react'
import { PREBUILT_NAMES, prebuiltRanger, type Campaign, type CampaignRanger } from '../campaign/campaign'
import { card } from '../data/data'
import { migrate, tryApply } from '../engine/engine'
import type { Intent } from '../engine/types'
import { isHostMsg, joinLink, mayAct, PROTOCOL, readCode, showCode, type GuestMsg, type TableState } from '../net/online'
import { findTable, watch, type Conn, type Status } from '../net/transport'
import { Board } from './Board'
import { cardImg } from './Card'
import { Choice } from './Choices'
import { DeckBrowser } from './Decks'
import { Drawer, useQuestion } from './popup'
import { Builder } from './Screens'

/** A QR code, drawn on this device (the maker is its own chunk, loaded when an invite is opened). */
function Qr({ text }: { text: string }) {
	const [src, setSrc] = useState('')
	useEffect(() => {
		let live = true
		void import('qrcode-generator')
			.then(({ default: qrcode }) => {
				const q = qrcode(0, 'M')
				q.addData(text)
				q.make()
				if (live) setSrc(q.createDataURL(8, 32))
			})
			.catch(() => {})
		return () => {
			live = false
		}
	}, [text])
	return src ? <img className="qr" src={src} alt="QR code with the invite link" /> : <div className="qr" />
}

const HOST_LINE: Record<Status, string> = {
	opening: 'Opening the table…',
	open: 'Your table is open. Waiting for your friend…',
	trouble: 'Reconnecting… Check that you’re online.',
}

/** The host's window: invite a friend, see who plays whom, stop. */
export function Invite({ show, c, code, status, friends, seated, start, stop, close }: { show: number; c: Campaign; code: string | null; status: Status; /** Friends here now. */ friends: number; /** Rangers they play. */ seated: number[]; start: () => void; stop: () => void; close: () => void }) {
	const [copied, setCopied] = useState(false)
	// the browser wouldn't copy: show the link instead
	const [shown, setShown] = useState(false)
	const { ask, node } = useQuestion()
	const link = code ? joinLink(code) : ''
	return (
		<>
			<Drawer title="Play with a friend" show={show} close={close} body="" className="invite">
				<div className="row-between">
					<h3>Play with a friend</h3>
					<button onClick={close}>Close</button>
				</div>
				{!code ? (
					<>
						<p>Your friend joins this campaign on their own phone, tablet or computer. They play one of your Rangers, or bring their own between days. The campaign stays saved on your device.</p>
						<button className="primary big" onClick={start}>
							Invite a friend
						</button>
					</>
				) : (
					<>
						<p className={`net-line ${friends ? 'here' : status}`}>{friends ? `${friends > 1 ? `${friends} friends are` : 'Your friend is'} here.` : HOST_LINE[status]}</p>
						<div className="invite-ways">
							<div>
								<Qr text={link} />
								<small>Next to you: they point their camera at this.</small>
							</div>
							<div>
								<div className="btns">
									{'share' in navigator && (
										<button className="primary" onClick={() => void navigator.share({ title: 'Earthborne Rangers', text: 'Join my Earthborne Rangers campaign:', url: link }).catch(() => {})}>
											Send an invite
										</button>
									)}
									<button
										onClick={() =>
											void navigator.clipboard.writeText(link).then(
												() => setCopied(true),
												() => setShown(true),
											)
										}
									>
										{copied ? 'Copied ✓' : 'Copy the link'}
									</button>
								</div>
									{shown && <input readOnly aria-label="The link" value={link} onFocus={(e) => e.target.select()} />}
								<p>
									Or they type this code on the game’s home screen: <b className="code">{showCode(code)}</b>
								</p>
							</div>
						</div>
						<div className="choices who">
							{c.rangers.map((r, k) => (
								<div key={k} className="who-card">
									<img src={cardSrc(r)} alt="" data-look={r.role} />
									<b>{r.name}</b>
									<small>{seated.includes(k) ? 'your friend' : 'you'}</small>
								</div>
							))}
						</div>
						{c.rangers.length < 2 && <p className="sub">{c.game ? 'You have one Ranger, so your friend brings their own. They can join in once today is recorded; until then they can watch.' : 'You have one Ranger, so your friend picks or builds their own when they join.'}</p>}
						<p className="sub">Keep the game open on this device while you play. If a phone locks or you switch apps, it reconnects when you come back. The same link works until you stop.</p>
						<button onClick={() => ask({ title: 'Stop playing online?', text: 'The link stops working, and you play all the Rangers. The campaign stays here.', answers: [{ label: 'Stop', run: stop }] })}>Stop playing online</button>
					</>
				)}
			</Drawer>
			{node}
		</>
	)
}
const cardSrc = (r: CampaignRanger) => cardImg(r.role)

/** Home: type a code or paste a link. */
export function JoinBox({ join }: { join: (code: string) => void }) {
	const [text, setText] = useState('')
	const code = readCode(text)
	return (
		<div className="panel learn">
			<h3>Play with a friend</h3>
			<p>To invite someone, open a campaign and tap “Play with a friend”. If you were invited, open their link, scan their QR code, or type the code here:</p>
			<div className="row-input">
				<input placeholder="Code, like ABCD-2345" value={text} autoCapitalize="characters" autoCorrect="off" spellCheck={false} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && code && join(code)} />
				<button className="primary" disabled={!code} onClick={() => join(code!)}>
					Join
				</button>
			</div>
		</div>
	)
}

/** This device, so a friend who drops out gets their Rangers back. */
function deviceId(): string {
	const make = () => crypto.getRandomValues(new Uint32Array(3)).join('_')
	try {
		const id = localStorage.getItem('earthborne.device') ?? make()
		localStorage.setItem('earthborne.device', id)
		return id
	} catch {
		return make()
	}
}

/** The friend's whole game: join, choose a Ranger, wait between days, play the day. */
export function Guest({ code, say, leave }: { code: string; say: (m: string) => void; leave: () => void }) {
	const [status, setStatus] = useState<Status>('opening')
	const [t, setT] = useState<TableState | null>(null)
	const [ended, setEnded] = useState('')
	const [adding, setAdding] = useState<'' | 'pick' | 'build' | 'decks'>('')
	const conn = useRef<Conn | null>(null)
	const busy = useRef(0)
	const speak = useRef(say)
	speak.current = say
	useEffect(() => {
		const id = deviceId()
		const stop = findTable(code, {
			status: setStatus,
			conn: (c) => {
				conn.current = c
				busy.current = 0
				c.onMessage((m) => {
					if (!isHostMsg(m) || m.type === 'pong') return
					busy.current = 0
					if (m.type === 'state') {
						if (m.camp.game) migrate(m.camp.game)
						setT(m)
					} else if (m.type === 'error') speak.current(m.message)
					else {
						stop()
						setEnded(m.message)
					}
				})
				c.onClose(() => conn.current === c && (conn.current = null))
				watch(c, () => c.send({ type: 'ping' }))
				c.send({ type: 'hello', id, v: PROTOCOL })
			},
		})
		return stop
	}, [code])
	const send = (m: GuestMsg): string | null => {
		if (!conn.current) {
			say('Not connected right now: reconnecting to your friend…')
			return 'offline'
		}
		conn.current.send(m)
		return null
	}
	const dispatch = (it: Intent): string | null => {
		const g = t?.camp.game
		if (!g) return 'No day in progress.'
		// one move at a time: a double tap must not count twice
		if (Date.now() - busy.current < 3000) return 'wait'
		const err = mayAct(g, it, t.seat) ?? tryApply(g, it).err
		if (err) {
			say(err)
			return err
		}
		const off = send({ type: 'intent', rev: t.rev, it })
		if (!off) busy.current = Date.now()
		return off
	}
	const { ask, node: question } = useQuestion()
	const quit = () => ask({ title: 'Leave your friend’s game?', text: 'You can come back with the same link.', answers: [{ label: 'Leave', run: leave }] })

	if (ended)
		return (
			<div className="screen home">
				<div className="panel">
					<h3>The table is closed</h3>
					<p>{ended}</p>
					<button className="primary" onClick={leave}>
						Home
					</button>
				</div>
			</div>
		)
	if (!t)
		return (
			<div className="screen home">
				<div className="panel joining">
					<h3>Joining your friend’s campaign</h3>
					<p>{status === 'trouble' ? 'Can’t find their table yet. Ask them to open the game and keep it on screen: this keeps trying by itself.' : 'Connecting…'}</p>
					<p className="sub">
						Code {showCode(code)}. Still stuck after a minute? Some networks block direct connections: try both being on the same Wi-Fi, or switch one of you to or from mobile data.
					</p>
					<button onClick={leave}>Cancel</button>
				</div>
			</div>
		)

	const c = t.camp
	const lost = status !== 'open' && <div className="net-lost">Reconnecting to your friend…</div>
	if (c.game && (t.seat.length || c.rangers.length < 2))
		return (
			<>
				{lost}
				{question}
				<Board
					g={c.game}
					dispatch={dispatch}
					undo={() => void send({ type: 'undo', rev: t.rev })}
					canUndo={t.canUndo && t.seat.length > 0}
					onExit={quit}
					onDayOver={() => {}}
					net={{ seat: t.seat, read: t.read, guest: true, label: '👥', open: quit }}
					hooks={{
						rewards: c.rewards,
						addEvent: (text) => void send({ type: 'event', text }),
						unlockReward: (id) => void send({ type: 'reward', id }),
						addMission: (pick) => void send({ type: 'mission', pick }),
					}}
				/>
			</>
		)

	const bring = (r: CampaignRanger) => {
		if (!send({ type: 'bring', ranger: r })) setAdding('')
		scrollTo(0, 0)
	}
	if (adding === 'build') return <Builder done={bring} cancel={() => setAdding('pick')} />
	if (adding === 'decks') return <DeckBrowser room={1} have={c.rangers.length} back={() => setAdding('pick')} add={(r) => r[0] && bring(r[0])} />
	const free = c.rangers.map((_, k) => k).filter((k) => !t.taken.includes(k) && !t.seat.includes(k))
	const canTake = t.seat.length + t.taken.length + 1 < c.rangers.length
	const canBring = !c.game && c.rangers.length < 4
	return (
		<div className="screen">
			{lost}
			{question}
			<div className="row-between">
				<h2>{c.name}</h2>
				<button onClick={quit}>Leave</button>
			</div>
			<div className="panel">
				<h3>{t.seat.length ? `You play ${t.seat.map((k) => c.rangers[k]?.name).join(' and ')}` : canTake ? 'Which Ranger do you play?' : 'You’re in'}</h3>
				{!t.seat.length && !canTake && <p>{canBring ? 'Add your own Ranger to join the campaign.' : c.game ? 'You can join in once your friend records today.' : 'Every Ranger is taken.'}</p>}
				{t.seat.length > 0 && <p>Day {c.day}. Your friend is getting it ready; the table opens here by itself when it starts.</p>}
				<div className="choices">
					{c.rangers.map((r, k) => {
						const mine = t.seat.includes(k)
						return (
							<Choice
								key={k}
								face={{ id: r.role }}
								title={r.name}
								className={mine ? 'on' : ''}
								note={<small>{mine ? 'You · tap to give back' : t.taken.includes(k) ? 'Another friend' : canTake ? 'Tap to play' : 'Your friend'}</small>}
								disabled={!mine && (!free.includes(k) || !canTake)}
								onClick={() => send({ type: 'claim', rangers: mine ? t.seat.filter((x) => x !== k) : [...t.seat, k] })}
							/>
						)
					})}
				</div>
			</div>
			{canBring && !adding && (
				<button className={t.seat.length || canTake ? 'big' : 'primary big'} onClick={() => setAdding('pick')}>
					Bring {t.seat.length ? 'another' : 'my own'} Ranger
				</button>
			)}
			{canBring && adding === 'pick' && <Bring bring={bring} build={() => setAdding('build')} decks={() => (setAdding('decks'), scrollTo(0, 0))} cancel={() => setAdding('')} />}
		</div>
	)
}

function Bring({ bring, build, decks, cancel }: { bring: (r: CampaignRanger) => void; build: () => void; decks: () => void; cancel: () => void }) {
	const [name, setName] = useState('')
	return (
		<div className="panel">
			<h3>Your Ranger</h3>
			<div className="row-input">
				<input placeholder="Your Ranger’s name" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
			</div>
			<p>Tap a ready-made Ranger to join with them:</p>
			<div className="choices">
				{Object.entries(PREBUILT_NAMES).map(([k, v]) => {
					const r = prebuiltRanger(k, name.trim() || card(prebuiltRanger(k, '').role).name)
					return <Choice key={k} face={{ id: r.role }} title={card(r.role).name} note={<small>{v}</small>} onClick={() => bring(r)} />
				})}
			</div>
			<div className="btns">
				<button onClick={decks}>Pick a community deck</button>
				<button onClick={build}>Build your own Ranger</button>
				<button onClick={cancel}>Back</button>
			</div>
		</div>
	)
}
