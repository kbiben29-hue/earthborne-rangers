import assert from 'node:assert/strict'
import { test } from 'node:test'
import { daySetup, newCampaign, PREBUILT_NAMES, prebuiltRanger, type Campaign } from '../campaign/campaign'
import { newDay, tryApply } from '../engine/engine'
import type { Intent } from '../engine/types'
import { HostTable } from './host'
import { cleanRanger, mayAct, newCode, PROTOCOL, readCode, showCode, type HostMsg, type TableState } from './online'
import type { Conn } from './transport'

/** A line between two ends in this process; messages are copied as JSON, as on the real one. */
function friend(table: HostTable, id: string) {
	const got: HostMsg[] = []
	const msgs: ((m: unknown) => void)[] = []
	const closes: (() => void)[] = []
	let open = true
	const c: Conn = {
		send: (m) => void (open && got.push(JSON.parse(JSON.stringify(m)))),
		onMessage: (f) => msgs.push(f),
		onClose: (f) => closes.push(f),
		close: () => {
			if (!open) return
			open = false
			closes.forEach((f) => f())
		},
	}
	table.connect(c)
	const say = (m: unknown) => msgs.forEach((f) => f(m))
	say({ type: 'hello', id, v: PROTOCOL })
	return {
		say,
		close: c.close,
		got,
		state: () => got.filter((m) => m.type === 'state').at(-1) as TableState,
		errors: () => got.flatMap((m) => (m.type === 'error' ? [m.message] : [])),
		move(it: Intent) {
			say({ type: 'intent', rev: this.state().rev, it })
		},
	}
}
function host(rangers = 2, day = true) {
	const keys = Object.keys(PREBUILT_NAMES)
	let camp: Campaign = newCampaign('Test', Array.from({ length: rangers }, (_, k) => prebuiltRanger(keys[k], `R${k}`)))
	if (day) camp = { ...camp, game: newDay(daySetup(camp, 7)) }
	const past: Campaign[] = []
	const set = (p: Partial<Campaign>) => {
		camp = { ...camp, ...p }
		table.moved()
	}
	const table: HostTable = new HostTable({
		camp: () => camp,
		apply: (it) => {
			const { g, err } = tryApply(camp.game!, it)
			if (err) return err
			past.push(camp)
			set({ game: g })
			return null
		},
		undo: () => void (past.length && set({ game: past.pop()!.game })),
		canUndo: () => past.length > 0,
		addEvent: (t) => set({ events: [...camp.events, t] }),
		unlockReward: (id) => set({ rewards: [...camp.rewards, id] }),
		addMission: () => {},
		addRanger: (r) => set({ rangers: [...camp.rangers, r] }),
		changed: () => {},
	})
	return { table, camp: () => camp, set }
}

test('codes survive being typed or pasted', () => {
	const c = newCode()
	assert.equal(readCode(showCode(c)), c)
	assert.equal(readCode(` ${showCode(c)} `), c)
	assert.equal(readCode(`https://x.y/earthborne-rangers/?join=${c}`), c)
	assert.equal(readCode('nope'), null)
})

test('a friend chooses a Ranger, and each side only plays their own', () => {
	const { table, camp } = host()
	const f = friend(table, 'friend_1')
	assert.deepEqual(f.state().seat, [])
	assert.deepEqual(table.hostSeat(), [0, 1])
	f.say({ type: 'claim', rangers: [0, 1] })
	assert.match(f.errors()[0], /Leave at least one/)
	f.say({ type: 'claim', rangers: [1] })
	assert.deepEqual(f.state().seat, [1])
	assert.deepEqual(table.hostSeat(), [0])
	// starting hands: R0's first, then R1's; entries and their questions come before
	for (let n = 0; camp().game!.queue[0].kind !== 'mulligan' && n < 20; n++)
		if (camp().game!.queue[0].kind === 'guide') {
			f.move({ t: 'guideRead' })
			table.act({ t: 'guideRead' })
		} else assert.equal(table.act({ t: 'answer', yes: true, pick: 0 }), null)
	assert.equal(camp().game!.queue[0].kind, 'mulligan')
	f.move({ t: 'keep', ranger: 0 })
	assert.match(f.errors().at(-1)!, /R0 is played by your friend/)
	assert.equal(table.act({ t: 'keep', ranger: 0 }), null)
	assert.match(table.act({ t: 'keep', ranger: 1 })!, /R1 is played by your friend/)
	f.move({ t: 'keep', ranger: 1 })
	assert.ok(!camp().game!.queue.some((p) => p.kind === 'mulligan'))
	assert.deepEqual(f.state().camp.game!.queue, JSON.parse(JSON.stringify(camp().game!.queue)))
})

