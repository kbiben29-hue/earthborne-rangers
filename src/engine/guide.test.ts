// Campaign guide entries the game carries out by itself (guide.ts), and the start of a campaign.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT } from '../data/data'
import { dayOpens, finishDay, newCampaign, prebuiltRanger, readAtCamp, startChoices, startUnread, tutorialCampaign, type Campaign } from '../campaign/campaign'
import { apply, guideTest, newDay, setAll, type DaySetup } from './engine'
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
	assert.deepEqual(away.read.slice(0, 2), ['1.06', '1.22'])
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
test('every entry from 1.18 to 1.33 is in the table', () => {
	for (let n = 18; n <= 33; n++) assert.ok(entryDoes(`1.${n}`), `1.${n}`)
	assert.ok(entryDoes('1.29a') && entryDoes('1.29b'))
})
const names = (c: Campaign) => c.missions.map((m) => m.id + m.side + (m.subject ? `:${m.subject}` : ''))
const HOME = '01414A:01378'
const path = (g: Game, id: string) => g.pathDeck.filter((x) => x === id).length
const everywhere = (g: Game, id: string) => [...g.pathDeck, ...g.pathDiscard, ...Object.values(g.decks ?? {}).flat(), ...Object.values(g.inst).map((i) => i.id)].filter((x) => x === id).length
test('1.18: Meadow gives Remove the Reclaimers', () => {
	const c = under({ location: '01397', missions: [on('01414', 'A', { subject: '01397' })] })
	const r = reads(c, '1.50')
	assert.deepEqual(r.read, ['1.50', '1.18'])
	assert.deepEqual(missions(r.g), ['01423A'])
})
test('1.19: Aell, snapped at or inspired; Worm Food is given up', () => {
	const c = under({ missions: [on('01424'), on('01425')] })
	for (const [k, t] of ['BROWBEAT AELL', 'INSPIRED AELL'].entries()) {
		const n = next(c, reads(c, '1.19', [k]).g)
		assert.deepEqual(names(n), ['01414A:01410'])
		assert.ok(n.events.includes(`${t} (day 5)`))
	}
})
test('1.20 and 1.21: rest first, then the flood in the morning', () => {
	const c = under({ location: '01410', terrain: 'river', missions: [on('01414', 'A', { subject: '01410' })] })
	const rest = reads(c, '1.50', [0]).g
	assert.ok(rest.ended?.camp)
	// the night's rest doesn't fail the mission it just gave
	assert.ok(!rest.ended?.entries?.some((e) => e.entry === '1.22'))
	const n = next(c, rest)
	assert.deepEqual([names(n), n.location, n.terrain, n.camped, n.dayEntries], [['01424B'], '01410', 'river', true, { 6: ['1.21'] }])
	const { g, read } = open(start(n))
	assert.equal(read[0], '1.21')
	assert.ok(!read.includes('74'))
	assert.equal(g.inst[g.weather[0]].id, '01374')
	assert.ok(onTable(g, '01368') && onTable(g, FLOOD))
	assert.deepEqual([SEEKER, '01334', '01333'].map((id) => everywhere(g, id)), [5, 2, 1])
	const log = g.log.join('|')
	assert.ok(log.indexOf('Flood is attached') > 0 && log.indexOf('Flood is attached') < log.indexOf('Round 1: path cards'))
	assert.equal(g.afterArrival, undefined)
})
test('1.20: the flood at once, at the end of arrival setup', () => {
	const c = under({ location: '01410', missions: [on('01414', 'A', { subject: '01410' })] })
	const { g, cards } = reads(c, '1.20', [1])
	assert.equal(cards.length, 1)
	assert.deepEqual(missions(g), ['01424B'])
	assert.ok(onTable(g, '01368') && onTable(g, FLOOD) && !g.ended)
	assert.equal(g.inst[g.weather[0]].tokens, card('01374').tokens!.n)
})
test('1.21 with two Rangers: they choose who Aell joins', () => {
	const c = { ...under({ location: '01410', missions: [on('01424', 'B')] }), rangers: [prebuiltRanger('UndauntedSeeker', 'Ash'), prebuiltRanger('VoiceoftheElders', 'Bo')] }
	const g = structuredClone(open(start(c)).g)
	g.queue.unshift({ kind: 'guide', entry: '1.21', why: 'test', pack: 'Core' })
	const a = apply(g, { t: 'guideRead' })
	assert.deepEqual(a.queue[0].kind === 'choose' && a.queue[0].options, a.rangers.map((R) => R.roleUid))
	const b = apply(a, { t: 'choose', uids: [a.rangers[1].roleUid] })
	const aell = Object.values(b.inst).find((i) => i.id === '01368')!
	assert.deepEqual([aell.zone, aell.owner], ['reach', 1])
})
test('1.22: swept away in the middle of the day: on to Tumbledown, without Aell', () => {
	const c = under({ location: '01410', missions: [on('01424', 'B'), on('01423'), on('01426', 'B'), on('01429', 'A', { subject: LUNN })] })
	const { g, read } = reads(c, '1.06', [], (g) => (added(g, '01368'), added(g, SEEKER), added(g, FLOOD)))
	assert.deepEqual(read.slice(0, 2), ['1.06', '1.22'])
	assert.equal(g.inst[g.location].id, '01413')
	assert.equal(g.terrain, 'mountain_pass')
	assert.ok(!onTable(g, '01368') && !g.ended)
	const n = next(c, g)
	assert.deepEqual(names(n).sort(), [HOME, `01429A:${LUNN}`].sort())
	for (const e of ['RECLAIMERS WASHED AWAY', 'AELL LOST', 'Completed: Washed away']) assert.ok(n.events.some((x) => x.startsWith(e)), e)
	assert.equal(everywhere(start({ ...n, location: '01408', terrain: 'swamp' }), '01368'), 0)
	assert.equal(everywhere(start({ ...c, location: '01408', terrain: 'swamp', missions: [] }), '01368'), 1)
})
test('Washed Away: Aell cleared by harm is entry 1.22, by progress his own', () => {
	for (const [what, entry] of [['harm', '1.22'], ['progress', '74']] as const) {
		const g = structuredClone(open(start(under({ location: '01410', missions: [on('01424', 'B')] }))).g)
		added(g, '01368')
		const x = apply(g, { t: 'manual', op: { op: 'tokens', uid: g.next - 1, what, delta: 20 } })
		assert.ok(x.queue.some((q) => q.kind === 'guide' && q.entry === entry))
	}
})
test('1.22 as the day ends: the game does it, and tomorrow starts at Tumbledown', () => {
	const c = under({ location: '01410', missions: [on('01424', 'B')] })
	const g = apply(open(start(c)).g, { t: 'endDay', reason: 'test' })
	assert.ok(g.ended?.entries?.some((e) => e.entry === '1.22'))
	const n = next(c, g)
	assert.deepEqual([names(n), n.location, n.terrain], [[HOME], '01413', 'mountain_pass'])
	assert.ok(n.events.includes('AELL LOST (day 5)'))
})
test('1.23: washed away: Aell goes home, and the Reclaimers and Floods with him', () => {
	const c = under({ location: '01410', missions: [on('01424', 'B'), on('01423')] })
	const { g } = reads(c, '1.23', [], (g) => (added(g, '01368'), added(g, SEEKER), added(g, FLOOD), g.pathDeck.push(FLOOD)))
	assert.ok(![SEEKER, FLOOD, '01368'].some((id) => onTable(g, id)))
	assert.equal(floods(g), 0)
	assert.deepEqual(missions(g), [HOME])
	const n = next(c, g)
	assert.ok(n.events.includes('AELL REDEEMED (day 5)') && !n.events.some((e) => /AELL LOST/.test(e)))
})
test('1.24: both amplifiers set, off to the Marsh; Lost Brother is given up', () => {
	const one = under({ missions: [on('01425', 'A', { boxes: 1 })] })
	assert.deepEqual(missions(reads(one, '1.24').g), ['01425A'])
	const two = under({ missions: [on('01425', 'A', { boxes: 2 }), on('01424')] })
	assert.deepEqual(missions(reads(two, '1.24').g), ['01414A:01408'])
})
test('1.25 and 1.26: the lure, now or in the morning', () => {
	const c = under({ location: '01408', terrain: 'swamp', missions: [on('01414', 'A', { subject: '01408' })] })
	const now = reads(c, '1.50', [1])
	assert.deepEqual(now.read, ['1.50', '1.25'])
	assert.ok(onTable(now.g, '01371'))
	assert.equal(everywhere(now.g, SEEKER), 5)
	const rest = reads(c, '1.25', [0]).g
	assert.ok(!rest.ended?.entries?.some((e) => e.entry === '1.28'))
	const n = next(c, rest)
	assert.deepEqual([names(n), n.dayEntries], [['01425B'], { 6: ['1.26'] }])
	const { g, read } = open(start(n))
	assert.ok(onTable(g, '01371') && !read.includes('76'))
	assert.equal(everywhere(g, SEEKER), 5)
})
test('1.27 and 1.28: Gruesome Feast, won and lost', () => {
	const c = under({ missions: [on('01425', 'B'), on('01423')] })
	const won = next(c, reads(c, '1.27').g)
	assert.deepEqual(names(won), [HOME])
	assert.ok(won.events.includes('KASENDE ALMOST SMILED (day 5)') && !won.events.some((e) => /KASENDE LOST/.test(e)))
	const lost = next(c, open(start(c)).g)
	assert.deepEqual(names(lost), [HOME])
	assert.ok(lost.events.includes('KASENDE LOST (day 5)') && lost.events.includes('RECLAIMERS CONSUMED (day 5)'))
	const there = { location: '01413', terrain: 'river' }
	assert.equal(everywhere(start({ ...lost, ...there }), '01371'), 0)
	assert.equal(everywhere(start({ ...won, ...there }), '01371'), 1)
})
test('1.29: Spire Under Attack!, rested or not', () => {
	const c = under({ location: SPIRE, terrain: 'woods', missions: [on('01427', 'A', { boxes: 2 })] })
	const now = reads(c, '1.29', [1])
	assert.equal(now.cards.length, 1)
	assert.deepEqual(missions(now.g), ['01427B'])
	assert.equal(now.g.decks!.Spire.filter((x) => x === SEEKER).length, 5)
	assert.equal(path(now.g, SEEKER), 0)
	assert.ok(onTable(now.g, '01333'))
	const n = next(c, reads(c, '1.29', [0]).g)
	assert.deepEqual([names(n), n.dayEntries, n.location], [['01427B'], { 6: ['1.29a'] }, SPIRE])
	assert.ok(!n.events.some((e) => /SPIRE FALLEN/.test(e)))
	const { g } = open(start(n))
	assert.equal(g.decks!.Spire.filter((x) => x === SEEKER).length, 5)
	assert.ok(onTable(g, '01333'))
	// 94.6 comes tomorrow: no time to rest; three bubbles: 2 fatigue first (then soothed)
	let last = structuredClone(open(start(under({ ...c, missions: [on('01427', 'A', { boxes: 3 })] }), { tomorrow: ['94.6'] })).g)
	last.queue.unshift({ kind: 'guide', entry: '1.29', why: 'test', pack: 'Core' })
	assert.ok(guideSays(entryDoes('1.29')!, guideTest(last), 5).some((s) => /2 fatigue/.test(s)))
	last = apply(last, { t: 'guideRead' })
	assert.equal(last.queue.filter((q) => q.kind === 'ask').length, 0)
	assert.deepEqual(missions(last), ['01427B'])
	assert.ok(last.log.some((l) => /suffers 2 fatigue/.test(l)))
})
test('1.30 and 1.31: Spire falls, with everyone out or not', () => {
	const c = under({ location: SPIRE, missions: [on('01427', 'B')] })
	for (const n of [next(c, reads(c, '1.30').g), next(c, open(start(c)).g)]) {
		assert.deepEqual(names(n), [HOME])
		assert.equal(n.events.filter((e) => e === 'SPIRE FALLEN (day 5)').length, 1)
	}
})
test('1.32: the report at Lone Tree Station, also straight after 1.27', () => {
	const c = under({ location: '01378', missions: [on('01414', 'A', { subject: '01378' })] })
	const r = reads(c, '1.50')
	assert.deepEqual(r.read, ['1.50', '1.32'])
	const n = next(c, r.g)
	assert.deepEqual([names(n), n.camped, n.location], [['01423B'], true, '01378'])
	const d = under({ location: '01378', missions: [on('01425', 'B')] })
	assert.deepEqual(names(next(d, reads(d, '1.27').g)), ['01423B'])
	// camping there: the day has ended, and the game still does both
	const g = structuredClone(open(start(d)).g)
	g.unread = [{ entry: '1.27', why: 'test', pack: 'Core' }]
	const camp = next(d, g)
	assert.deepEqual(names(camp), ['01423B'])
	assert.ok(!camp.events.some((e) => /KASENDE LOST/.test(e)))
})
test('1.33: The Valley’s Secrets, once all thirteen are written, by the game or by hand', () => {
	const all = ['Met an Interloper', 'SPOKE WITH A SPIRIT (day 9)', 'Found the Perfect Fishing Spot', "Proved Silaro's Hypothesis", 'Seen a Person Fly', 'Erected a Mighty Statue', 'DISCOVERED THE PHILOSOPHER’S HONEY (day 12)', 'Carved a Dolewood Canoe', 'Celebrated the Harvest Festival', 'Faced Your Deepest Fears', 'Pruned the Hydraworm', 'Witnessed a Masterpiece', 'Found Tala a Home']
	const m = [on('01423', 'B')]
	assert.ok(!open(start(under({ missions: m, events: all.slice(1) }))).read.includes('1.33'))
	const c = under({ missions: m, events: all })
	const { g, read } = open(start(c))
	assert.equal(read.filter((e) => e === '1.33').length, 1)
	const n = next(c, g)
	assert.deepEqual([names(n), n.rewards], [[], ['01230']])
	assert.ok(n.events.includes('Completed: The Valley’s Secrets (day 5)'))
})
// ---- Lure, Search and Rescue; the locations
const QUIET = '01327'
const KASENDE = '01371'
const has = (g: Game, id: string) => Object.values(g.inst).find((i) => i.id === id && i.kind === 'path')
const at = (location: string, day = 5, more: Partial<Campaign> = {}) => under({ location, day, history: [{ day: day - 1, summary: '' }], ...more })
/** Someone who came along, with Helping Hand on them. */
const helping = (id: string) => (g: Game) => {
	added(g, id)
	const uid = g.next++
	g.inst[uid] = { uid, id: '01415', side: 'A', exhausted: false, progress: 0, harm: 0, tokens: 0, zone: 'attached', owner: null, attachedTo: uid - 1, kind: 'mission' }
	g.missions.push(uid)
}
/** Puts challenge cards with these icons on top; `swap` = with the reshuffle icon. */
const stackIcons = (g: Game, ...want: [sym: string, swap?: boolean][]) => {
	const all = [...g.challenge, ...g.challengeDiscard.splice(0)]
	const top = want.map(([sym, swap]) => all.splice(all.findIndex((c) => CHALLENGE[c].symbol === sym && !!CHALLENGE[c].reshuffle === !!swap), 1)[0])
	g.challenge = [...top, ...all]
}
test('1.42: Lure turns to Confront once, the predator comes, and understanding the Mulcher helps', () => {
	for (const wise of [true, false]) {
		const c = under({ missions: [on('01428', 'A', { subject: QUIET })], events: wise ? ['Understood the Mulcher (day 2)'] : [] })
		const { g } = reads(c, '1.42', [], (x) => {
			// as on arrival: the job that sends you there still means to turn the mission (saves from before this did)
			x.jobs = [{ title: 'Lure', eff: { text: '', pre: [], steps: [{ k: 'flip', to: { r: 'self' } }], auto: true }, src: x.missions[0], ranger: 0, effort: 0, target: null, that: null, stage: 'steps', i: 0, picks: {} }]
		})
		assert.deepEqual(missions(g), [`01428B:${QUIET}`])
		assert.equal(has(g, QUIET)!.zone, 'reach')
		assert.equal(has(g, QUIET)!.progress, wise ? 2 : 0)
		// not dealt with today: it's still Lure on the tracker
		assert.deepEqual(names(next(c, g)), [`01428A:${QUIET}`])
	}
})
test('1.43 and 1.44: the predator is befriended or killed, and never comes back', () => {
	for (const [entry, subject, reward] of [['1.43', QUIET, '01209'], ['1.43', '01326', '01217'], ['1.43', '01328', '01202'], ['1.44', QUIET, '01201'], ['1.44', '01326', '01210'], ['1.44', '01328', '01202']]) {
		const c = under({ missions: [on('01428', 'B', { subject })] })
		const { g } = reads(c, entry, [], (x) => added(x, subject))
		assert.deepEqual(missions(g), [])
		assert.ok(!setAll(g, 'The Valley').includes(subject))
		const n = next(c, g)
		assert.deepEqual([names(n), n.rewards], [[], [reward]])
		assert.ok(!setAll(start(n), 'The Valley').includes(subject))
		assert.ok(setAll(start(n), 'The Valley').length > 10)
	}
	// clearing it on the table: out of play, not in the path discard
	const c = under({ missions: [on('01428', 'B', { subject: QUIET })] })
	let g = structuredClone(open(start(c)).g)
	if (!has(g, QUIET)) added(g, QUIET)
	g = apply(g, { t: 'manual', op: { op: 'tokens', uid: has(g, QUIET)!.uid, what: 'progress', delta: 30 } })
	const o = open(g)
	assert.ok(o.read.includes('1.43'))
	assert.equal(everywhere(o.g, QUIET), 0)
})
test('1.45: found in time, or with a predator about', () => {
	for (const [day, wild] of [[5, 0], [3, 1]]) {
		const c = under({ missions: [on('01429', 'A', { subject: LUNN, day })] })
		const { g } = reads(c, '1.45', [], (x) => {
			for (const i of Object.values(x.inst)) if (i.kind === 'path') delete x.inst[i.uid]
			x.pathDeck = ['01340', '01326', ...x.pathDeck.filter((id) => !/Predator/.test(card(id).traits ?? ''))]
		})
		assert.equal(onTable(g, '01326') ? 1 : 0, wild)
		assert.deepEqual(missions(g), [`01429B:${LUNN}`])
		assert.equal(g.inst[g.missions[0]].attachedTo, has(g, LUNN)!.uid)
		const n = next(c, g)
		assert.deepEqual([names(n), n.missions[0].day], [[`01429B:${LUNN}`], 5])
		// the next morning: 1.47 leaves nothing to do by hand
		const morning = open(start({ ...n, location: '01380' }))
		assert.ok(morning.read.includes('1.47'))
		assert.equal(morning.g.inst[morning.g.missions[0]].attachedTo, has(morning.g, LUNN)!.uid)
	}
	// the goal met on the table: turned once, not twice
	const c = under({ missions: [on('01429', 'A', { subject: LUNN })] })
	const g = structuredClone(open(start(c)).g)
	g.inst[g.missions[0]].tokens = 4
	assert.deepEqual(missions(open(apply(g, { t: 'manual', op: { op: 'tokens', uid: g.location, what: 'progress', delta: 1 } })).g), [`01429B:${LUNN}`])
})
test('1.46: safe at a Ranger Station', () => {
	for (const [subject, name] of [[LUNN, 'LUNN'], ['01348', 'VIRA'], [KASENDE, 'KASENDE']]) {
		const c = under({ missions: [on('01429', 'B', { subject })] })
		const r = reads(c, '1.46')
		assert.equal(has(r.g, subject), undefined)
		assert.deepEqual(r.read, ['1.46'])
		const n = next(c, r.g)
		assert.deepEqual(names(n), [])
		assert.ok(n.events.includes(`SAVED ${name} (day 5)`))
	}
	const k = under({ missions: [on('01429', 'B', { subject: KASENDE }), on('01423')] })
	assert.deepEqual(reads(k, '1.46').read, ['1.46', '76.1'])
})
test('floods leave damage at White Sky, Golden Shore and Kobo’s Market', () => {
	for (const [place, name, entry] of [['01377', 'WHITE SKY', '3.1'], ['01381', 'GOLDEN SHORE', '12.2'], ['01386', 'KOBO’S MARKET', '16.2']]) {
		const wet = open(start(at(place, 9, { events: [`${name} FLOODED (day 5)`] })))
		assert.ok(wet.read.includes(entry), entry)
		assert.ok(onTable(wet.g, '01336'))
		assert.ok(!open(start(at(place, 9))).read.includes(entry))
	}
})
test('White Sky under the waning moon: up to three humans of the Valley, picked as cards', () => {
	const c = at('01377', 15)
	const plain = open(start(at('01377', 14)))
	assert.ok(!plain.read.includes('3.2'))
	const o = open(start(c))
	assert.ok(o.read.includes('3.2'))
	assert.equal(o.asked.length, 3)
	assert.ok(o.asked[0].length > o.asked[1].length && o.asked[0].at(-1) === 'Done')
	const human = (id: string) => /Human/.test(card(id).traits ?? '') && card(id).set === 'The Valley'
	assert.equal([...o.g.pathDeck, ...Object.values(o.g.inst).map((i) => i.id)].filter(human).length, 3)
	// or nobody
	const none = open(start(c), 99)
	assert.equal(none.asked.length, 1)
})
test('Meadow’s festival: no setup, no path card, a partner each', () => {
	const MEADOW = '01397'
	const c = at(MEADOW, 6, { rangers: [prebuiltRanger('UndauntedSeeker', 'Ash'), prebuiltRanger('VoiceoftheElders', 'Bryn')] })
	const { g, read, asked } = open(start(c), 2)
	assert.ok(read.includes('8.2'))
	assert.equal(asked.length, 2)
	assert.equal(g.round, 1)
	const table = Object.values(g.inst).filter((i) => i.kind === 'path')
	const partners = table.filter((i) => /Human/.test(card(i.id).traits ?? ''))
	assert.equal(table.length, 3)
	assert.equal(partners.length, 2)
	for (const [k, R] of g.rangers.entries()) assert.equal(g.inst[R.token!].owner, k)
	assert.ok(onTable(g, '01331'))
	assert.equal(path(g, '01328'), 1)
	assert.ok(!g.noDraw)
	// celebrated already, or another day: the usual setup
	assert.ok(open(start({ ...c, events: ['CELEBRATED THE HARVEST FESTIVAL (day 6)'], day: 12 })).read.includes('8.1'))
	const usual = open(start({ ...c, day: 7 }))
	assert.ok(!usual.read.includes('8.2') && !onTable(usual.g, '01331'))
	// the predator is gone once its Lure is done
	assert.equal(path(open(start({ ...c, events: ['Completed: Confront (Ol’ Bloody Clicker) (day 3)'.replace('’', "'")] })).g, '01328'), 0)
})
test('Tumbledown: Kasende stays out until you look for her', () => {
	const TUMBLEDOWN = '01413'
	assert.equal(everywhere(open(start(at(TUMBLEDOWN))).g, KASENDE), 0)
	assert.equal(everywhere(open(start(at(TUMBLEDOWN, 5, { events: [`Completed: Rescue (Kasende) (day 4)`] }))).g, KASENDE), 1)
})
test('the swamp ruins: a way on, or the Topographone', () => {
	const away = reads(at('01380'), '9.2', [], (x) => added(x, '01316'))
	assert.equal(has(away.g, '01316')!.exhausted, true)
	const c = at('01408')
	const r = reads(c, '9.2')
	assert.deepEqual(r.read, ['9.2', '9.3'])
	assert.deepEqual(next(c, r.g).rewards, ['01208'])
	assert.deepEqual(next(c, reads(c, '23.1').g).rewards, ['01224'])
})
test('Helping Hand kept: Ar Tel, Nal and Dace', () => {
	for (const [place, entry, sub, who, reward, event] of [
		['01381', '12', '12.1', '01347', '01211', 'FOUND THE PERFECT FISHING SPOT'],
		['01386', '16', '16.1', '01344', '01225', 'SPOKE WITH A SPIRIT'],
		['01394', '19', '19.1', '01361', '01205', 'SEEN A PERSON FLY'],
	]) {
		const c = at(place)
		const r = reads(c, entry, [], helping(who))
		assert.deepEqual(r.read, [entry, sub])
		assert.deepEqual(missions(r.g), [])
		assert.equal(has(r.g, who), undefined)
		const n = next(c, r.g)
		assert.deepEqual([n.rewards, n.events], [[reward], [`${event} (day 5)`]])
	}
})
test('The High Basin with Lyn: a Rotting Dolewood, only from the path deck', () => {
	const c = at('01390')
	for (const there of [true, false]) {
		const { g, read } = reads(c, '18', [], (x) => {
			helping('01354')(x)
			for (const i of Object.values(x.inst)) if (i.id === '01287') delete x.inst[i.uid]
			x.pathDeck = [...x.pathDeck.filter((id) => id !== '01287'), ...(there ? ['01287'] : [])]
		})
		assert.deepEqual(read, ['18', '18.1'])
		assert.equal(onTable(g, '01287'), there)
	}
})
test('24.1: the night on Greenbriar Knoll', () => {
	const c = at('01395', 5, { rangers: [prebuiltRanger('UndauntedSeeker', 'Ash'), prebuiltRanger('VoiceoftheElders', 'Bryn')] })
	let g = structuredClone(open(start(c)).g)
	helping('01365')(g)
	g.lead = 0
	const energy = g.rangers[0].energy.AWA
	const hurt = g.rangers[1].injuries
	g.queue.unshift({ kind: 'guide', entry: '24', why: 'test', pack: 'Core' })
	g = apply(apply(g, { t: 'guideRead' }), { t: 'guideRead' })
	const total = g.challenge.length + g.challengeDiscard.length
	g = structuredClone(g)
	stackIcons(g, ['sun'], ['crest'], ['sun', true], ['crest'], ['mountain'], ['mountain'])
	const draw = () => (g = apply(g, { t: 'answer', yes: true, pick: 0 }))
	draw() // Ash: sun
	draw() // Bryn: crest
	draw() // Ash: sun with the reshuffle icon: in front of whom?
	const who = g.queue[0]
	assert.ok(who.kind === 'ask' && who.options?.length === 2 && who.cards?.every((x) => x && card(x).type === 'Role'))
	draw() // kept: a pair
	assert.ok(g.rewards.includes('01221'))
	draw() // Bryn: a pair of crests
	assert.equal(g.rangers[1].injuries, hurt + 1)
	draw() // Ash: mountain
	draw() // Ash again (Bryn is out): a pair
	assert.equal(g.rangers[0].energy.AWA, energy + 1)
	const scout = g.queue[0]
	assert.ok(scout.kind === 'scout' && scout.ranger === 0 && scout.cards.length === 6)
	g = apply(g, { t: 'scouted', top: scout.cards, bottom: [] })
	assert.ok(g.queue[0].kind === 'ask')
	g = apply(g, { t: 'answer', yes: false, pick: 1 })
	assert.equal(g.challenge.length + g.challengeDiscard.length, total)
	assert.equal(new Set(g.challenge).size, total)
	assert.deepEqual([missions(g), has(g, '01365')], [[], undefined])
	const n = next(c, g)
	assert.deepEqual([n.rewards, n.events], [['01221'], ['FACED YOUR DEEPEST FEARS (day 5)']])
})
test('28.1: two ways through the Terravore', () => {
	const c = at('01403')
	for (const [pick, sym, tired, hurt] of [[0, 'sun', 0, 0], [0, 'mountain', 3, 0], [1, 'mountain', 0, 0], [1, 'crest', 0, 1]] as const) {
		let before = [0, 0]
		const { g } = reads(c, '28.1', [pick], (x) => {
			stackIcons(x, [sym])
			before = [x.rangers[0].fatigue.length, x.rangers[0].injuries]
		})
		if (!hurt) assert.equal(g.rangers[0].fatigue.length - before[0], tired)
		assert.equal(g.rangers[0].injuries - before[1], hurt)
		assert.deepEqual(next(c, g).rewards, ['01223'])
	}
})
test('entries 3–28 and 1.42–1.47 are all in the table; the Legacy guide keeps its own', () => {
	const all = ['1.42', '1.43', '1.44', '1.45', '1.46', '1.47', ...Array.from({ length: 26 }, (_, k) => String(k + 3)), '3.1', '3.2', '4.1', '8.1', '8.2', '9.1', '9.2', '9.3', '12.1', '12.2', '16.1', '16.2', '17.1', '18.1', '19.1', '23.1', '24.1', '28.1']
	for (const e of all) assert.ok(entryDoes(e), e)
	for (const e of ['5', '14', '15', '16', '19', '19.1', '23', '23.1', '24', '24.1', '25']) assert.equal(entryDoes(e, 'Core', 'LoA'), null)
	const g = start(campaign())
	for (const e of all) assert.ok(guideSays(entryDoes(e)!, guideTest(g), 5).every((s) => s && !/undefined/.test(s)), e)
})
test('the table names real cards', () => {
	const look = (d: Do): string[] => [...('id' in d ? [d.id] : []), ...(d.do === 'travel' ? [d.to] : []), ...(d.do === 'if' ? [...d.then, ...(d.else ?? [])].flatMap(look) : []), ...(d.do === 'afterDraw' || d.do === 'afterArrival' || d.do === 'afterwards' ? d.then.flatMap(look) : []), ...(d.do === 'choose' ? d.options.flatMap((o) => [o.card, ...o.then.flatMap(look)]) : [])]
	for (const book of Object.values(ENTRIES)) for (const list of Object.values(book)) for (const id of list.flatMap(look)) assert.ok(CARDS[id], id)
	assert.ok(PREBUILT.UndauntedSeeker)
	assert.equal(entryDoes('39'), null)
})
