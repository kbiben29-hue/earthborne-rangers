// Core box path cards and locations that used to be resolved by hand, and the last Ranger cards
// (Hidden Trail, Throng of Life, Probability Compass, Dolewood Canoe).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHALLENGE, PREBUILT, setCards } from '../data/data'
import { finishDay, newCampaign } from '../campaign/campaign'
import { apply, attachments, availableTests, canTakeTurn, canTravel, commonTargetOk, has, nameOf, newDay, presence, putPathInPlay, testOptions, threshold, traitsOf, travelWays, tryApply, typeOf, zoneCards, type DaySetup } from './engine'
import type { Game, Inst, Intent } from './types'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
const setup = (n = 1, location = '01378', more: Partial<DaySetup> = {}): DaySetup => ({ seed: 7, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')].slice(0, n), location, terrain: 'woods', weather: '01373', missions: [], ...more })
const by = (name: string) => Object.values(CARDS).find((c) => c.pack === 'Core' && c.name === name)!.id
type Answers = { pick?: string[]; choose?: number[][]; option?: number[]; yes?: boolean[]; guides?: string[] }
/** Answers prompts (from the lists, then the first choice); nothing may be left to do by hand. */
function run(g: Game, a: Answers = {}): Game {
	for (let k = 0; k < 60 && g.queue.length && !g.ended; k++) {
		const h = g.queue[0]
		if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') {
			a.guides?.push(h.entry)
			g = apply(g, { t: 'guideRead' })
		} else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: a.choose?.shift() ?? h.options.slice(0, h.min) })
		else if (h.kind === 'ask' && h.options) {
			const o = a.option?.shift() ?? 0
			g = apply(g, { t: 'answer', yes: o === 0, pick: o })
		} else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: a.yes?.shift() ?? true })
		else if (h.kind === 'aspect') g = apply(g, { t: 'aspect', a: h.options[0] })
		else if (h.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
		else if (h.kind === 'pickHand') {
			const want = a.pick?.shift()
			const pile = h.from === 'list' ? h.cards! : h.from === 'hand' ? g.rangers[h.ranger].hand : g.rangers[h.ranger].discard
			const at = want ? h.options.find((i) => pile[i] === want) : undefined
			if (want) assert.notEqual(at, undefined, `${card(want).name} isn't offered`)
			g = apply(g, { t: 'pickHand', index: at ?? (h.optional ? null : h.options[0]) })
		} else {
			assert.notEqual(h.kind, 'manual', `by hand: ${h.kind === 'manual' ? h.text : ''}`)
			break
		}
	}
	return g
}
/** A clean table: no path cards, empty hands, plenty of energy. */
function table(n = 1, location?: string): Game {
	const g = structuredClone(run(newDay(setup(n, location))))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	for (const R of g.rangers) {
		R.energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
		R.hand = []
	}
	return g
}
function put(g: Game, id: string, zone: Inst['zone'], extra: Partial<Inst> = {}): number {
	const uid = g.next++
	const path = card(id).back === 'path'
	g.inst[uid] = { uid, id, side: 'A', exhausted: false, progress: 0, harm: 0, tokens: card(id).tokens?.n ?? 0, zone, owner: zone === 'along' ? null : 0, attachedTo: null, kind: path ? 'path' : 'ranger', ...(path ? {} : { deckOf: 0 }), ...extra }
	return uid
}
const stack = (g: Game, f: (c: (typeof CHALLENGE)[number]) => boolean) => {
	g = structuredClone(g)
	const k = g.challenge.findIndex((c) => f(CHALLENGE[c]))
	assert.ok(k >= 0)
	g.challenge.unshift(...g.challenge.splice(k, 1))
	return g
}
type C = (typeof CHALLENGE)[number]
const zero = (a: 'AWA' | 'FIT' | 'FOC' | 'SPI', sym: C['symbol'] = 'sun') => (c: C) => c[a] === 0 && c.symbol === sym && !c.reshuffle
const commit = (energy: number, more: Partial<Extract<Intent, { t: 'commit' }>> = {}): Intent => ({ t: 'commit', energy, discards: [], extra: 0, ...more })
/** Performs a test with a challenge card that adds 0 (the first icon that exists), and answers what follows. */
function perform(g: Game, src: number | null, testNo: number | string, energy: number, a: Answers = {}, o: { target?: number; more?: Partial<Extract<Intent, { t: 'commit' }>>; sym?: C['symbol'] } = {}): Game {
	g = apply(g, { t: 'test', ranger: 0, src, test: testNo, target: o.target })
	const h = g.queue[0]
	assert.ok(h.kind === 'test')
	const syms = o.sym ? [o.sym] : (['sun', 'mountain', 'crest'] as const)
	const sym = syms.find((y) => g.challenge.some((c) => zero(h.aspect, y)(CHALLENGE[c])))
	g = stack(g, zero(h.aspect, sym))
	return run(apply(g, commit(energy, o.more)), a)
}
const travelPhase = (g: Game) => {
	g = structuredClone(g)
	g.inst[g.location].progress = 99
	for (const i of Object.values(g.inst)) if (has(g, i.uid, 'Obstacle')) i.exhausted = true
	for (let r = 0; r < g.rangers.length; r++) g = run(apply(g, { t: 'rest', ranger: r }))
	assert.equal(g.queue[0]?.kind, 'travel')
	return g
}
const WOLHUND = by('Prowling Wolhund')
const DOE = by('Sitka Doe')
const KELPWEED = by('Fresh Blue Kelpweed')
const THRONG = '01087'
const COMPASS = '01218'

