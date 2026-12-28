// Campaign guide entries the game carries out by itself (guide.ts), and the start of a campaign.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT } from '../data/data'
import { dayOpens, finishDay, newCampaign, prebuiltRanger, readAtCamp, startChoices, startUnread, tutorialCampaign, type Campaign } from '../campaign/campaign'
import { apply, guideTest, newDay, putPathInPlay, setAll, type DaySetup } from './engine'
import { CROWN, ENTRIES, entryDoes, guideSays, PARTNERS, partOf, type Do } from './guide'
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
	for (const [what, entry] of [['harm', '1.22'], ['progress', '74.4']] as const) {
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
	// (Nal may be about at Lone Tree Station, with her own mission: entry 45.1)
	const story = (x: Campaign) => names(x).filter((m) => !m.startsWith('01418'))
	assert.deepEqual([story(n), n.camped, n.location], [['01423B'], true, '01378'])
	const d = under({ location: '01378', missions: [on('01425', 'B')] })
	assert.deepEqual(story(next(d, reads(d, '1.27').g)), ['01423B'])
	// camping there: the day has ended, and the game still does both
	const g = structuredClone(open(start(d)).g)
	g.unread = [{ entry: '1.27', why: 'test', pack: 'Core' }]
	const camp = next(d, g)
	assert.deepEqual(story(camp), ['01423B'])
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
	const look = (d: Do): string[] => [...('id' in d && d.id ? [d.id] : []), ...(d.do === 'travel' ? [d.to] : []), ...(d.do === 'if' ? [...d.then, ...(d.else ?? [])].flatMap(look) : []), ...(d.do === 'afterDraw' || d.do === 'afterArrival' || d.do === 'afterwards' ? d.then.flatMap(look) : []), ...(d.do === 'choose' ? d.options.flatMap((o) => [o.card, ...o.then.flatMap(look)]) : [])]
	for (const book of Object.values(ENTRIES)) for (const list of Object.values(book)) for (const id of list.flatMap(look)) assert.ok(id === 'here' || CARDS[id], id)
	assert.ok(PREBUILT.UndauntedSeeker)
	assert.equal(entryDoes('74', 'Core', 'LoA')?.length, 2)
})
// ---- Entries 39–69: the people and features of the location sets
const PARTS: Record<number, number> = { 39: 6, 41: 5, 42: 2, 44: 7, 45: 8, 47: 6, 48: 7, 49: 6, 50: 4, 51: 6, 53: 7, 58: 3, 59: 7, 60: 5, 61: 7, 64: 7, 65: 7, 66: 5, 67: 1, 68: 3, 69: 5 }
const PEOPLE = Array.from({ length: 31 }, (_, k) => k + 39).flatMap((n) => [String(n), ...Array.from({ length: PARTS[n] ?? 0 }, (_, k) => `${n}.${k + 1}`)])
const HAND = '01415'
const KORDO = '01342'
const NAL = '01344'
/** The mulcher has been talked over already, so Kordo and Nal read their usual parts. */
const settled = { missions: [on('01418')] }
/** This card is cleared that way, with a quiet table around it; answers `picks`. */
function clears(c: Campaign, id: string, how: 'progress' | 'harm', picks: number[] = [], set: (g: Game, uid: number) => void = () => {}) {
	const g = structuredClone(open(start(c), 1).g)
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	added(g, id)
	const uid = g.next - 1
	set(g, uid)
	return { uid, ...play(apply(g, { t: 'manual', op: { op: 'tokens', uid, what: how, delta: 20 } }), picks) }
}
function play(g: Game, picks: number[] = []) {
	const read: string[] = []
	const cards: (string | null)[][] = []
	for (let k = 0; k < 30 && g.queue.length && !g.ended; k++) {
		const h = g.queue[0]
		if (h.kind === 'guide') {
			read.push(h.entry)
			g = apply(g, { t: 'guideRead' })
		} else if (h.kind === 'ask') {
			cards.push(h.cards ?? [])
			const o = picks.shift() ?? 0
			g = apply(g, { t: 'answer', yes: o === 0, pick: o })
		} else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(-Math.max(1, h.min)) })
		else if (h.kind === 'pickHand') g = apply(g, { t: 'pickHand', index: h.options[0] })
		else assert.fail(`stopped at ${h.kind}`)
	}
	return { g, read, cards }
}
/** Helping Hand on the one about to clear. */
const helped = (g: Game, uid: number) => {
	const m = g.next++
	g.inst[m] = { uid: m, id: HAND, side: 'A', exhausted: false, progress: 0, harm: 0, tokens: 0, zone: 'attached', owner: null, attachedTo: uid, kind: 'mission' }
	g.missions.push(m)
}
const tired = (g: Game) => void (g.rangers[0].fatigue = g.rangers[0].deck.splice(0, 6))