test('a move made on an older table is refused, so nothing is done twice', () => {
	const { table, camp } = host()
	const f = friend(table, 'friend_1')
	f.say({ type: 'claim', rangers: [1] })
	const rev = f.state().rev
	const it = { t: 'manual', op: { op: 'drawRanger', ranger: 1, n: 1 } }
	const n = camp().game!.rangers[1].hand.length
	f.say({ type: 'intent', rev, it })
	f.say({ type: 'intent', rev, it })
	assert.equal(camp().game!.rangers[1].hand.length, n + 1)
	assert.match(f.errors()[0], /just changed/)
	f.say({ type: 'undo', rev: f.state().rev })
	assert.equal(camp().game!.rangers[1].hand.length, n)
})

test('a guide entry stays open until both have read it', () => {
	const { table, camp, set } = host()
	const guide = () => set({ game: { ...camp().game!, queue: [{ kind: 'guide', entry: '3', why: 'Test' }, ...camp().game!.queue.filter((p) => p.kind !== 'guide')] } })
	const reading = () => camp().game!.queue[0].kind === 'guide'
	const f = friend(table, 'friend_1')
	f.say({ type: 'claim', rangers: [1] })
	guide()
	table.act({ t: 'guideRead' })
	assert.ok(reading())
	assert.equal(f.state().read, false)
	f.move({ t: 'guideRead' })
	assert.ok(!reading())
	// pressing again goes on without them
	guide()
	f.move({ t: 'guideRead' })
	assert.ok(reading())
	assert.equal(f.state().read, true)
	f.move({ t: 'guideRead' })
	assert.ok(!reading())
	// a friend who drops out isn't waited for
	guide()
	table.act({ t: 'guideRead' })
	f.close()
	assert.ok(!reading())
})

test('dropping out hands the Ranger to the host, and coming back returns it', () => {
	const { table } = host()
	const a = friend(table, 'friend_1')
	a.say({ type: 'claim', rangers: [1] })
	a.close()
	assert.deepEqual(table.hostSeat(), [0, 1])
	const b = friend(table, 'friend_1')
	assert.deepEqual(b.state().seat, [1])
	assert.deepEqual(table.hostSeat(), [0])
	// the same friend again before the old line was noticed dead
	const c = friend(table, 'friend_1')
	assert.deepEqual(c.state().seat, [1])
	assert.equal(table.conns.size, 1)
	c.close()
	// their other device can take over
	const d = friend(table, 'friend_2')
	d.say({ type: 'claim', rangers: [1] })
	assert.deepEqual(d.state().seat, [1])
	assert.deepEqual(table.owners.friend_1, [])
	d.close()
})

test('two friends cannot take the same Ranger', () => {
	const { table } = host(3)
	const a = friend(table, 'friend_1')
	const b = friend(table, 'friend_2')
	a.say({ type: 'claim', rangers: [1] })
	b.say({ type: 'claim', rangers: [1] })
	assert.match(b.errors()[0], /just took/)
	b.say({ type: 'claim', rangers: [2] })
	assert.deepEqual(b.state().taken, [1])
	assert.deepEqual(table.hostSeat(), [0])
	a.close()
	b.close()
})

test('a friend can bring a Ranger between days, not during one', () => {
	const mid = host(1)
	const f = friend(mid.table, 'friend_1')
	const mine = prebuiltRanger('VoiceoftheElders', 'Juniper')
	f.say({ type: 'bring', ranger: mine })
	assert.match(f.errors()[0], /once today is recorded/)
	f.close()
	const { table, camp } = host(1, false)
	const g = friend(table, 'friend_1')
	g.say({ type: 'bring', ranger: mine })
	assert.deepEqual(g.state().seat, [1])
	assert.equal(camp().rangers[1].name, 'Juniper')
	assert.deepEqual(table.hostSeat(), [0])
	g.close()
})

test('every ready-made Ranger can be brought; nonsense cannot', () => {
	for (const k of Object.keys(PREBUILT_NAMES)) assert.ok(cleanRanger(prebuiltRanger(k, 'A')), k)
	const ok = prebuiltRanger('VoiceoftheElders', 'A')
	for (const bad of [null, {}, { ...ok, role: '01373' }, { ...ok, deck: ['zzz'] }, { ...ok, deck: ['constructor'] }, { ...ok, deck: Array(61).fill(ok.deck[0]) }]) assert.equal(cleanRanger(bad), null)
})

test('rubbish from a friend changes nothing', () => {
	const { table, camp } = host()
	const f = friend(table, 'friend_1')
	const before = JSON.stringify(camp())
	for (const m of [null, 5, { type: 'x' }, { type: 'claim', rangers: 'no' }, { type: 'claim', rangers: [9, -1, 'a'] }, { type: 'intent', rev: table.rev, it: null }, { type: 'event', text: 'hi' }, { type: 'undo', rev: 0 }]) f.say(m)
	assert.equal(JSON.stringify(camp()), before)
	assert.ok(mayAct(camp().game!, { t: 'travel', to: 'x', camp: false }, []))
	f.close()
})