// ---- the revealed challenge card

test('Probability Compass: a better modifier for 1 needle and 1 matching energy; nothing is spent while you choose', () => {
	let g = table()
	const c = put(g, COMPASS, 'player')
	const doe = put(g, DOE, 'along')
	g = stack(g, (x) => x.SPI < 0 && x.FIT > 0 && !x.reshuffle)
	const ch = CHALLENGE[g.challenge[0]]
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'connect', target: doe })
	g = apply(g, commit(2))
	const h = g.queue[0]
	assert.ok(h.kind === 'ask' && h.reveal != null && CHALLENGE[h.reveal].id === ch.id)
	assert.equal(g.rangers[0].energy.SPI, 5)
	assert.equal(g.inst[c].tokens, 4)
	const pick = h.options!.findIndex((o) => o.includes('1 FIT'))
	assert.ok(pick > 0)
	const kept = apply(g, { t: 'answer', yes: true, pick: 0 })
	assert.equal(kept.lastTest!.effort, 2 + ch.SPI)
	assert.equal(kept.inst[c].tokens, 4)
	g = apply(g, { t: 'answer', yes: false, pick })
	assert.equal(g.lastTest!.effort, 2 + ch.FIT)
	assert.equal(CHALLENGE[g.lastTest!.challenge].id, ch.id)
	assert.equal(g.inst[c].tokens, 3)
	assert.deepEqual([g.rangers[0].energy.SPI, g.rangers[0].energy.FIT], [3, 4])
	assert.equal(g.reveal, undefined)
})
test('Throng of Life: any modifier on the card, and a second icon resolves', () => {
	let g = table()
	put(g, by('Stave of the Sun'), 'player', { tokens: 2 })
	const worm = put(g, by('Hydraworm'), 'reach') // crest: exhaust it, 1 injury
	const doe = put(g, DOE, 'reach')
	g.rangers[0].hand = [THRONG]
	g = stack(g, (x) => x.SPI < 0 && Math.max(x.AWA, x.FIT, x.FOC) > 0 && x.symbol === 'sun' && !x.reshuffle)
	const ch = CHALLENGE[g.challenge[0]]
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'connect', target: doe })
	g = apply(g, commit(1))
	g = apply(g, { t: 'answer', yes: false, pick: 1 }) // the best modifier comes first
	const h = g.queue[0]
	assert.ok(h.kind === 'ask' && h.options!.length === 2 && !h.options!.some((o) => /sun/.test(o)))
	g = run(apply(g, { t: 'answer', yes: false, pick: h.options!.findIndex((o) => /crest/.test(o)) }))
	assert.equal(g.lastTest!.effort, 1 + Math.max(ch.AWA, ch.FIT, ch.FOC, ch.SPI))
	assert.ok(g.rangers[0].discard.includes(THRONG))
	assert.equal(g.rangers[0].energy.FOC, 4)
	assert.ok(g.inst[worm].exhausted)
	assert.equal(g.rangers[0].injuries, 1)
})
test('Throng of Life can only be played at its moment', () => {
	const g = table()
	g.rangers[0].hand = [THRONG]
	assert.match(tryApply(g, { t: 'play', ranger: 0, hand: 0 }).err!, /Response/)
})

// ---- ways to travel