test('entries 39–69 and all their parts are in the table; the Legacy guide keeps its own', () => {
	assert.equal(PEOPLE.length, 31 + 114)
	const g = start(campaign())
	for (const e of PEOPLE) {
		assert.ok(entryDoes(e), e)
		assert.ok(guideSays(entryDoes(e)!, guideTest(g), 5).every((s) => s && !/undefined/.test(s)), e)
	}
	for (const e of ['42.2', '44.1', '47.4', '58.2', '61.3']) assert.equal(entryDoes(e, 'Core', 'LoA'), null)
	assert.ok(entryDoes('48.6', 'Core', 'LoA'))
	assert.equal(partOf('44', 'Core', 'LoA', () => true), '44')
	for (const [id, [, reward]] of Object.entries(PARTNERS)) assert.ok(CARDS[id] && CARDS[reward], id)
	assert.ok(CARDS[CROWN])
})
test('39: the yeti, met alone or with Kordo along', () => {
	const c = under(settled)
	const a = clears(c, '01339', 'progress')
	assert.deepEqual(a.read, ['39.5'])
	const n = next(c, a.g)
	assert.deepEqual([n.rewards, n.events], [['01219'], ['MET AN INTERLOPER (day 5)']])
	const again = clears(under({ ...settled, events: n.events }), '01339', 'progress', [], (g) => tired(g))
	assert.deepEqual([again.read, again.g.rangers[0].fatigue.length], [['39.4'], 4])
	const k = clears(c, '01339', 'progress', [], (g) => {
		added(g, KORDO)
		helped(g, g.next - 1)
	})
	assert.deepEqual(k.read, ['39.5', '39.6'])
	assert.equal(has(k.g, KORDO), undefined)
	assert.deepEqual(missions(k.g), ['01418A'])
	assert.deepEqual(next(c, k.g).rewards, ['01219', '01203'])
	// Kordo spots the trail as it enters play
	const seen = reads(c, '39.2', [], (g) => {
		added(g, KORDO)
		added(g, '01339')
	})
	assert.deepEqual(seen.read.slice(0, 2), ['39.2', '39.3'])
	assert.equal(has(seen.g, '01339')?.progress ?? 5, 5)
})
test('41: Lunn trades gear for good, with a search first once he has been saved', () => {
	const swap = (events: string[]) =>
		clears(under({ ...settled, events }), LUNN, 'progress', [], (g) => {
			const gear = g.rangers[0].deck.findIndex((id) => card(id).type === 'Gear')
			g.rangers[0].hand = g.rangers[0].deck.splice(gear, 1)
		})
	const a = swap([])
	assert.deepEqual(a.read, ['41.4'])
	assert.equal(a.g.gone?.length, 2)
	assert.equal(a.g.rangers[0].hand.length, 1)
	assert.equal(has(a.g, LUNN), undefined)
	const b = swap(['SAVED LUNN (day 3)'])
	assert.deepEqual(b.read, ['41.3'])
	assert.equal(b.g.rangers[0].hand.length, 2)
	assert.ok(b.cards[0].every((x) => x && CARDS[x]))
})
test('44.1 and 45.1: Kordo and Nal argue once, whoever comes first', () => {
	const c = under({ location: '01378' })
	for (const [who, other, entry] of [[KORDO, NAL, '44.1'], [NAL, KORDO, '45.1']]) {
		for (const pick of [0, 1]) {
			const g = structuredClone(open(start(under(settled))).g)
			for (const u of g.missions.splice(0)) delete g.inst[u]
			for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
			g.pathDeck = [other, ...g.pathDeck.filter((x) => x !== KORDO && x !== NAL)]
			putPathInPlay(g, who, 0, 'draws', 'reach')
			// both numbers waiting: the second opens the part that fits by then
			g.queue.push({ kind: 'guide', entry: who === KORDO ? '45' : '44', why: 'test', pack: 'Core' })
			const r = play(g, [pick])
			assert.equal(r.read[0], who === KORDO ? '44' : '45')
			assert.deepEqual(r.read.slice(1), [entry, '45.4', who === KORDO ? '45.3' : '44.3'])
			assert.deepEqual(missions(r.g), [pick ? '01418A' : '01418B'])
			assert.deepEqual(next(c, r.g).rewards, ['01212'])
			assert.deepEqual([has(r.g, other)?.zone, has(r.g, other)?.owner], ['reach', 0])
		}
	}
})
test('Helping Hand: offered, kept or given back, by every one of them', () => {
	const table: [id: string, offer: string, keep: string, harm: string, soothe: number][] = [
		[KORDO, '44.6', '44.4', '44.7', 2],
		[NAL, '45.7', '45.5', '45.8', 2],
		['01345', '47.3', '47.2', '47.6', 1],
		['01347', '48.6', '48.4', '48.7', 1],
		['01350', '53.5', '53.3', '53.7', 2],
		['01361', '59.6', '59.4', '59.7', 0],
		['01363', '61.6', '61.4', '61.7', 2],
		['01355', '64.6', '64.4', '64.7', 2],
		['01354', '65.6', '65.4', '65.7', 2],
	]
	for (const [id, offer, keep, harm, n] of table) {
		const c = under(settled)
		const yes = clears(c, id, 'progress', [0], tired)
		assert.deepEqual(yes.read, [offer])
		assert.ok(yes.cards[0].every((x) => x && CARDS[x]))
		assert.equal(has(yes.g, id)?.progress, 0, id)
		assert.equal(Object.values(yes.g.inst).find((i) => i.id === HAND)?.attachedTo, yes.uid)
		assert.equal(yes.g.rangers[0].fatigue.length, 6)
		const no = clears(c, id, 'progress', [1], tired)
		assert.equal(has(no.g, id), undefined)
		assert.deepEqual([missions(no.g), no.g.rangers[0].fatigue.length], [['01418A'], 6 - n])
		assert.deepEqual(next(c, no.g).events, id === '01361' ? ['KIND WORDS WITH DACE (day 5)'] : [])
		const on_ = clears(c, id, 'progress', [0], helped)
		assert.deepEqual([on_.read, missions(on_.g), has(on_.g, id)?.progress], [[keep], ['01418A', '01415A'], 0])
		const off = clears(c, id, 'progress', [1], (g, u) => (helped(g, u), tired(g)))
		assert.deepEqual([missions(off.g), has(off.g, id)], [['01418A'], undefined])
		const hurt = clears(c, id, 'harm')
		assert.deepEqual(hurt.read, [harm])
		assert.ok(hurt.g.ended)
	}
	// both copies given away: only “Another time” is left
	const busy = clears(under(settled), KORDO, 'progress', [], (g) => {
		for (const id of [HAND, '01416']) {
			added(g, '01338')
			helped(g, g.next - 1)
			g.inst[g.next - 1].id = id
		}
	})
	assert.deepEqual([busy.cards.length, has(busy.g, KORDO)], [0, undefined])
})
test('Tollin, Seilo and Lyn at the place they wanted to reach; Silaro’s samples; Hy’s stew', () => {
	for (const [place, id, entry] of [['01387', '01363', '61.3'], ['01389', '01355', '64.3'], ['01390', '01354', '65.3']]) {
		const c = under({ ...settled, location: place })
		const r = clears(c, id, 'progress', [], helped)
		assert.deepEqual([r.read, missions(r.g), has(r.g, id)], [[entry], ['01418A'], undefined])
		const n = next(c, r.g)
		assert.deepEqual([n.rewards, n.events], [[PARTNERS[id][1]], [`${PARTNERS[id][0]} (day 5)`]])
	}
	const white = under({ location: '01377' })
	const s = reads(white, '3', [], helping('01350'))
	assert.deepEqual(s.read, ['3', '53.6'])
	assert.deepEqual([next(white, s.g).rewards, has(s.g, '01350')], [['01220'], undefined])
	for (const [place, home] of [['01378', true], ['01380', false]] as const) {
		const c = under({ ...settled, location: place })
		const r = reads(c, '47.4', [], (g) => {
			for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
			added(g, '01345')
			const hy = g.next - 1
			helped(g, hy)
			for (let k = 0; k < 3; k++) {
				added(g, WOODS)
				Object.assign(g.inst[g.next - 1], { attachedTo: hy, zone: 'attached', faceDown: true })
			}
			tired(g)
		})
		assert.deepEqual(r.read, home ? ['47.4'] : ['47.4', '47.5'])
		assert.equal(r.g.rangers[0].fatigue.length, 2)
		assert.ok(!onTable(r.g, WOODS))
		assert.equal(!!has(r.g, '01345'), home)
		assert.deepEqual([missions(r.g).includes('01415A'), next(c, r.g).rewards], [home, home ? [] : ['01226']])
	}
})
test('Vira’s boat and the Swift: away at once, as cards, or stay', () => {
	const stay = clears(under(settled), '01348', 'progress', [0])
	assert.deepEqual([stay.read, has(stay.g, '01348')], [['49.5'], undefined])
	assert.deepEqual(stay.cards, [['01380', '01381', '01378']])
	const lake = clears(under(settled), '01348', 'progress', [1])
	assert.deepEqual([lake.g.inst[lake.g.location].id, lake.g.terrain, !!lake.g.ended], ['01381', 'lakeshore', false])
	const camp = clears(under(settled), '01348', 'progress', [1, 1])
	assert.ok(camp.g.ended)
	const river = clears(under({ ...settled, events: ['SAVED VIRA (day 3)'] }), '01348', 'progress', [0])
	assert.equal(river.read[0], '49.4')
	for (const id of river.cards[0].slice(1)) assert.ok(card(id!).links!.some((l) => l.path === 'river') || Object.values(CARDS).some((c) => c.links?.some((l) => l.to === id && l.path === 'river')), id!)
	assert.ok(river.cards[0].length > 2)
	const swift = reads(under({ ...settled, location: '01378' }), '42.2', [1])
	const to = swift.cards[0][1]!
	const [one, two] = [(id: string) => card(id).links!.map((l) => l.to), (ids: string[]) => ids.flatMap((x) => card(x).links!.map((l) => l.to))]
	const near = one('01378')
	assert.deepEqual(new Set(swift.cards[0]), new Set(['01378', ...near, ...two(near), ...two(two(near))].filter((x) => card(x).pack === 'Core')))
	assert.equal(swift.g.inst[swift.g.location].id, to)
	assert.ok(card(to).links!.some((l) => l.path === swift.g.terrain))
})
test('50, 53 and 58: Arcology Archaeology, given, under way and done', () => {
	const c = under(settled)
	assert.deepEqual(missions(reads(c, '58.2').g), ['01418A', '01430A'])
	const t = (missions_: M[], id: string) => partOf(id, 'Core', undefined, guideTest(start(under({ missions: missions_ }))))
	assert.equal(t([], '53'), '53.2')
	const full = [on('01430', 'A', { boxes: 3 })]
	assert.equal(t(full, '53'), '50.3')
	const d = under({ missions: full })
	const n = next(d, reads(d, '50.3').g)
	assert.deepEqual([n.rewards, names(n)], [['01218'], []])
})
test('The elders: their worry becomes a mission, unless you are on one like it', () => {
	for (const [id, entry, mission, subject] of [['01349', '51.5', '01428', '01327'], ['01362', '60.4', '01428', '01326'], ['01364', '69.4', '01428', '01328'], ['01353', '66.4', '01429', '01348']]) {
		const c = under(settled)
		const above = mission === '01429' ? { 8: ['94.8'] } : {}
		const yes = clears(c, id, 'progress', [0])
		assert.deepEqual([yes.read, missions(yes.g), has(yes.g, id)], [[entry], ['01418A', `${mission}A:${subject}`], undefined])
		assert.deepEqual(next(c, yes.g).dayEntries ?? {}, above)
		const no = clears(c, id, 'progress', [1])
		assert.deepEqual([missions(no.g), next(c, no.g).dayEntries ?? {}], [['01418A'], above])
		const other = clears(under({ missions: [on('01418'), on(mission, 'A', { subject: LUNN })] }), id, 'progress')
		assert.deepEqual([other.cards.length, missions(other.g).length], [0, 2])
		const hurt = clears(c, id, 'harm')
		assert.ok(hurt.g.ended)
		// asked before: nothing new
		assert.notEqual(clears(under({ missions: [on('01418'), on(mission, 'A', { subject })] }), id, 'progress').read[0], entry)
	}
})
test('59.1: Dace tells you about Aell once', () => {
	const c = under({ missions: [on('01423')] })
	assert.deepEqual(missions(reads(c, '59', [], (g) => added(g, '01361')).g), ['01423A', '01424A'])
	const d = under({ missions: [on('01423'), on('01424', 'B')] })
	assert.deepEqual(missions(reads(d, '59.1').g), ['01423A', '01424B'])
})
test('67: a dancing partner’s own reward, or the Harvest Crown', () => {
	const danced = (events: string[], id: string) => {
		const c = under({ ...settled, events })
		const r = clears(c, id, 'progress', [], (g, u) => {
			added(g, '01331')
			g.rangers[0].token = u
		})
		assert.deepEqual([r.read[0], has(r.g, id)], ['67', undefined])
		return next(c, r.g)
	}
	const a = danced([], '01354')
	// (every Ranger has danced, so the Round clears too: 67.1)
	assert.deepEqual([a.rewards, a.events], [['01213'], ['CARVED A DOLEWOOD CANOE (day 5)', 'CELEBRATED THE HARVEST FESTIVAL (day 5)']])
	assert.deepEqual(danced(a.events, '01354').rewards, [CROWN])
	assert.deepEqual(danced([], '01349').rewards, [CROWN])
	assert.deepEqual(next(under({}), reads(under({}), '67.1').g).events, ['CELEBRATED THE HARVEST FESTIVAL (day 5)'])
})
test('68: a stilt-horse carries one Ranger, and knows you the next time', () => {
	const c = under(settled)
	const r = clears(c, '01366', 'progress')
	const horse = has(r.g, '01366')!
	assert.deepEqual([r.read, horse.attachedTo, horse.progress], [['68.3'], r.g.rangers[0].roleUid, 0])
	const n = next(c, r.g)
	assert.deepEqual(n.events, ['ACCEPTED AS A RIDER (day 5)'])
	const back = reads(under({ ...settled, events: n.events }), '68', [], (g) => added(g, '01366'))
	assert.deepEqual([back.read, has(back.g, '01366')!.progress], [['68', '68.1'], 2])
})

