// Campaign guide entries the game carries out by itself (guide.ts), and the start of a campaign.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, PREBUILT } from '../data/data'
import { dayOpens, finishDay, newCampaign, prebuiltRanger, readAtCamp, startChoices, startUnread, tutorialCampaign, type Campaign } from '../campaign/campaign'
import { apply, guideTest, newDay, type DaySetup } from './engine'
import { ENTRIES, entryDoes, guideSays, type Do } from './guide'
import type { Game } from './types'

const OUTPOST = '01379'
const WOODS = '01340'
const LUNN = '01338'
const campaign = (story?: string) => newCampaign('Test', [prebuiltRanger('UndauntedSeeker', 'Ash')], [], story)
const start = (c: Campaign, more: Partial<DaySetup> = {}): Game =>
	newDay({ seed: 7, day: c.day, rangers: c.rangers, location: c.location, terrain: c.terrain, weather: c.weather, missions: c.missions, rewards: c.rewards, events: c.events, story: c.story, packs: c.expansions, entries: dayOpens(c), ...more })
const missions = (g: Game) => g.missions.map((u) => `${g.inst[u].id}${g.inst[u].side}${g.inst[u].subject ? `:${g.inst[u].subject}` : ''}`)
const onTable = (g: Game, id: string) => Object.values(g.inst).some((i) => i.id === id && i.kind === 'path')
/** Plays on to the first turn, taking option `pick` whenever an entry asks; returns the entries read. */
function open(g: Game, pick = 0): { g: Game; read: string[]; asked: string[][] } {
	const read: string[] = []
	const asked: string[][] = []
	for (let k = 0; k < 60 && g.queue.length; k++) {
		const h = g.queue[0]
		if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') {
			read.push(h.entry)
			g = apply(g, { t: 'guideRead' })
		} else if (h.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
		else if (h.kind === 'ask' && /^Guide entry/.test(h.title)) {
			asked.push(h.options!)
			g = apply(g, { t: 'answer', yes: pick === 0, pick })
		} else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: false, pick: 0 })
		else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, h.min) })
		else assert.fail(`stopped at ${h.kind}`)
	}
	return { g, read, asked }
}