test('Hidden Trail: attached to the location when it clears, then two paths away on the second path’s terrain', () => {
	let g = table()
	const t = put(g, '01047', 'reach', { progress: 1 })
	assert.ok(!travelWays(g).some((w) => w.via))
	g = perform(g, null, 'traverse', 3, {}, { target: t })
	assert.equal(g.inst[t].attachedTo, g.location)
	assert.equal(g.inst[t].progress, 0)
	const far = travelWays(g).filter((w) => w.via)
	const near = card('01378').links!.map((l) => l.to)
	assert.ok(far.length > 3)
	for (const w of far) assert.ok(near.some((n) => card(n).links!.some((l) => l.to === w.to && l.path === w.path)), card(w.to).name)
	assert.ok(!far.some((w) => w.path === 'river'))
	const w = far.find((x) => !near.includes(x.to))!
	g = run(apply(travelPhase(g), { t: 'travel', to: w.to, path: w.path, camp: false }))
	assert.equal(g.inst[g.location].id, w.to)
	assert.equal(g.terrain, w.path)
	assert.ok(g.rangers[0].discard.includes('01047'))
})
test('Spiderline Stanchion: every Ranger’s token on it; obstacles don’t stop you there', () => {
	const g = table(2)
	const s = put(g, by('Spiderline Stanchion'), 'along')
	const mud = put(g, by('Black Mud'), 'reach')
	g.rangers[0].token = s
	assert.ok(!travelWays(g).some((w) => w.via))
	assert.equal(tryApply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location }).err, null)
	g.rangers[1].token = s
	assert.ok(travelWays(g).some((w) => w.via))
	g.rangers[0].token = null
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location }).err!, /obstacle/)
	assert.ok(g.inst[mud])
})
test('Heart of the Swamp: set aside, then the next travel may go to the Marsh of Rebirth', () => {
	let g = table()
	const h = put(g, by('Heart of the Swamp'), 'along', { progress: 4 })
	g = perform(g, h, 0, 2)
	assert.equal(g.inst[h], undefined)
	assert.ok(!g.pathDiscard.includes(by('Heart of the Swamp')))
	const w = travelWays(g).find((x) => x.to === '01408')!
	assert.equal(w.path, 'swamp')
	g = run(apply(travelPhase(g), { t: 'travel', to: '01408', camp: false }))
	assert.equal(g.inst[g.location].id, '01408')
	assert.ok(!g.marsh)
	assert.ok(travelWays(g).every((x) => x.path === 'swamp'))
})

// ---- presence

test('Dolewood Canoe: water features 1 lower, other features 1 higher, only while you are aboard', () => {
	const g = table(2)
	const boat = put(g, '01213', 'player')
	const water = put(g, by('Lutrinal Holt'), 'reach')
	const land = put(g, by('The Tenebrae'), 'reach')
	const being = put(g, WOLHUND, 'reach')
	const was = [water, land, being].map((u) => presence(g, u, 0))
	g.rangers[0].token = boat
	assert.deepEqual([water, land, being].map((u) => presence(g, u, 0)), [was[0] - 1, was[1] + 1, was[2]])
	assert.deepEqual([water, land, being].map((u) => presence(g, u, 1)), was)
	const t = apply(g, { t: 'test', ranger: 0, src: null, test: 'avoid', target: put(g, DOE, 'along') })
	const h = t.queue[0]
	assert.ok(h.kind === 'test')
	assert.equal(testOptions(t, h).fatigue, was[0] - 1 + was[1] + 1 + was[2])
})

// ---- The Whispering Fields

test('The Whispering Fields: path cards you would draw go facedown under it, and its presence is twice their number', () => {
	let g = table()
	g.pathDeck = [WOLHUND, DOE, ...g.pathDeck]
	g = structuredClone(g)
	const f = putPathInPlay(g, '01314', 0)
	g = run(apply(g, { t: 'manual', op: { op: 'note', text: '' } }))
	assert.deepEqual(attachments(g, f).map((a) => [a.id, a.faceDown]), [[WOLHUND, true]])
	assert.equal(presence(g, f), 2)
	g = run(apply(g, { t: 'manual', op: { op: 'drawPath', ranger: 0, n: 1 } }))
	assert.equal(presence(g, f), 4)
	assert.ok(!g.log.slice(-3).some((l) => /Sitka Doe/.test(l)), 'the log keeps it secret')
})
test('The Whispering Fields: Sense puts one into play without its ambush; its ☀ startles one, and ambush injures', () => {
	const velox = by('Bloodbeckoned Velox')
	let g = table()
	const f = put(g, '01314', 'along')
	for (const id of [velox, velox]) put(g, id, 'attached', { attachedTo: f, faceDown: true, owner: null })
	const sensed = perform(g, f, 0, 2, { pick: [velox] }, { sym: 'mountain' })
	const out = Object.values(sensed.inst).filter((i) => i.id === velox && !i.faceDown)
	assert.ok(out.length === 1 || attachments(sensed, f).length === 2)
	assert.equal(sensed.rangers[0].injuries, 0)
	assert.ok(!sensed.log.some((l) => /ambush\)/.test(l)))
	const doe = put(g, DOE, 'along')
	g = perform(g, null, 'connect', 1, {}, { target: doe, sym: 'sun' })
	assert.equal(attachments(g, f).length, 1)
	assert.equal(g.rangers[0].injuries, 1)
})
test('Bloodbeckoned Velox bolts back into the Whispering Fields when there is no active prey', () => {
	const g = table()
	const f = put(g, '01314', 'along')
	const v = put(g, by('Bloodbeckoned Velox'), 'reach')
	const h = put(g, by('Quisi Vos, Rascal'), 'along')
	const r = perform(g, null, 'connect', 1, {}, { target: h, sym: 'mountain' })
	assert.equal(r.inst[v].attachedTo, f)
	assert.ok(r.inst[v].faceDown)
})

// ---- cards that wait for you to travel