// ---- 1.01–1.03, 1.40–1.49, 29–38, 70–95, and the whole core guide
/** Every core entry in the guide's index (383): the number, then its parts (94 has only parts). Numbers only. */
const INDEX =
	'1:01,02,03,04,05,06,07,08,09,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,40,41,42,43,44,45,46,47,48,49,50 2 3:1,2 4:1 5 6 7 8:1,2 9:1,2,3 10 11 12:1,2 13 14 15 16:1,2 17:1 18:1 19:1 20 21 22 23:1 24:1 25 26 27 28:1 29 30:1 31 32 33 34:1 35 36 37 38 39:1,2,3,4,5,6 40 41:1,2,3,4,5 42:1,2 43 44:1,2,3,4,5,6,7 45:1,2,3,4,5,6,7,8 46 47:1,2,3,4,5,6 48:1,2,3,4,5,6,7 49:1,2,3,4,5,6 50:1,2,3,4 51:1,2,3,4,5,6 52 53:1,2,3,4,5,6,7 54 55 56 57 58:1,2,3 59:1,2,3,4,5,6,7 60:1,2,3,4,5 61:1,2,3,4,5,6,7 62 63 64:1,2,3,4,5,6,7 65:1,2,3,4,5,6,7 66:1,2,3,4,5 67:1 68:1,2,3 69:1,2,3,4,5 70:1,2,3,4,5,6 71:1,2 72:1,2 73 74:1,3,4,5,6,7 75 76:1,2,3,4,5,6,7,8,9 77:1,2,3,4,5 78:1,2,3 79 80:1,2,3,4,5,6 81:1,2,3,4,5,6 82:1,2,3,4,5,6,7 83:1,2,3 84:1,2,3,4,5,6,7,8,9,10,11 85:1,2,3,4 86:1,2,3,4,5 87:1,2,3 88 89 90:1,2,3 91:1,2,3,4,5,6,7,8 92:1,2,3 93:1,2,3,4,5,6,7,8,9 95 94:1,2,3,4,5,6,7,8,9,10'