test('a new campaign: entry 1 is done on the campaign page', () => {
	const c = campaign()
	assert.ok(startUnread(c))
	assert.deepEqual(startChoices(c).map((o) => card(o.card).name.split(',')[0]), ['Kal Iver', 'Calypsa'])
	const a = readAtCamp(c, '1', 0)
	assert.deepEqual(a.events, ['STOOD UP TO KAL (day 1)'])
	assert.deepEqual(readAtCamp(c, '1', 1).events, ['IMPRESSED CALYPSA (day 1)'])
	assert.deepEqual(a.missions.map((m) => m.id + m.side), ['01417A'])
	assert.equal(startUnread(a), false)
	const { g, read } = open(start(a))
	assert.deepEqual(missions(g), ['01417A'])
	assert.ok(!read.includes('1'))
	assert.equal(c.missions.length, 0)
})
test('a new campaign started straight away: day 1 opens with entry 1, before the starting hands', () => {
	const c = campaign()
	let g = start(c)
	assert.equal(g.queue[0].kind, 'guide')
	g = apply(g, { t: 'guideRead' })
	const ask = g.queue[0]
	assert.ok(ask.kind === 'ask' && ask.cards?.every((x) => x && CARDS[x]))
	g = apply(g, { t: 'answer', yes: false, pick: 1 })
	assert.equal(g.queue[0].kind, 'mulligan')
	assert.deepEqual(missions(g), ['01417A'])
	const o = open(g)
	assert.equal(o.g.round, 1)
	const n = finishDay(c, apply(o.g, { t: 'endDay', reason: 'test' }))
	assert.deepEqual(n.events, ['IMPRESSED CALYPSA (day 1)'])
	assert.deepEqual(n.missions.map((m) => [m.id, m.day]), [['01417', 1]])
})
test('Legacy of the Ancestors: its own entry 1', () => {
	const c = campaign('LoA')
	assert.equal(startChoices(c).length, 1)
	const a = readAtCamp(c, '1')
	assert.deepEqual([a.weather, a.missions[0].id, a.events.length], ['01374', '03357', 0])
	const { g } = open(start(c, { under: { id: '03249' } }))
	assert.deepEqual(missions(g), ['03357A'])
	assert.equal(g.inst[g.weather[0]].id, '01374')
	assert.ok(g.inst[g.weather[0]].tokens > 0)
})
test('campaigns already under way, and the lesson, are not sent back to entry 1', () => {
	const c = campaign()
	assert.deepEqual(dayOpens({ ...c, missions: [{ id: '01417', side: 'A', day: 1, note: '', boxes: 0 }] }), [])
	assert.deepEqual(dayOpens({ ...c, day: 3, history: [{ day: 1, summary: '' }] }), ['94.1'])
	assert.deepEqual(dayOpens(tutorialCampaign('Ash')), [])
})
test('Northern Outpost: The Deep Woods, then look for Lunn', () => {
	const c = { ...campaign(), day: 5, location: OUTPOST, history: [{ day: 4, summary: '' }] }
	const { g, asked } = open(start(c))
	assert.ok(onTable(g, WOODS))
	assert.equal(asked.length, 1)
	assert.deepEqual(missions(g), [`01429A:${LUNN}`])
	assert.ok(!g.pathDeck.includes(LUNN) && !onTable(g, LUNN))
	const end = apply(g, { t: 'endDay', reason: 'test' })
	const n = finishDay(c, end)
	assert.deepEqual(n.dayEntries, { 8: ['94.7'] })
	assert.equal(n.missions[0].subject, LUNN)
	// the entry already waiting isn't written twice; one whose day has gone doesn't count
	assert.deepEqual(finishDay({ ...c, dayEntries: { 7: ['94.7'] } }, end).dayEntries, { 7: ['94.7'] })
	assert.deepEqual(finishDay({ ...c, dayEntries: { 4: ['94.7'] } }, end).dayEntries, { 4: ['94.7'], 8: ['94.7'] })
	// the next morning there: nothing more to ask
	assert.equal(open(start({ ...n, location: OUTPOST })).asked.length, 0)
})
test('Northern Outpost: not today, or with another Search going', () => {
	const c = { ...campaign(), day: 5, location: OUTPOST, history: [{ day: 4, summary: '' }] }
	const no = open(start(c), 1).g
	assert.deepEqual(missions(no), [])
	assert.ok(!no.pathDeck.includes(LUNN) && !onTable(no, LUNN) && !no.pathDiscard.includes(LUNN))
	assert.deepEqual(no.tracker?.above, [{ day: 8, entry: '94.7' }])
	const busy = open(start({ ...c, missions: [{ id: '01429', side: 'A', subject: '01348', day: 4, note: '', boxes: 0 }] }))
	assert.equal(busy.asked.length, 0)
	assert.deepEqual(missions(busy.g), ['01429A:01348'])
	assert.deepEqual(busy.g.tracker?.above, [{ day: 8, entry: '94.7' }])
	// already rescued
	assert.equal(open(start({ ...c, events: ['Completed: Rescue (Lunn) (day 4)'] })).asked.length, 0)
})
test('Northern Outpost, once fixed up: scout 2 path cards instead of The Deep Woods', () => {
	let g = start({ ...campaign(), day: 5, location: OUTPOST, events: ['Fixed up Northern Outpost'], history: [{ day: 4, summary: '' }] })
	while (g.queue[0].kind !== 'guide') g = apply(g, { t: 'keep', ranger: 0 })
	const h = g.queue[0]
	assert.ok(h.kind === 'guide' && h.entry === '4')
	g = apply(g, { t: 'guideRead' })
	assert.ok(g.queue[0].kind === 'scout' && g.queue[0].cards.length === 2)
	assert.ok(!onTable(g, WOODS))
})
test('Entry 4.1: soothe, discard The Deep Woods and write it down, once', () => {
	const c = { ...campaign(), day: 5, location: OUTPOST, history: [{ day: 4, summary: '' }] }
	const g = structuredClone(open(start(c), 1).g)
	g.rangers[0].fatigue = g.rangers[0].deck.splice(0, 4)
	g.queue.unshift({ kind: 'guide', entry: '4.1', why: 'test', pack: 'Core' })
	const says = guideSays(entryDoes('4.1')!, guideTest(g), g.day)
	assert.equal(says.length, 3)
	const x = apply(g, { t: 'guideRead' })
	assert.equal(x.rangers[0].fatigue.length, 1)
	assert.ok(!onTable(x, WOODS))
	assert.deepEqual(x.tracker?.events, ['FIXED UP NORTHERN OUTPOST'])
	// left unread as the day ends: it still counts
	const late = finishDay(c, apply(g, { t: 'endDay', reason: 'test' }))
	assert.deepEqual(late.events, ['FIXED UP NORTHERN OUTPOST (day 5)'])
	x.queue.unshift({ kind: 'guide', entry: '4.1', why: 'test', pack: 'Core' })
	assert.equal(apply(x, { t: 'guideRead' }).tracker?.events.length, 1)
})
// ---- Mission entries 1.04–1.17 (and 1.50, which sends you to them)
const SPIRE = '01385'
const BIO = '01393'
const FLOOD = '01335'
const SEEKER = '01332'
type M = Campaign['missions'][number]
const on = (id: string, side: 'A' | 'B' = 'A', more: Partial<M> = {}): M => ({ id, side, day: 5, note: '', boxes: 0, ...more })
const under = (more: Partial<Campaign>): Campaign => ({ ...campaign(), day: 5, location: '01380', history: [{ day: 4, summary: '' }], ...more })
/** A turn under way, with this entry just given; `pick` = the option taken each time one is offered. */
function reads(c: Campaign, entry: string, picks: number[] = [], set: (g: Game) => void = () => {}): { g: Game; read: string[]; cards: (string | null)[][] } {
	let g = structuredClone(open(start(c)).g)
	set(g)
	g.queue.unshift({ kind: 'guide', entry, why: 'test', pack: 'Core' })
	const read: string[] = []
	const cards: (string | null)[][] = []
	const p = picks.slice()
	for (let k = 0; k < 20 && g.queue.length && !g.ended; k++) {
		const h = g.queue[0]
		if (h.kind === 'guide') {
			read.push(h.entry)
			g = apply(g, { t: 'guideRead' })
		} else if (h.kind === 'ask') {
			cards.push(h.cards ?? [])
			const o = p.shift() ?? 0
			g = apply(g, { t: 'answer', yes: o === 0, pick: o })
		} else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, h.min) })
		else assert.fail(`stopped at ${h.kind}`)
	}
	return { g, read, cards }
}
const added = (g: Game, id: string) => {
	const uid = g.next++
	g.inst[uid] = { uid, id, side: 'A', exhausted: false, progress: 0, harm: 0, tokens: 0, zone: 'along', owner: null, attachedTo: null, kind: 'path' }
}
const floods = (g: Game) => [...g.pathDeck, ...g.pathDiscard].filter((x) => x === FLOOD).length
const next = (c: Campaign, g: Game) => finishDay(c, g.ended ? g : apply(g, { t: 'endDay', reason: 'test' }))