test('Evergreen Hall: a Valley card of your choice enters play after you travel, once only', () => {
	let g = table()
	const hall = put(g, by('Evergreen Hall'), 'along')
	const quisi = by('Quisi Vos, Rascal')
	g = perform(g, hall, 0, 1, { pick: [quisi] })
	const w = attachments(g, g.location)[0]
	assert.ok(w.id === quisi && w.faceDown)
	assert.ok(!g.pathDeck.includes(quisi))
	const to = card('01378').links!.find((l) => !card(l.to).pivotal)!
	g = run(apply(travelPhase(g), { t: 'travel', to: to.to, camp: false }))
	assert.equal(Object.values(g.inst).filter((i) => i.id === quisi && !i.faceDown).length, 1)
	assert.ok(!g.pathDeck.includes(quisi))
})
test('Mount Nim: a card from a nearby pivotal location enters play only if you go there', () => {
	let g = table(1, '01382')
	const near = card('01382').links!.filter((l) => card(l.to).pivotal)
	assert.ok(near.length > 1)
	const wait = setCards('Core', 'White Sky')[0]
	g = perform(g, g.location, 0, 3, { pick: ['01377', wait] })
	const there = run(apply(travelPhase(g), { t: 'travel', to: '01377', camp: false }))
	assert.ok(Object.values(there.inst).some((i) => i.id === wait && !i.faceDown))
	assert.ok(!there.pathDeck.includes(wait))
	const else_ = near.find((l) => l.to !== '01377')!
	const away = run(apply(travelPhase(g), { t: 'travel', to: else_.to, camp: false }))
	assert.ok(!Object.values(away.inst).some((i) => i.id === wait) && !away.pathDeck.includes(wait) && !away.pathDiscard.includes(wait))
})
test('Mount Nim arrival: two cards drawn, one in play, one discarded; ambush leaves no choice', () => {
	let g = newDay(setup(1, '01382'))
	const calm = g.pathDeck.filter((id) => !(card(id).kw ?? []).includes('Ambush'))
	const amb = [by('Bloodbeckoned Velox')]
	const start = (top: string[]) => {
		let x = structuredClone(g)
		x.pathDeck = [...top, ...calm]
		x = apply(x, { t: 'keep', ranger: 0 })
		while (x.queue[0]?.kind === 'guide') x = apply(x, { t: 'guideRead' })
		return x.queue[0]
	}
	const free = start([calm[0], calm[1]])
	assert.ok(free.kind === 'pickHand' && free.options.length === 2)
	const forced = start([calm[0], amb[0]])
	assert.ok(forced.kind === 'pickHand' && forced.cards![forced.options[0]] === amb[0] && forced.options.length === 1)
})

// ---- trading cards for good

test('An elder trades a moment from your hand for a starting moment, and the campaign deck changes', () => {
	let g = table()
	const camp = newCampaign('t', setup(1).rangers.map((R) => ({ ...R, setAside: [] })))
	const mine = g.rangers[0].deckList.find((id) => card(id).type === 'Moment')!
	g.rangers[0].hand = [mine]
	const elder = put(g, by('Elder Murtok Gral'), 'along')
	const asked: string[][] = []
	let x = apply(g, { t: 'test', ranger: 0, src: elder, test: 0 })
	x = apply(stack(x, zero('FOC')), commit(3))
	while (x.queue[0]?.kind === 'pickHand' && asked.length < 2) {
		const h = x.queue[0]
		asked.push(h.cards!)
		x = apply(x, { t: 'pickHand', index: h.options[0] })
	}
	const got = asked[1][0]
	const asp = card(g.rangers[0].aspectCard).aspects!
	for (const id of asked[1]) {
		const c = card(id)
		assert.ok(c.type === 'Moment' && c.set !== 'Reward' && (!c.level || asp[c.aspect!] >= c.level), c.name)
	}
	x = run(x)
	assert.deepEqual(x.rangers[0].hand, [got])
	const n = (d: string[], id: string) => d.filter((y) => y === id).length
	const after = finishDay(camp, x).rangers[0].deck
	assert.equal(n(after, mine), n(camp.rangers[0].deck, mine) - 1)
	assert.equal(n(after, got), n(camp.rangers[0].deck, got) + 1)
	assert.equal(after.length, camp.rangers[0].deck.length)
})
test('The Carbon Forge: a gear from your discard becomes a starting gear in play', () => {
	let g = table()
	const mine = g.rangers[0].deckList.find((id) => card(id).type === 'Gear')!
	g.rangers[0].discard = [mine]
	const forge = put(g, by('The Carbon Forge'), 'along')
	let got = ''
	let x = apply(g, { t: 'test', ranger: 0, src: forge, test: 0 })
	x = apply(stack(x, zero('FOC')), commit(2))
	for (let k = 0; k < 2; k++) {
		const h = x.queue[0]
		assert.ok(h.kind === 'pickHand')
		got = h.cards![0]
		x = apply(x, { t: 'pickHand', index: 0 })
	}
	assert.ok(zoneCards(x, 'player', 0).some((i) => i.id === got))
	assert.ok(!x.rangers[0].discard.includes(mine))
})