test('no core entry is left to the players', () => {
	const all = INDEX.split(' ').flatMap((x) => {
		const [n, parts] = x.split(':')
		return [...(n === '94' ? [] : [n]), ...(parts ? parts.split(',').map((p) => `${n}.${p}`) : [])]
	})
	assert.equal(all.length, 383)
	assert.deepEqual(all.filter((e) => !entryDoes(e)), [])
	// … and none of them sends you to one that is
	const goes = (l: Do[]): string[] => l.flatMap((d) => (d.do === 'go' || d.do === 'above' ? [d.entry] : d.do === 'if' ? [...goes(d.then), ...goes(d.else ?? [])] : d.do === 'choose' ? d.options.flatMap((o) => goes(o.then)) : 'then' in d ? goes(d.then) : []))
	assert.deepEqual(Object.values(ENTRIES.Core).flatMap(goes).filter((e) => !entryDoes(e)), [])
	// the Legacy guide has its own version of these: still by hand in that campaign (not in the core list)
	const legacy = all.filter((e) => !entryDoes(e, 'Core', 'LoA')).map((e) => e.split('.')[0])
	assert.deepEqual([...new Set(legacy)].sort((a, b) => Number(a) - Number(b)).join(' '), '2 5 14 15 16 19 23 24 25 42 43 44 45 47 52 56 57 58 59 60 61 71 78 79 81 83 85 86 88 89')
})
test('Biscuit Delivery: the basket comes back, and then you are on your own', () => {
	const c = under({ day: 1, history: [], missions: [on('01417', 'B', { day: 1 })] })
	const go = reads(c, '1.02', [0])
	assert.deepEqual([go.read, missions(go.g), go.g.ended], [['1.02', '1.03'], [], undefined])
	assert.deepEqual(next(c, go.g).events, ['Completed: Biscuit Delivery (day 1)'])
	const camp = next(c, reads(c, '1.02', [1]).g)
	assert.deepEqual([camp.day, camp.camped, camp.location], [2, true, '01380'])
	// 94.1: breakfast if it's done, otherwise it ends there
	const late = open(start(under({ day: 3, missions: [on('01417', 'B', { day: 1 })] })))
	assert.deepEqual([late.read.slice(0, 2), missions(late.g)], [['94.1', '1.03'], []])
})
/** Day 3 or later opening with this entry above it. */
const morning = (c: Campaign, entry: string) => {
	const d = { ...c, dayEntries: { [c.day]: [entry] } }
	let g = start(d)
	assert.ok(g.queue[0].kind === 'guide' && g.queue[0].entry === entry)
	g = apply(g, { t: 'guideRead' })
	return { d, g }
}
test('94.x with the mission done: 1 energy of your choice for the first round', () => {
	for (const [entry, done] of [['94.2', 'Rising Waters'], ['94.6', 'The Fall of Spire'], ['94.7', 'Rescue (Lunn)'], ['94.8', 'Rescue (Vira)'], ['94.9', 'Rescue (Kasende)'], ['94.10', 'Deeper Motives'], ['94.1', 'Biscuit Basket']]) {
		const { g } = morning(under({ events: [`Completed: ${done} (day 4)`] }), entry)
		assert.equal(g.queue[0].kind, 'aspect', entry)
		const was = g.rangers[0].energy.SPI
		const x = apply(g, { t: 'aspect', a: 'SPI' })
		assert.equal(x.queue[0].kind, 'mulligan')
		assert.equal(open(x).g.rangers[0].energy.SPI, was + 1)
	}
})
test('94.2: the floods you missed, and 95 crosses one off again', () => {
	const c = under({ missions: [on('01419', 'A', { boxes: 1, checked: ['01377'] })] })
	const { d, g } = morning(c, '94.2')
	const o = open(g)
	const n = next(d, o.g)
	assert.deepEqual(n.events, ['Completed: Rising Waters (day 5)', "KOBO'S MARKET FLOODED (day 5)", 'GOLDEN SHORE FLOODED (day 5)'])
	assert.deepEqual([names(n), n.dayEntries![9]], [['01414A:01385'], ['94.3']])
	const shore = under({ location: '01381', events: n.events })
	const r = reads(shore, '95', [], (g) => added(g, '01336'))
	assert.ok(!onTable(r.g, '01336'))
	assert.deepEqual(next(shore, r.g).events, ['Completed: Rising Waters (day 5)', "KOBO'S MARKET FLOODED (day 5)"])
})
test('94.3–94.6: the invasion if you do nothing about it', () => {
	const c = under({ location: '01385', terrain: 'woods', missions: [on('01414', 'A', { subject: '01385' }), on('01420', 'B')] })
	const a = morning(c, '94.3')
	const n = next(a.d, open(a.g).g)
	assert.deepEqual([names(n), n.dayEntries![12]], [['01426A', '01414A:01393'], ['94.4']])
	assert.ok(n.events.includes('SURPRISED BY THE INVASION (day 5)'))
	const known = under({ events: ['Completed: Sensor Network (day 4)'] })
	assert.deepEqual(names(next(known, open(morning(known, '94.3').g).g)), [])
	const two = under({ missions: [on('01426')] })
	const m = next(two, open(morning(two, '94.4').g).g)
	assert.deepEqual([names(m), m.dayEntries![12]], [['01426B'], ['94.5']])
	const three = under({ missions: [on('01426', 'B'), on('01418')] })
	const s = morning(three, '94.5')
	const p = next(s.d, open(s.g).g)
	assert.deepEqual([names(p), p.dayEntries![8]], [['01418A', '01427A'], ['94.6']])
	const safe = under({ missions: [on('01426', 'B'), on('01425', 'B')] })
	assert.deepEqual(missions(open(morning(safe, '94.5').g).g), ['01426B', '01425B'])
	const late = under({ missions: [on('01427')] })
	const f = next(late, open(morning(late, '94.6').g).g)
	assert.deepEqual([names(f), f.events.filter((e) => !/^Completed/.test(e))], [[HOME], ['SPIRE FALLEN (day 5)', 'MISSED IT (day 5)']])
})
test('the invasion of 94.3 is in that day’s path deck', () => {
	// a Ruin location: Stage I adds 3 Reclaimer Seekers from the first day
	const c = under({ location: '01410', terrain: 'river' })
	assert.equal(everywhere(morning(c, '94.4').g, SEEKER), 0)
	assert.equal(everywhere(morning(c, '94.3').g, SEEKER), 3)
})
test('94.7–94.9: a rescue left too long, or left to Kal', () => {
	for (const [entry, id, name] of [['94.7', LUNN, 'LUNN'], ['94.8', '01348', 'VIRA'], ['94.9', '01371', 'KASENDE']]) {
		const on_ = (side: 'A' | 'B') => under({ missions: [on('01429', side, { subject: id })] })
		const end = (c: Campaign) => next(c, open(morning(c, entry).g).g)
		assert.ok(end(on_('B')).events.includes(`HELPED RESCUE ${name} (day 5)`), name)
		const kal = end(on_('A'))
		assert.deepEqual([names(kal), kal.events.length], [[], 2])
		const none = end(under({}))
		assert.ok(none.events.includes(`KAL RESCUED ${name} (day 5)`) && none.events.some((e) => e.startsWith('Completed: Search (')), name)
	}
})
test('94.10: the Verdessian slips away', () => {
	const c = under({ missions: [on('01421', 'B')] })
	const n = next(c, open(morning(c, '94.10').g).g)
	assert.deepEqual([names(n), n.events.includes('ANGERED THE VERDESSIAN (day 5)')], [[], true])
	assert.deepEqual(next(under({}), open(morning(under({}), '94.10').g).g).events, [])
})
test('1.40, 1.41 and 1.48: the mulcher and the carried', () => {
	const c = under({ missions: [on('01418')] })
	assert.ok(next(c, reads(c, '1.40').g).events.includes('UNDERSTOOD THE MULCHER (day 5)'))
	const d = under({ terrain: 'woods', location: '01384', missions: [on('01418', 'B')] })
	const n = next(d, reads(d, '1.41').g)
	assert.deepEqual(names(n), [])
	assert.ok(!setAll(start(n), 'Woods').includes('01265') && setAll(start(d), 'Woods').includes('01265'))
	const part = (subject: string) => partOf('1.48', 'Core', undefined, guideTest(start(under({ missions: [on('01429', 'B', { subject })] }))))
	assert.deepEqual([LUNN, '01348', '01371'].map(part), ['1.48a', '1.48b', '1.48c'])
})
test('who needs a hand: Jaris, Kasende, Oura, Sil, Tala and Calypsa', () => {
	for (const [id, first] of [['01365', '70.5'], ['01371', '76.8'], ['01321', '81.5'], ['01318', '82.6'], ['01322', '84.5'], ['01323', '85.3']]) {
		const c = under(settled)
		const yes = clears(c, id, 'progress', [0])
		assert.deepEqual([yes.read, has(yes.g, id)?.progress, missions(yes.g).includes('01415A')], [[first], 0, true], id)
		assert.equal(has(clears(c, id, 'progress', [1]).g, id), undefined)
		assert.ok(clears(c, id, 'harm').g.ended, id)
	}
})
/** Someone with Helping Hand attached, cleared by progress. */
const handed = (c: Campaign, id: string, picks: number[] = [], set: (g: Game) => void = () => {}) =>
	clears(c, id, 'progress', picks, (g, u) => {
		const h = g.next++
		g.inst[h] = { uid: h, id: '01415', side: 'A', exhausted: false, progress: 0, harm: 0, tokens: 0, zone: 'attached', owner: null, attachedTo: u, kind: 'mission' }
		g.missions.push(h)
		set(g)
	})