test('every entry from 1.04 to 1.17 is in the table', () => {
	for (let n = 4; n <= 17; n++) assert.ok(entryDoes(`1.${String(n).padStart(2, '0')}`), `1.${n}`)
})
test('1.04: day 4 brings Rising Waters and writes 94.2 above day 6', () => {
	const c = under({ day: 4 })
	const { g, read } = open(start(c))
	assert.ok(read.includes('1.04'))
	assert.deepEqual(missions(g), ['01419A'])
	assert.deepEqual(next(c, g).dayEntries, { 6: ['94.2'] })
})
test('1.05: the Floods come once the path cards are drawn, by how long it has rained', () => {
	const first = open(start(under({ day: 5, location: '01381', missions: [on('01419')] })))
	assert.ok(first.read.includes('1.05'))
	assert.equal(floods(first.g), 2)
	const log = first.g.log.join('|')
	assert.ok(log.indexOf('Round 1: path cards') < log.indexOf('2 Floods are shuffled'))
	assert.equal(first.g.afterDraw, undefined)
	const later = open(start(under({ day: 5, location: '01381', missions: [on('01419', 'A', { day: 4 })] }))).g
	assert.equal(floods(later), 1)
	const f = Object.values(later.inst).find((i) => i.id === FLOOD)!
	assert.ok(f.attachedTo != null && later.inst[f.attachedTo].kind === 'path')
	// that place is done already
	const done = open(start(under({ day: 5, location: '01381', missions: [on('01419', 'A', { boxes: 1, checked: ['01381'] })] }))).g
	assert.equal(floods(done) + Object.values(done.inst).filter((i) => i.id === FLOOD).length, 0)
})
test('1.06: the flood wins: bubble, tracker, and the day ends', () => {
	const c = under({ location: '01381', missions: [on('01419')] })
	const { g } = reads(c, '1.06')
	assert.ok(g.ended && !g.ended.camp)
	const n = next(c, g)
	assert.deepEqual(n.events, ['GOLDEN SHORE FLOODED (day 5)'])
	assert.deepEqual([n.missions[0].boxes, n.missions[0].checked], [1, ['01381']])
	assert.equal(n.location, '01381')
	const away = reads(under({ missions: [on('01424', 'B')] }), '1.06')
	assert.deepEqual(away.read, ['1.06', '1.22'])
	assert.ok(!away.g.ended)
})
test('1.07: soothe 2; with all three places done, off to Spire', () => {
	const tired = (g: Game) => void (g.rangers[0].fatigue = g.rangers[0].deck.splice(0, 5))
	const two = reads(under({ missions: [on('01419', 'A', { boxes: 2 })] }), '1.07', [], tired).g
	assert.equal(two.rangers[0].fatigue.length, 3)
	assert.deepEqual(missions(two), ['01419A'])
	const c = under({ missions: [on('01419', 'A', { boxes: 3 })] })
	const n = next(c, reads(c, '1.07').g)
	assert.deepEqual(n.missions.map((m) => [m.id, m.subject]), [['01414', SPIRE]])
	assert.deepEqual(n.dayEntries, { 9: ['94.3'] })
	assert.deepEqual(n.events, ['Completed: Rising Waters (day 5)'])
})
test('1.50 and 1.08: arriving at Spire on the Journey, then Ben or Elder Orlin', () => {
	const c = under({ location: SPIRE, missions: [on('01414', 'A', { subject: SPIRE })] })
	const ben = reads(c, '1.50', [0])
	assert.deepEqual(ben.read, ['1.50', '1.08'])
	assert.deepEqual(ben.cards, [['01325', '01362']])
	assert.deepEqual(missions(ben.g), ['01419B', '01420A'])
	const orlin = next(c, reads(c, '1.50', [1]).g)
	assert.deepEqual(orlin.missions.map((m) => m.id + m.side), ['01419B', '01420B'])
	assert.ok(orlin.events.includes('IMPRESSED ELDER ORLIN (day 5)'))
})
test('1.09 and 1.10: the third sensor or reclaimer starts the Invasion', () => {
	for (const [side, entry] of [['A', '1.09'], ['B', '1.10']] as const) {
		assert.deepEqual(missions(reads(under({ missions: [on('01420', side, { boxes: 2 })] }), entry).g), [`01420${side}`])
		const c = under({ missions: [on('01420', side, { boxes: 3 })] })
		const n = next(c, reads(c, entry).g)
		assert.deepEqual(n.missions.map((m) => m.id + m.side + (m.subject ?? '')), ['01426A', `01414A${BIO}`])
		assert.deepEqual(n.dayEntries, { 12: ['94.4'] })
		assert.deepEqual(n.rewards, side === 'A' ? ['01222'] : [])
	}
})
test('1.11: Nal leaves; the third trail turns into Deeper Motives', () => {
	const c = under({ missions: [on('01421', 'A', { boxes: 1 })] })
	const g = reads(c, '1.11', [], (g) => added(g, '01344')).g
	assert.ok(!onTable(g, '01344'))
	assert.deepEqual(missions(g), ['01421A'])
	const d = under({ missions: [on('01421', 'A', { boxes: 3 })] })
	const n = next(d, reads(d, '1.11').g)
	assert.deepEqual(n.missions.map((m) => [m.id + m.side, m.boxes]), [['01421B', 0]])
	assert.deepEqual(n.dayEntries, { 10: ['94.10'] })
	assert.ok(n.events.includes('Completed: Trail of Vines (day 5)'))
})
test('1.12: four questions, and how the talk ends', () => {
	const c = under({ missions: [on('01421', 'B')] })
	const talk = (picks: number[]) => {
		let g = reads(c, '1.12', picks.slice(0, 1), (g) => (added(g, '01330'), added(g, '01344'))).g
		for (const p of picks.slice(1)) {
			assert.deepEqual(missions(g), ['01421B'])
			g = structuredClone(g)
			g.queue.unshift({ kind: 'guide', entry: '1.12', why: 'test', pack: 'Core' })
			g = apply(apply(g, { t: 'guideRead' }), { t: 'answer', yes: p === 0, pick: p })
		}
		assert.ok(!onTable(g, '01330') && !onTable(g, '01344'))
		const n = next(c, g)
		assert.deepEqual([n.missions.length, n.rewards], [0, ['01215']])
		return n.events
	}
	assert.ok(talk([1, 1, 0, 1]).includes('BEFRIENDED THE VERDESSIAN (day 5)'))
	assert.ok(talk([0, 0, 0, 1]).includes('ANGERED THE VERDESSIAN (day 5)'))
	assert.deepEqual(talk([0, 1, 0, 1]), ['Completed: Deeper Motives (day 5)'])
})
test('1.13 and 1.14: the Biological Outpost', () => {
	const trip = on('01414', 'A', { subject: BIO })
	const go = (more: M[], events: string[], picks: number[] = []) => {
		const c = under({ location: BIO, missions: [trip, ...more], events })
		const r = reads(c, '1.50', picks)
		return { ...r, n: next(c, r.g) }
	}
	// the Verdessian first: the Journey stays
	const wait = go([on('01419', 'B')], [], [0])
	assert.deepEqual(wait.read, ['1.50', '1.13'])
	assert.deepEqual(missions(wait.g), [`01414A:${BIO}`, '01419B'])
	const no = go([on('01421', 'A')], ['Completed: Sensor Network (day 4)'], [1])
	assert.deepEqual(no.read, ['1.50', '1.13', '1.14'])
	assert.deepEqual([missions(no.g), no.n.rewards], [['01422A'], []])
	const secret = go([], ['Completed: Secret Invasion (day 4)', 'BEFRIENDED THE VERDESSIAN (day 4)'])
	assert.equal(secret.cards.length, 0)
	assert.deepEqual([missions(secret.g), secret.n.rewards], [['01422B'], ['01222']])
	const late = go([], ['Completed: Secret Invasion (day 4)', 'SURPRISED BY THE INVASION (day 4)'])
	assert.deepEqual([missions(late.g), late.n.rewards], [['01422A'], []])
})
test('1.15: let the reclaimer go, or follow it and camp at The Rings of the Moon', () => {
	const c = under({ missions: [on('01422')] })
	const stay = reads(c, '1.15', [0]).g
	assert.ok(!stay.ended)
	assert.deepEqual(missions(stay), ['01422A'])
	const n = next(c, reads(c, '1.15', [1]).g)
	assert.deepEqual([n.location, n.terrain, n.camped, n.day], ['01400', 'ravine', true, 6])
	assert.deepEqual(n.missions.map((m) => m.id + m.side), ['01422B'])
	// gained and completed on the same day: still written down
	const both = finishDay(under({}), Object.assign(structuredClone(stay), { completed: [{ id: '01422', side: 'A', gained: true }], missions: [] }))
	assert.deepEqual(both.events, ['Completed: Find the Nest (day 5)'])
})
test('1.16: the nest at the Alluvial Ruins, without the Invasion setup', () => {
	const { g, read } = open(start(under({ location: '01410', missions: [on('01422', 'B'), on('01426', 'A')] })))
	assert.ok(read.includes('1.16'))
	assert.ok(onTable(g, '01333'))
	assert.equal([...g.pathDeck, ...g.pathDiscard, ...Object.values(g.inst).map((i) => i.id)].filter((x) => x === SEEKER).length, 3)
})
test('1.17: Reclaimer Mucus, on to Meadow, and Ben Amon goes home', () => {
	const c = under({ missions: [on('01422', 'B')] })
	const { g } = reads(c, '1.17', [], (g) => added(g, '01325'))
	assert.ok(!onTable(g, '01325') && !g.pathDiscard.includes('01325'))
	const n = next(c, g)
	assert.deepEqual(n.missions.map((m) => [m.id, m.subject]), [['01414', '01397']])
	assert.deepEqual(n.rewards, ['01207'])
})
test('the table names real cards', () => {
	const look = (d: Do): string[] => [...('id' in d ? [d.id] : []), ...(d.do === 'if' ? [...d.then, ...(d.else ?? [])].flatMap(look) : []), ...(d.do === 'afterDraw' ? d.then.flatMap(look) : []), ...(d.do === 'choose' ? d.options.flatMap((o) => [o.card, ...o.then.flatMap(look)]) : [])]
	for (const book of Object.values(ENTRIES)) for (const list of Object.values(book)) for (const id of list.flatMap(look)) assert.ok(CARDS[id], id)
	assert.ok(PREBUILT.UndauntedSeeker)
	assert.equal(entryDoes('3'), null)
})