// ---- people

test('Dace: another test right away that dodges every path card; failing it is an injury', () => {
	let g = table(2)
	const dace = put(g, by('Dace, Ambitious Shaper'), 'along')
	const wol = put(g, WOLHUND, 'reach')
	const doe = put(g, DOE, 'along')
	g.inst[wol].exhausted = true
	g = perform(g, dace, 0, 2)
	g.inst[wol].exhausted = false
	assert.equal(canTakeTurn(g, 0, true), null)
	assert.equal(canTakeTurn(g, 0), 'role')
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'avoid', target: doe })
	const h = g.queue[0]
	assert.ok(h.kind === 'test' && h.again)
	assert.equal(testOptions(g, h).fatigue, 0)
	const f0 = g.rangers[0].fatigue.length
	const lost = apply({ ...stack(g, zero('AWA')) }, commit(1, { diff: 9 }))
	assert.equal(lost.rangers[0].fatigue.length, 0)
	assert.equal(lost.rangers[0].injuries, 1)
	assert.equal(f0, g.rangers[0].fatigue.length)
	assert.equal(canTakeTurn(run(lost), 0, true), 'role')
})
test('Hy Pimpot: flora go facedown to him, and the third makes his stew', () => {
	let g = table()
	const hy = put(g, by('Hy Pimpot, Chef'), 'along')
	const guides: string[] = []
	for (let k = 1; k <= 3; k++) {
		const f = put(g, KELPWEED, 'along')
		g.rangers[0].energy.AWA = 5
		g = perform(g, hy, 0, 2, { guides, choose: [[f]] })
		assert.equal(attachments(g, hy).filter((a) => a.faceDown).length, k === 3 ? 0 : k, 'the flora go into the stew')
		assert.equal(guides.includes('47.4'), k === 3)
	}
})
test('Biscuit Basket: three biscuits to give or sneak, then entry 1.02', () => {
	let g = run(newDay(setup(2, '01378', { missions: [{ id: '01417' }] })))
	g = run(apply(g, { t: 'manual', op: { op: 'flip', uid: g.missions[0] } }))
	const b = g.inst[g.missions[0]]
	assert.deepEqual([b.zone, b.owner, b.tokens], ['player', 0, 3])
	g = structuredClone(g)
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	g.rangers[0].energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
	g.lastTurn = 1
	const hy = put(g, by('Hy Pimpot, Chef'), 'along', { progress: 0 })
	const guides: string[] = []
	g = perform(g, b.uid, 0, 2, { guides })
	assert.ok(!g.inst[hy] || (g.inst[hy].biscuits === 1 && [0, 4].includes(g.inst[hy].progress)))
	for (let k = 0; k < 2; k++) {
		g.lastTurn = 1
		assert.ok(!guides.includes('1.02'))
		g = perform(g, b.uid, 1, 1, { guides })
	}
	assert.equal(g.inst[g.rangers[0].roleUid].biscuits, 2)
	assert.ok(guides.includes('1.02'))
})
test('Dancer’s Round: a cleared partner sends you to entry 67 and your token to the Round', () => {
	let g = table(2)
	const round = put(g, by("Dancer's Round"), 'along')
	const hy = put(g, by('Hy Pimpot, Chef'), 'along', { progress: 3 })
	g.rangers[0].token = hy
	const guides: string[] = []
	g = perform(g, null, 'connect', 2, { guides }, { target: hy })
	assert.equal(g.rangers[0].token, round)
	assert.ok(guides.includes('67') && !guides.includes('47'))
})

// ---- features