test('what they needed is done: Kasende, Sil, Tala, Quisi, Calypsa', () => {
	const c = under(settled)
	const k = handed(c, '01371', [], (g) => g.pathDiscard.push('01302'))
	assert.equal(k.read[0], '76.5')
	const n = next(c, k.g)
	assert.deepEqual([n.rewards, n.events, has(k.g, '01371'), missions(k.g)], [['01214'], ['PRUNED THE HYDRAWORM (day 5)'], undefined, ['01418A']])
	const top = under({ ...settled, location: '01402', terrain: 'mountain_pass' })
	const s = handed(top, '01318')
	assert.deepEqual([s.read[0], next(top, s.g).rewards], ['82.3', ['01204']])
	assert.equal(handed(under({ ...settled, location: '01378', terrain: 'woods' }), '01318').read[0], '82.4')
	// Tala: Tumbledown it is, and she lives there from then on
	const t = under({ ...settled, location: '01413', terrain: 'mountain_pass' })
	const home = reads(t, '10', [], (g) => added(g, '01322'))
	assert.deepEqual(home.read, ['10', '84.11'])
	const m = next(t, home.g)
	assert.deepEqual([m.rewards, m.events], [['01216'], ['FOUND TALA A HOME (day 5)']])
	assert.deepEqual(['The Valley', 'Tumbledown'].map((x) => [start(t), start(m)].map((g) => setAll(g, x).filter((id) => id === '01322').length)), [[1, 0], [0, 1]])
	const q = reads(c, '81', [], (g) => (added(g, '01321'), added(g, '01316')))
	assert.deepEqual([q.read, onTable(q.g, '01321'), onTable(q.g, '01316')], [['81', '80.2'], false, false])
	assert.deepEqual(next(c, q.g).rewards, ['01228'])
	for (const [tired, reward] of [[4, []], [5, ['01231']]] as const) {
		const x = handed(c, '01323', [], (g) => (g.rangers[0].fatigue = g.rangers[0].deck.splice(0, tired)))
		assert.deepEqual([x.read[0], next(c, x.g).rewards, missions(x.g)], ['85.2', reward, ['01418A']])
	}
})
test('74: Aell’s flood and weather, and how he is lost', () => {
	const wash = under({ location: '01410', missions: [on('01424', 'B')] })
	const dry = clears(wash, '01368', 'progress')
	assert.deepEqual([dry.read, has(dry.g, '01368')?.progress, dry.g.ended], [['74.4'], 0, undefined])
	const h = structuredClone(open(start(under({}))).g)
	for (const i of Object.values(h.inst)) if (i.kind === 'path') delete h.inst[i.uid]
	added(h, WOODS)
	h.queue.unshift({ kind: 'guide', entry: '74.4', why: 'test', pack: 'Core' })
	const wet = apply(apply(h, { t: 'guideRead' }), { t: 'choose', uids: [h.next - 1] })
	assert.equal(has(wet, FLOOD)?.attachedTo, h.next - 1)
	const c = under({})
	const w = clears(c, '01368', 'progress', [0])
	assert.deepEqual([w.read, has(w.g, '01368'), w.cards[0].every((id) => !!id && card(id).type === 'Weather')], [['74.5'], undefined, true])
	assert.equal(w.g.inst[w.g.weather[0]].id, w.cards[0][0])
	const f = under({ location: '01408', terrain: 'swamp', missions: [on('01425', 'B')] })
	const lost = clears(f, '01368', 'harm')
	assert.deepEqual([lost.read, lost.g.ended, has(lost.g, '01368')], [['74.6'], undefined, undefined])
	assert.ok(!lost.g.pathDiscard.includes('01368') && next(f, lost.g).events.includes('AELL LOST (day 5)'))
})
test('76.1 and 77: Kasende’s plan, and Elder Wellers’ worry', () => {
	const c = under({ missions: [on('01418'), on('01423')] })
	assert.deepEqual(missions(reads(c, '76', [], (g) => added(g, '01371')).g), ['01418A', '01423A', '01425A'])
	const w = clears(under(settled), '01372', 'progress', [0])
	assert.deepEqual([w.read, missions(w.g)], [['77.4'], ['01418A', '01429A:01371']])
	assert.deepEqual(next(under(settled), w.g).dayEntries, { 8: ['94.9'] })
})
test('34.1 and 80.4: the challenge cards are drawn as the entry comes up', () => {
	for (const [entry, n] of [['34.1', 2], ['80.4', 1]] as const) {
		const g = structuredClone(open(start(under({}))).g)
		g.queue.unshift({ kind: 'guide', entry: '29', why: 'test', pack: 'Core' }, { kind: 'guide', entry, why: 'test', pack: 'Core' })
		const x = apply(g, { t: 'guideRead' })
		const h = x.queue[0]
		assert.ok(h.kind === 'guide' && h.drawn?.length === n)
		assert.equal(x.challenge.length, g.challenge.length - n)
	}
})
test('78: the sinkhole’s cards back, or a tech', () => {
	const c = under({ missions: [on('01418'), on('01430')] })
	let g = structuredClone(open(start(c)).g)
	g.rangers[0].discard = g.rangers[0].deck.splice(0, 3)
	g.queue.unshift({ kind: 'guide', entry: '78.2', why: 'test', pack: 'Core' })
	g = apply(g, { t: 'guideRead' })
	g = apply(g, { t: 'pickHand', index: 0 })
	g = apply(g, { t: 'pickHand', index: null })
	assert.equal(g.rangers[0].discard.length, 2)
	const r = structuredClone(open(start(c)).g)
	r.rangers[0].deck = [...r.rangers[0].deck.filter((id) => !/tech/i.test(card(id).traits ?? '')), '01042']
	r.queue.unshift({ kind: 'guide', entry: '78.3', why: 'test', pack: 'Core' })
	const t = apply(apply(r, { t: 'guideRead' }), { t: 'answer', yes: true, pick: 0 })
	const sensor = Object.values(t.inst).find((i) => i.id === '01042')!
	assert.deepEqual([sensor.zone, sensor.tokens, t.rangers[0].deck.includes('01042')], ['player', 4, false])
})
test('83.2: trade with Ren Kobo, or rest', () => {
	const c = under(settled)
	const g = structuredClone(open(start(c)).g)
	const R = g.rangers[0]
	R.hand = []
	R.fatigue = R.deck.splice(0, 3)
	g.queue.unshift({ kind: 'guide', entry: '83.2', why: 'test', pack: 'Core' })
	assert.equal(apply(g, { t: 'guideRead' }).rangers[0].fatigue.length, 1)
	R.hand = ['01042']
	const no = apply(apply(g, { t: 'guideRead' }), { t: 'pickHand', index: null })
	assert.equal(no.rangers[0].fatigue.length, 1)
	const yes = apply(apply(apply(g, { t: 'guideRead' }), { t: 'pickHand', index: 0 }), { t: 'pickHand', index: 0 })
	assert.deepEqual([yes.rangers[0].fatigue.length, yes.rangers[0].hand.length], [3, 1])
})
test('86 and 87: Tykor stays, Ben Amon flies up to two paths', () => {
	const c = under(settled)
	const t = clears(c, '01324', 'progress', [0])
	assert.deepEqual([t.read, has(t.g, '01324')?.zone, has(t.g, '01324')?.progress], [['86.4'], 'reach', 0])
	assert.equal(clears(under({ missions: [on('01426', 'B')] }), '01324', 'progress', [1]).read[0], '86.3')
	const g = structuredClone(open(start(c)).g)
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	added(g, '01325')
	g.rangers[0].token = g.next - 1
	const x = apply(g, { t: 'manual', op: { op: 'rangerToken', ranger: 0, to: g.next - 1 } })
	assert.ok(x.queue[0].kind === 'guide' && x.queue[0].entry === '87.2')
	const ask = apply(x, { t: 'guideRead' }).queue[0]
	assert.ok(ask.kind === 'ask' && ask.cards!.length > 3 && ask.cards!.every((id) => card(id!).type === 'Location'))
	const flown = play(apply(x, { t: 'guideRead' }), [1, 0, 0]).g
	assert.notEqual(flown.inst[flown.location].id, '01380')
	assert.equal(has(play(x, [0]).g, '01325'), undefined)
})
test('90: what the Verdessian leaves behind', () => {
	const c = under({ missions: [on('01419', 'B')] })
	const a = clears(c, '01330', 'progress')
	assert.deepEqual([a.read, missions(a.g), has(a.g, '01330'), a.g.pathDiscard.includes('01330')], [['90.2'], ['01421A'], undefined, false])
	const b = clears(c, '01330', 'harm')
	assert.deepEqual([b.read, missions(b.g), next(c, b.g).events.includes('VERDESSIAN KILLED? (day 5)')], [['90.3'], [], true])
})
test('91: Lone Tree Station while the biscuits wait', () => {
	const c = under({ day: 1, history: [], location: '01378', missions: [on('01417', 'A', { day: 1 })] })
	for (const [id, entry, stays] of [['01342', '91.5', false], ['01344', '91.6', false], ['01345', '91.7', true], ['01316', '91.8', false]] as const) {
		// (someone else about doesn't confuse it)
		const r = clears(c, id, 'progress', [], (g) => added(g, id === '01342' ? '01344' : '01342'))
		assert.deepEqual([r.read, !!has(r.g, id)], [[entry], stays])
		assert.ok(clears(c, id, 'harm').g.ended)
	}
})
test('92: Nal and the Verdessian talk at Tumbledown', () => {
	const c = under({ location: '01413', terrain: 'mountain_pass', missions: [on('01421', 'B')] })
	const { g, read } = open(start(c))
	assert.ok(read.includes('92.1') && !read.includes('10'))
	const [nal, green] = ['01344', '01330'].map((id) => has(g, id)!)
	assert.deepEqual([nal.zone, green.zone, nal.owner === green.owner, everywhere(g, '01371')], ['reach', 'reach', true, 0])
	const v = clears(c, '01330', 'progress', [], (g) => added(g, '01340'))
	assert.deepEqual([v.read, has(v.g, '01330')?.progress, has(v.g, '01330')?.exhausted], [['92.3'], 0, false])
	const n = clears(c, '01344', 'progress', [0], (g) => g.challengeDiscard.push(...g.challenge.splice(0, 2)))
	assert.deepEqual([n.read, has(n.g, '01344')?.progress], [['92.2'], 0])
})
test('93: three groups out of Spire, or back into the streets', () => {
	const c = under({ location: SPIRE, terrain: 'woods', missions: [on('01427', 'B')], events: ['KIND WORDS WITH DACE (day 3)'] })
	for (const [id, entry, name] of [['01361', '93.5', 'DACE'], ['01362', '93.6', 'ELDER ORLIN'], ['01363', '93.7', 'TOLLIN']]) {
		const drop = (g: Game) => Object.values(g.decks ?? {}).forEach((d) => d.splice(0, d.length, ...d.filter((x) => x !== id)))
		const r = clears(c, id, 'progress', [], drop)
		assert.deepEqual([r.read, has(r.g, id), r.g.pathDiscard.includes(id)], [[entry], undefined, false])
		assert.deepEqual(Object.values(r.g.inst).find((i) => i.id === '01427')!.saved, [id])
		assert.ok(next(c, r.g).events.includes(`${name}'S GROUP SAVED (day 5)`))
		const h = clears(c, id, 'harm', [], drop)
		assert.deepEqual([h.read, has(h.g, id), h.g.decks!.Spire.filter((x) => x === id).length, h.g.ended], [['93.9'], undefined, 1, undefined])
	}
	const g = structuredClone(open(start(c)).g)
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	added(g, '01361')
	g.queue.unshift({ kind: 'guide', entry: '93.1', why: 'test', pack: 'Core' })
	assert.equal(has(apply(g, { t: 'guideRead' }), '01361')!.progress, 2)
})
