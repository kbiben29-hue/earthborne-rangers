// The connection between two browsers: WebRTC through PeerJS (its free public broker only introduces the browsers; the
// game then goes directly between them). Phones drop connections whenever the player switches apps, so both sides here
// keep trying until told to stop. PeerJS is its own chunk, loaded only for online play.
// Testing: `npx peer --port 9000`, then open the game with `?net=peer` to use that broker.
import type { DataConnection, Peer, PeerOptions } from 'peerjs'

export interface Conn {
	send(m: unknown): void
	onMessage(f: (m: unknown) => void): void
	onClose(f: () => void): void
	close(): void
}
export type Status = 'opening' | 'open' | 'trouble'

const PREFIX = 'earthborne-'
async function makePeer(id?: string): Promise<Peer> {
	const { Peer } = await import('peerjs')
	const opts: PeerOptions = { debug: 0 }
	if (new URLSearchParams(location.search).get('net') === 'peer') Object.assign(opts, { host: 'localhost', port: 9000, path: '/', secure: false })
	return id ? new Peer(id, opts) : new Peer(opts)
}

function wrap(c: DataConnection): Conn {
	const msgs: ((m: unknown) => void)[] = []
	const closes: (() => void)[] = []
	let shut = false
	const down = () => {
		if (shut) return
		shut = true
		closes.forEach((f) => f())
	}
	c.on('data', (d) => {
		try {
			const m = JSON.parse(String(d)) as unknown
			msgs.forEach((f) => f(m))
		} catch (e) {
			console.warn('online: bad message', e)
		}
	})
	c.on('close', down)
	c.on('error', down)
	return {
		send: (m) => void (c.open && c.send(JSON.stringify(m))),
		onMessage: (f) => msgs.push(f),
		onClose: (f) => closes.push(f),
		close: () => {
			c.close()
			down()
		},
	}
}

/** Runs `f` when the page is looked at again (back from Messages, unlocked). */
function onReturn(f: () => void): () => void {
	const h = () => document.visibilityState === 'visible' && f()
	document.addEventListener('visibilitychange', h)
	window.addEventListener('online', h)
	return () => {
		document.removeEventListener('visibilitychange', h)
		window.removeEventListener('online', h)
	}
}

/** Keeps the table open under its code until stopped, so the same link always works. */
export function openTable(code: string, on: { conn: (c: Conn) => void; status: (s: Status) => void }): () => void {
	let peer: Peer | null = null
	let stopped = false
	let timer = 0
	const again = (ms: number) => {
		clearTimeout(timer)
		if (!stopped) timer = window.setTimeout(check, ms)
	}
	/** Opens, reopens or leaves alone, whichever it needs. */
	const check = async () => {
		if (stopped || peer?.open) return
		if (peer && !peer.destroyed && peer.disconnected) {
			peer.reconnect()
			return again(8000)
		}
		peer?.destroy()
		try {
			const p = await makePeer(PREFIX + code)
			if (stopped) return p.destroy()
			peer = p
			p.on('open', () => on.status('open'))
			p.on('connection', (c) => c.on('open', () => !stopped && on.conn(wrap(c))))
			p.on('disconnected', () => {
				if (stopped || peer !== p) return
				on.status('trouble')
				again(1500)
			})
			// (after a reload the broker may hold the old line for a while: "unavailable-id" clears by itself)
			p.on('error', (e) => {
				if (stopped || peer !== p || p.open) return
				on.status('trouble')
				p.destroy()
				again(e.type === 'unavailable-id' ? 5000 : 3000)
			})
			again(15000)
		} catch {
			on.status('trouble')
			again(4000)
		}
	}
	on.status('opening')
	void check()
	const off = onReturn(() => void check())
	return () => {
		stopped = true
		clearTimeout(timer)
		off()
		peer?.destroy()
	}
}

/** Connects to a friend's table, and again whenever the line drops, until stopped. */
export function findTable(code: string, on: { conn: (c: Conn) => void; status: (s: Status) => void }): () => void {
	let peer: Peer | null = null
	let conn: Conn | null = null
	let stopped = false
	let timer = 0
	const retry = (ms: number) => {
		clearTimeout(timer)
		if (!stopped) timer = window.setTimeout(attempt, ms)
	}
	const attempt = async () => {
		if (stopped || conn) return
		peer?.destroy()
		try {
			const p = await makePeer()
			if (stopped) return p.destroy()
			peer = p
			const fail = () => {
				if (stopped || peer !== p || conn) return
				on.status('trouble')
				retry(2500)
			}
			p.on('open', () => {
				const c = p.connect(PREFIX + code, { reliable: true })
				c.on('open', () => {
					if (stopped || peer !== p) return c.close()
					clearTimeout(timer)
					const w = wrap(c)
					conn = w
					w.onClose(() => {
						if (conn !== w) return
						conn = null
						if (stopped) return
						on.status('trouble')
						retry(500)
					})
					on.status('open')
					on.conn(w)
				})
				c.on('error', fail)
			})
			p.on('error', fail)
			// a line that never opens: start over
			timer = window.setTimeout(() => {
				fail()
			}, 15000)
		} catch {
			on.status('trouble')
			retry(4000)
		}
	}
	on.status('opening')
	void attempt()
	const off = onReturn(() => !conn && retry(0))
	return () => {
		stopped = true
		clearTimeout(timer)
		off()
		conn?.close()
		peer?.destroy()
	}
}

const BEAT = 5000
/** Closes a line that has gone quiet: a phone that locked never says goodbye. Counts beats, not time, so waking up is fine. */
export function watch(c: Conn, beat: () => void): void {
	let missed = 0
	const t = setInterval(() => {
		if (++missed > 3) c.close()
		else beat()
	}, BEAT)
	c.onMessage(() => (missed = 0))
	c.onClose(() => clearInterval(t))
}