test('A Clear effect only happens for the token it names', () => {
	let g = table()
	const a = put(g, by('Hydraworm'), 'along', { progress: 8 })
	const b = put(g, by('Hydraworm'), 'along')
	g = perform(g, null, 'connect', 2, {}, { target: a })
	assert.equal(g.inst[a], undefined)
	assert.equal(g.inst[b].harm, 0)
	let r = table()
	const ruins = put(r, by('Overgrown Ruins'), 'along', { progress: 4 })
	r.rangers[0].token = ruins
	const guides: string[] = []
	r = perform(r, null, 'traverse', 2, { guides }, { target: ruins })
	assert.ok(guides.includes('9.2'))
})
test('Overgrown Reactor: a Hydraworm drawn by its harm clear fatigues you', () => {
	let g = table()
	const re = put(g, by('Overgrown Reactor'), 'along', { harm: 3 })
	g.pathDeck = [by('Hydraworm'), ...g.pathDeck]
	g = perform(g, re, 0, 2)
	assert.ok(g.log.some((l) => /fatigue from Hydraworm/.test(l)))
})
test('Flood: on the highest presence, moved along the way; too much water discards it and the flood moves on', () => {
	let g = table()
	const wol = put(g, WOLHUND, 'reach')
	const doe = put(g, DOE, 'along')
	g = structuredClone(g)
	const f = putPathInPlay(g, by('Flood'), 0)
	g = run(apply(g, { t: 'manual', op: { op: 'note', text: '' } }))
	assert.equal(g.inst[f].attachedTo, wol)
	assert.equal(g.inst[wol].zone, 'along')
	g.inst[f].tokens = 9
	const f0 = g.rangers[0].fatigue.length
	g = perform(g, null, 'avoid', 3, {}, { target: g.location === doe ? doe : doe, sym: 'crest' })
	assert.equal(g.inst[wol], undefined)
	assert.ok(g.rangers[0].fatigue.length >= f0 + 3)
	assert.equal(g.inst[f].attachedTo, doe)
	assert.equal(g.inst[f].tokens, 0)
})
test('Flood Damage starts with 2 damage per Ranger; repairing the last reads entry 95', () => {
	let g = table()
	g = structuredClone(g)
	const u = putPathInPlay(g, by('Flood Damage'), 0)
	assert.equal(g.inst[u].tokens, 2)
	g.jobs = []
	g.queue = []
	const guides: string[] = []
	g = perform(g, u, 0, 2, { guides })
	assert.deepEqual(guides, [])
	g = perform(g, u, 0, 2, { guides })
	assert.deepEqual(guides, ['95'])
})
test('The Green Guardian: progress on it redirects its effect', () => {
	const g = table()
	const gg = put(g, by('The Green Guardian'), 'along', { progress: 2 })
	const low = put(g, by('Spiderline Stanchion'), 'along')
	const mine = put(g, KELPWEED, 'along')
	const doe = put(g, DOE, 'along')
	const cost = presence(g, mine)
	const a = perform(g, null, 'connect', 1, {}, { target: doe, sym: 'sun' })
	assert.ok(a.inst[low].exhausted && !a.inst[mine].exhausted)
	const b = perform(g, null, 'connect', 1, { choose: [[mine]] }, { target: doe, sym: 'sun' })
	assert.ok(!b.inst[low].exhausted && b.inst[mine].exhausted)
	assert.equal(b.inst[gg].progress, 2 - cost)
})
test('The Deep Woods: harm on it instead of fatigue from a being', () => {
	let g = table()
	const w = put(g, by('The Deep Woods'), 'along')
	const wol = put(g, WOLHUND, 'reach')
	g.rangers[0].token = w
	const n = presence(g, wol)
	g = perform(g, null, 'connect', 1, { option: [0] }, { target: put(g, DOE, 'along') })
	assert.equal(g.inst[w].harm, n)
	assert.equal(g.rangers[0].fatigue.length, 0)
})
test('Cloudhive: harm on it brings a bee to each swarm, whose presence and harm threshold are its bees', () => {
	let g = table()
	const hive = put(g, by('Cloudhive'), 'along')
	const sw = put(g, by('Cloudhive Swarm'), 'along')
	assert.equal(presence(g, sw), 1)
	g = perform(g, put(g, by('Overgrown Reactor'), 'along'), 0, 2)
	assert.equal(g.inst[hive].harm, 1)
	assert.equal(g.inst[sw] ? presence(g, sw) : 2, 2)
})
test('Ranger Cache: a gear from your deck, equipped; clearing it shuffles discards back', () => {
	let g = table()
	const c = put(g, by('Ranger Cache'), 'along')
	const gear = '01063'
	g.rangers[0].deck = [gear, ...g.rangers[0].deck.filter((id) => card(id).type !== 'Gear')]
	g.rangers[0].discard = ['01001', '01002', '01003']
	const deck = g.rangers[0].deck.length
	g = perform(g, c, 0, 2, { yes: [true] })
	assert.ok(zoneCards(g, 'player', 0).some((i) => i.id === gear))
	assert.equal(g.inst[c], undefined, 'every Ranger is on it: it clears')
	assert.equal(g.rangers[0].discard.length, 1)
	assert.equal(g.rangers[0].deck.length, deck - 1 + 2)
})
test('Lutrinal Holt, Kleptic Raccoon and the Waterspinner', () => {
	let g = table()
	const holt = put(g, by('Lutrinal Holt'), 'along', { progress: 1, tokens: 2 })
	g.pathDeck = []
	g = perform(g, null, 'traverse', 2, {}, { target: holt })
	assert.equal(g.pathDeck.filter((id) => id === by('Romping Lutrinal')).length, 2)
	let k = table()
	const rac = put(k, by('Kleptic Raccoon'), 'along', { progress: 3 })
	k.rangers[0].discard = ['01063']
	k = perform(k, null, 'connect', 1, {}, { target: rac })
	assert.ok(k.rangers[0].hand.includes('01063'))
	let s = table()
	const spin = put(s, by('The Waterspinner'), 'along', { tokens: 3 })
	const cloak = put(s, '01063', 'player')
	const n = s.inst[cloak].tokens
	s = perform(s, spin, 0, 1)
	assert.deepEqual([s.inst[spin].tokens, s.inst[cloak].tokens], [0, n + 3])
})

// ---- locations

