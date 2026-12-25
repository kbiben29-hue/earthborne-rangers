// The host's side of an online table: who is connected, which Rangers they play, and checking what they send.
import type { Campaign, CampaignRanger } from '../campaign/campaign'
import { CARDS } from '../data/data'
import type { MissionPick } from '../engine/missions'
import type { Intent } from '../engine/types'
import { cleanRanger, isGuestMsg, mayAct, PROTOCOL, type GuestMsg, type HostMsg } from './online'
import { watch, type Conn } from './transport'

/** What the table asks of the app that holds the campaign. */
export interface TableIO {
	camp(): Campaign | null
	apply(it: Intent): string | null
	undo(): void
	canUndo(): boolean
	addEvent(text: string): void
	unlockReward(id: string): void
	addMission(pick: MissionPick): void
	addRanger(r: CampaignRanger): void
	/** Friends came, went or chose Rangers: draw again, and keep `owners`. */
	changed(): void
}
const HOST = 'host'
const STALE = 'The table just changed: look again, then choose.'

export class HostTable {
	rev = 1
	conns = new Map<string, Conn>()
	/** Who has pressed Done reading on the open guide entry. */
	read = new Set<string>()
	constructor(
		private io: TableIO,
		/** Friend → their Rangers, kept while they are away. */
		public owners: Record<string, number[]> = {},
	) {}

	/** Rangers played by friends who are here now. */
	friends(): number[] {
		return [...this.conns.keys()].flatMap((id) => this.owners[id] ?? [])
	}
	/** Everyone else's: the host also plays for a friend who has dropped out, until they are back. */
	hostSeat(): number[] {
		const f = this.friends()
		return (this.io.camp()?.rangers ?? []).map((_, k) => k).filter((k) => !f.includes(k))
	}
	/** The campaign changed (any move, by anyone). */
	moved() {
		this.rev++
		this.read.clear()
		this.push()
	}
	push() {
		for (const id of this.conns.keys()) this.show(id)
	}
	private show(id: string) {
		const camp = this.io.camp()
		if (!camp) return
		const seat = this.owners[id] ?? []
		this.tell(id, { type: 'state', rev: this.rev, camp, seat, taken: this.friends().filter((k) => !seat.includes(k)), read: this.read.has(id), canUndo: this.io.canUndo() })
	}
	private tell(id: string, m: HostMsg) {
		this.conns.get(id)?.send(m)
	}

	/** A move by the host (`who` left out) or a friend. Returns why not, or null. */
	act(it: Intent, who = HOST): string | null {
		const g = this.io.camp()?.game
		if (!g) return 'No day in progress.'
		const why = mayAct(g, it, who === HOST ? this.hostSeat() : (this.owners[who] ?? []))
		if (why) return why
		// a guide entry stays open until everyone has read it (pressing again goes on without them)
		if (it.t === 'guideRead' && g.queue[0]?.kind === 'guide' && !this.read.has(who)) {
			this.read.add(who)
			if (this.stillReading()) {
				this.push()
				this.io.changed()
				return null
			}
		}
		return this.io.apply(it)
	}
	private stillReading() {
		return [HOST, ...[...this.conns.keys()].filter((id) => this.owners[id]?.length)].some((id) => !this.read.has(id))
	}

	connect(c: Conn) {
		let me: string | null = null
		watch(c, () => {})
		c.onMessage((m) => {
			if (!isGuestMsg(m)) return
			if (m.type === 'ping') return c.send({ type: 'pong' })
			if (m.type === 'hello') {
				if (m.v !== PROTOCOL) return c.send({ type: 'bye', message: 'One of you has an older version of the game. Both reload the page, then join again.' })
				if (me || typeof m.id !== 'string' || !/^\w{6,40}$/.test(m.id) || m.id === HOST) return
				me = m.id
				const old = this.conns.get(me)
				this.conns.set(me, c)
				old?.close()
				this.push()
				this.io.changed()
				return
			}
			if (!me || this.conns.get(me) !== c) return
			let err: string | null
			try {
				err = this.hear(me, m)
			} catch (e) {
				console.error('online: a friend’s move failed', e)
				err = 'That didn’t work.'
			}
			if (err) c.send({ type: 'error', message: err })
		})
		c.onClose(() => {
			if (!me || this.conns.get(me) !== c) return
			this.conns.delete(me)
			this.read.delete(me)
			// they were the last one reading
			if (this.read.size && this.io.camp()?.game?.queue[0]?.kind === 'guide' && !this.stillReading()) this.io.apply({ t: 'guideRead' })
			this.push()
			this.io.changed()
		})
	}

	private hear(id: string, m: GuestMsg): string | null {
		const camp = this.io.camp()
		if (!camp) return 'The campaign isn’t open.'
		const seated = !!this.owners[id]?.length
		switch (m.type) {
			case 'claim': {
				const others = [...this.conns.keys()].filter((x) => x !== id).flatMap((x) => this.owners[x] ?? [])
				const want = [...new Set(Array.isArray(m.rangers) ? m.rangers : [])].filter((k) => Number.isInteger(k) && camp.rangers[k])
				if (want.some((k) => others.includes(k))) return 'Another friend just took that Ranger.'
				if (want.length + others.length >= camp.rangers.length) return 'Leave at least one Ranger for your friend.'
				this.give(id, want)
				return null
			}
			case 'bring': {
				if (camp.game) return 'A new Ranger can join once today is recorded.'
				if (camp.rangers.length >= 4) return 'There are already four Rangers.'
				const r = cleanRanger(m.ranger)
				if (!r) return 'That Ranger can’t be used.'
				this.owners[id] = [...(this.owners[id] ?? []), camp.rangers.length]
				this.io.addRanger(r)
				this.io.changed()
				return null
			}
			case 'intent':
				if (m.rev !== this.rev) return STALE
				return this.act(m.it, id)
			case 'undo':
				if (m.rev !== this.rev) return STALE
				if (seated) this.io.undo()
				return null
			case 'event':
				if (seated && typeof m.text === 'string' && m.text.trim()) this.io.addEvent(m.text.trim().slice(0, 200))
				return null
			case 'reward':
				if (seated && typeof m.id === 'string' && Object.hasOwn(CARDS, m.id)) this.io.unlockReward(m.id)
				return null
			case 'mission':
				if (seated && camp.game && typeof m.pick?.id === 'string' && Object.hasOwn(CARDS, m.pick.id)) this.io.addMission(m.pick)
				return null
		}
		return null
	}
	/** These Rangers are now this friend's (and nobody else's, such as the same friend on their other device). */
	private give(id: string, want: number[]) {
		for (const x of Object.keys(this.owners)) this.owners[x] = this.owners[x].filter((k) => !want.includes(k))
		this.owners[id] = want
		this.push()
		this.io.changed()
	}
	/** The host stops playing online. */
	end(message: string) {
		for (const c of [...this.conns.values()]) c.send({ type: 'bye', message })
		this.conns.clear()
	}
}
