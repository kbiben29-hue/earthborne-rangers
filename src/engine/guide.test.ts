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
test('the table names real cards', () => {
	const look = (d: Do): string[] => [...('id' in d ? [d.id] : []), ...(d.do === 'if' ? [...d.then, ...(d.else ?? [])].flatMap(look) : []), ...(d.do === 'choose' ? d.options.flatMap((o) => [o.card, ...o.then.flatMap(look)]) : [])]
	for (const book of Object.values(ENTRIES)) for (const list of Object.values(book)) for (const id of list.flatMap(look)) assert.ok(CARDS[id], id)
	assert.ok(PREBUILT.UndauntedSeeker)
	assert.equal(entryDoes('3'), null)
})