test('The Furrow, Mound of the Navigator, Headwaters Station, Stoneweaver Bridge', () => {
	let f = table(1, by('The Furrow'))
	f.inst[f.location].progress = 0
	f = perform(f, null, 'traverse', 3, {}, { target: f.location })
	assert.equal(f.inst[f.location].progress, 2)
	let m = table(1, '01402')
	m.inst[m.location].tokens = 2
	const to = travelWays(m).find((w) => !w.why)!
	m = run(apply(travelPhase(m), { t: 'travel', to: to.to, path: to.path, camp: false }))
	assert.equal(m.inst[m.location].progress, 4)
	let h = table(1, '01396')
	h.inst[h.location].progress = 3
	h.rangers[0].injuries = 2
	const guides: string[] = []
	h = perform(h, h.location, 0, 5, { guides }, { more: { extras: ['dive3'] } })
	assert.deepEqual([h.lastTest!.effort, h.rangers[0].injuries, h.inst[h.location].progress], [8, 0, 0])
	assert.ok(guides.includes('23.1'))
	let s = table(1, '01387')
	const doe = put(s, DOE, 'along', { exhausted: true })
	const wol = put(s, WOLHUND, 'along', { exhausted: true })
	s = run(apply(s, { t: 'rest', ranger: 0 }), { choose: [[doe]] })
	assert.equal(s.inst[doe].exhausted, true)
	assert.equal(s.inst[wol].exhausted, false)
})
test('The Tenebrae takes 1 effort from tests in its area', () => {
	let g = table()
	put(g, by('The Tenebrae'), 'along')
	const doe = put(g, DOE, 'along')
	g = perform(g, null, 'connect', 3, {}, { target: doe })
	assert.equal(g.lastTest!.effort, 2)
})

// ---- The Philosopher's Garden

const GARDEN = '01389'
/** The Garden with one facedown card along the way. */
function garden(id: string, extra: Partial<Inst> = {}, n = 1) {
	const g = table(n, GARDEN)
	return { g, u: put(g, id, 'along', { faceDown: true, ...extra }) }
}
test("Philosopher's Garden: the lead Ranger's card arrives facedown, unseen; the next Ranger's is an ordinary one", () => {
	for (let seed = 1; seed < 12; seed++) {
		const guides: string[] = []
		const g0 = newDay({ ...setup(2, GARDEN), seed })
		const g = run(g0, { guides })
		const cards = Object.values(g.inst).filter((i) => i.kind === 'path')
		assert.equal(cards.filter((i) => i.faceDown && i.zone === 'along' && i.unseen).length, 1)
		const down = cards.find((i) => i.faceDown)!
		assert.equal(nameOf(g, down.uid), 'Facedown card')
		assert.equal(down.tokens, 0)
		if (!cards.some((i) => !i.faceDown && i.id === down.id)) assert.ok(!g.log.some((l) => l.includes(card(down.id).name)), 'the log gives it away')
		assert.ok(guides.includes('17'))
	}
})
test("Philosopher's Garden: a facedown card is a feature with obstacle and presence 1, and nothing printed on it counts", () => {
	const { g, u } = garden(WOLHUND, { progress: 9, harm: 9 })
	assert.deepEqual([typeOf(g, u), presence(g, u), has(g, u, 'Obstacle'), threshold(g, u, 'prog'), threshold(g, u, 'harm')], ['Feature', 1, true, null, null])
	assert.deepEqual(traitsOf(g, u), [])
	assert.deepEqual(availableTests(g, 0).filter((t) => t.src != null).map((t) => [t.src, t.name, t.aspect, t.approach, t.diff]), [[u, 'Identify', 'AWA', 'reason', 1]])
	assert.ok(commonTargetOk(g, 'traverse', u) && !commonTargetOk(g, 'connect', u) && !commonTargetOk(g, 'avoid', u))
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location }).err!, /Facedown card \(obstacle\)/)
	g.inst[g.location].progress = 99
	assert.match(canTravel(g)!, /Facedown card \(obstacle\)/)
	// it never clears, and progress stays on it
	const after = perform(g, null, 'traverse', 2, {}, { target: u })
	assert.ok(after.inst[u].faceDown && after.inst[u].progress === 11)
	// exhausted, it's out of the way
	g.inst[u].exhausted = true
	assert.equal(canTravel(g), null)
	assert.equal(tryApply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location }).err, null)
})
test("Philosopher's Garden: Identify turns it faceup where it is, with its tokens and entry the first time; no ambush", () => {
	const velox = by('Bloodbeckoned Velox')
	let { g, u } = garden(velox, { unseen: true, progress: 1 })
	g = perform(g, u, 0, 1)
	assert.deepEqual([g.inst[u].faceDown, g.inst[u].zone, g.inst[u].progress, g.inst[u].unseen], [false, 'along', 1, undefined])
	assert.equal(g.rangers[0].fatigue.length, 0)
	assert.equal(typeOf(g, u), 'Being')
	const hy = by('Hy Pimpot, Chef')
	for (const unseen of [true, false]) {
		const a = garden(hy, { unseen })
		const guides: string[] = []
		perform(a.g, a.u, 0, 1, { guides })
		assert.deepEqual(guides, unseen ? ['47.1'] : [])
	}
	const bees = by('Cloudhive Swarm')
	const b = garden(bees, { unseen: true, tokens: 0 })
	const n = card(bees).tokens!
	assert.equal(perform(b.g, b.u, 0, 1).inst[b.u].tokens, n.n)
	// failing leaves it facedown
	const f = garden(DOE)
	let x = apply(f.g, { t: 'test', ranger: 0, src: f.u, test: 0 })
	x = run(apply(stack(x, (c) => c.AWA < 0), commit(1)))
	assert.ok(!x.lastTest!.success && x.inst[f.u].faceDown)
})
test("Philosopher's Garden: a card with enough progress clears once it's identified", () => {
	let { g, u } = garden(DOE, { progress: 20 })
	g = perform(g, u, 0, 1)
	assert.ok(!g.inst[u] && g.pathDiscard.includes(DOE))
})
test("Philosopher's Garden: the card just identified is active for that test's challenge icon; a facedown one never is", () => {
	const worm = by('Hydraworm') // crest: exhaust it, 1 injury
	const a = garden(worm)
	const g = perform(a.g, a.u, 0, 1, {}, { sym: 'crest' })
	assert.ok(!g.inst[a.u].faceDown)
	assert.deepEqual([g.inst[a.u].exhausted, g.rangers[0].injuries], [true, 1])
	const b = garden(worm)
	const h = perform(b.g, null, 'remember', 1, {}, { sym: 'crest' })
	assert.deepEqual([h.inst[b.u].exhausted, h.rangers[0].injuries], [false, 0])
})
test("Philosopher's Garden: Refresh turns a card of your choice facedown, keeping attachments and tokens; travelling discards it", () => {
	let g = table(1, GARDEN)
	const doe = put(g, DOE, 'along', { progress: 1 })
	const hund = put(g, WOLHUND, 'reach')
	const att = put(g, by('Trail Markers'), 'attached', { attachedTo: doe })
	g.pathDeck.unshift(KELPWEED)
	g = apply(g, { t: 'rest', ranger: 0 })
	for (let k = 0; k < 20 && g.queue.length && g.queue[0].kind !== 'choose'; k++) g = g.queue[0].kind === 'travel' ? apply(g, { t: 'stay' }) : run(g)
	const h = g.queue[0]
	assert.ok(h.kind === 'choose')
	assert.deepEqual([...h.options].sort(), [doe, hund].sort())
	g = run(apply(g, { t: 'choose', uids: [doe] }))
	assert.ok(g.inst[doe].faceDown && !g.inst[doe].unseen && g.inst[doe].progress === 1 && g.inst[doe].zone === 'along')
	assert.equal(g.inst[att].attachedTo, doe)
	assert.ok(!g.inst[hund].faceDown)
	const { g: t, u } = garden(by('Quisi Vos, Rascal'))
	const there = run(apply(travelPhase(t), { t: 'travel', to: '01385', camp: false }))
	assert.ok(!there.inst[u])
})
test("Philosopher's Garden: whole days there play out with nothing left by hand, and facedown cards get identified", () => {
	let seen = 0
	for (let seed = 1; seed <= 16; seed++) {
		let g = newDay({ ...setup(1 + (seed % 2), GARDEN), seed, terrain: seed % 3 ? 'old_growth' : 'woods' })
		for (let k = 0; k < 160 && !g.ended; k++) {
			const h = g.queue[0]
			if (h?.kind === 'manual') assert.ok(!/Garden|facedown|Identify/i.test(h.title + h.text), h.text)
			if (h?.kind === 'manual') g = apply(g, { t: 'manualDone' })
			else if (h?.kind === 'test') g = apply(g, commit(1))
			else if (h?.kind === 'travel') g = apply(g, { t: 'stay' })
			else if (h?.kind === 'equip') g = apply(g, { t: 'manual', op: { op: 'discard', uid: zoneCards(g, 'player', h.ranger).find((i) => i.kind === 'ranger')!.uid } })
			else if (h) {
				const n = run(g)
				assert.ok(n !== g, h.kind)
				g = n
			} else {
				const r = g.rangers.findIndex((_, i) => canTakeTurn(g, i) == null)
				if (r < 0) break
				const t = k % 3 && g.rangers[r].energy.AWA ? availableTests(g, r).find((x) => x.name === 'Identify' && x.src != null) : undefined
				const res = t ? tryApply(g, { t: 'test', ranger: r, src: t.src, test: t.test }) : null
				if (res && !res.err) seen++
				g = res && !res.err ? res.g : apply(g, { t: 'rest', ranger: r })
			}
		}
		assert.ok(g.ended || g.round > 2, `seed ${seed}: round ${g.round}, ${g.queue[0]?.kind}`)
	}
	assert.ok(seen > 20, `${seen} tests`)
})
