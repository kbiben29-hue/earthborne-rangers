// Spire in Bloom: the townsfolk, places and features of the festival (spire.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CARDS, CHALLENGE, coreLocations, onMap, PREBUILT } from '../data/data'
import { addJob, apply, availableTests, barred, blockedBy, canTravel, has, newDay, parsedOf, presence, putPathInPlay, setAll, testOptions, threshold, traitsOf, travelWays, tryApply } from './engine'
import { entryDoes } from './guide'
import { dailyWeather, daySetup, finishDay, newCampaign, prebuiltRanger, withBox, type Campaign } from '../campaign/campaign'
import type { Game } from './types'
import type { Effect } from './dsl'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
const id = (n: string, pack = 'SiB') => Object.values(CARDS).find((c) => c.name === n && c.pack === pack)!.id
const CROSSING = '04002'
const BROOK = '04003'

function settle(g: Game): Game {
	for (let k = 0; k < 60 && g.queue.length; k++) {
		const h = g.queue[0]
		if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') g = apply(g, { t: 'guideRead' })
		else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, h.min) })
		else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: true })
		else if (h.kind === 'manual') g = apply(g, { t: 'manualDone' })
		else if (h.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
		else break
	}
	return g
}
/** Two Rangers at a location, with nothing else on the table. */
function table(loc = CROSSING): Game {
	let g = newDay({ seed: 5, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')], location: loc, terrain: 'thoroughfare', weather: '01373', missions: [], packs: ['SiB'] })
	g = settle(g)
	g = structuredClone(g)
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	g.queue = []
	g.jobs = []
	for (const R of g.rangers) {
		R.deck.push(...R.fatigue.splice(0))
		R.injuries = 0
		R.token = null
		g.inst[R.roleUid].exhausted = false
	}
	return g
}
const put = (g: Game, name: string, pack?: string) => {
	const u = putPathInPlay(g, id(name, pack), 0, 'draws', 'reach')
	g.queue = []
	g.jobs = []
	return u
}
const nudge = (g: Game) => apply(g, { t: 'manual', op: { op: 'note', text: 'x' } })
const run = (g: Game, src: number, eff: Effect | undefined, effort = 0) => {
	g = structuredClone(g)
	addJob(g, { title: 'x', eff: eff!, src, ranger: 0, effort })
	return nudge(g)
}
const chal = (g: Game, u: number, sym: 'sun' | 'mountain' | 'crest') => run(g, u, parsedOf(g.inst[u].id).challenge[sym])
const role = (g: Game) => g.inst[g.rangers[0].roleUid]

test('none of these cards is by hand any more', () => {
	for (const c of ['04001', '04002', '04003', '04004', '04005', '04006', '04007', '04008', '04009', '04010', '04011', '04012', '04013', '04014', '04015', '04016', '04017', '04018', '04019', '04020', '04021', '04022', '04023', '04024', '04025', '04026', '04027', '04028', '04029', '04031', '04032', '04033', '04034', '04035'])
		for (const s of CARDS[c].B ? (['A', 'B'] as const) : (['A'] as const)) assert.ok(!/"k":"manual"|"c":"ask"/.test(JSON.stringify(parsedOf(c, s))), CARDS[c].name)
})

test('Spire Crossing: the next human, or the next being if there is none; two ready humans lose 1 progress each', () => {
	const arrive = (deck: string[]) => {
		const g = table()
		g.pathDeck = deck
		return Object.values(run(g, g.location, parsedOf(CROSSING).arrival[0].effect).inst).filter((i) => i.kind === 'path').map((i) => i.id)
	}
	assert.deepEqual(arrive([id('Cultivated Gardens'), id('Scrounging Corvids'), id('Local Townsfolk')]), [id('Local Townsfolk')])
	assert.deepEqual(arrive([id('Cultivated Gardens'), id('Scrounging Corvids')]), [id('Scrounging Corvids')])
	assert.deepEqual(arrive([id('Cultivated Gardens')]), [])
	const g = table()
	const [a, b] = [put(g, 'Local Townsfolk'), put(g, 'Rambunctious Teens')]
	g.inst[a].progress = g.inst[b].progress = 2
	const x = run(g, g.location, parsedOf(CROSSING).challenge.sun)
	assert.deepEqual([x.inst[a].progress, x.inst[b].progress], [1, 1])
	g.inst[b].exhausted = true
	assert.equal(run(g, g.location, parsedOf(CROSSING).challenge.sun).inst[a].progress, 2)
})

test('Brookside: a successful Traverse scouts 1 path card for every 2 effort', () => {
	let g = table(BROOK)
	g.rangers[0].energy.FIT = 4
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	g = apply(g, { t: 'commit', energy: 4, discards: [], extra: 3, extras: [] })
	for (let k = 0; k < 10 && g.queue[0] && g.queue[0].kind !== 'scout'; k++) g = g.queue[0].kind === 'ask' ? apply(g, { t: 'answer', yes: true }) : g.queue[0].kind === 'choose' ? apply(g, { t: 'choose', uids: g.queue[0].options.slice(0, g.queue[0].min) }) : apply(g, { t: 'guideRead' })
	const h = g.queue[0]
	assert.ok(h?.kind === 'scout' && h.deck === 'path' && h.cards.length >= 2)
})

test('Busy Marketplace: a Ranger on it swaps any number of cards from hand', () => {
	const g = table()
	const m = put(g, 'Busy Marketplace')
	g.rangers[0].token = m
	const [hand, deck, other] = [g.rangers[0].hand.length, g.rangers[0].deck.length, g.rangers[1].hand.slice()]
	let x = apply(g, { t: 'manual', op: { op: 'tokens', uid: m, what: 'progress', delta: 4 } })
	for (const index of [0, 2]) x = apply(x, { t: 'pickHand', index })
	const h = x.queue[0]
	assert.ok(h.kind === 'pickHand' && h.ranger === 0 && !h.options.includes(0) && !h.options.includes(2))
	x = apply(JSON.parse(JSON.stringify(x)), { t: 'pickHand', index: null })
	assert.equal(x.queue.length, 0)
	assert.deepEqual([x.rangers[0].hand.length, x.rangers[0].deck.length], [hand, deck])
	assert.deepEqual(x.rangers[1].hand, other)
	assert.equal(x.inst[m], undefined)
	assert.match(x.log.join('\n'), /shuffles 2 cards from their hand/)
})

test('Peddlers and Townsfolk take 2 progress from another ready human who has some', () => {
	const g = table()
	const [p, t] = [put(g, 'Pertinacious Peddlers'), put(g, 'Local Townsfolk')]
	assert.equal(chal(g, t, 'mountain').inst[t].exhausted, false)
	g.inst[p].progress = g.inst[t].progress = 3
	assert.deepEqual([chal(g, p, 'mountain').inst[t].progress, chal(g, p, 'mountain').inst[p].progress], [1, 3])
	const x = chal(g, t, 'mountain')
	assert.deepEqual([x.inst[t].exhausted, x.inst[t].progress, x.inst[p].progress], [true, 1, 1])
})

test('Teens and the Broken Sculpture: exhaust your role, or take it; with an exhausted role there is no choice', () => {
	const g = table()
	const [t, s] = [put(g, 'Rambunctious Teens'), put(g, 'Broken Sculpture')]
	const asked = chal(g, t, 'sun')
	assert.equal(asked.queue[0].kind, 'ask')
	const yes = apply(asked, { t: 'answer', yes: true })
	assert.deepEqual([role(yes).exhausted, yes.rangers[0].fatigue.length], [true, 0])
	assert.equal(apply(asked, { t: 'answer', yes: false }).rangers[0].fatigue.length, 2)
	role(g).exhausted = true
	const tired = chal(g, t, 'sun')
	assert.deepEqual([tired.queue.length, tired.rangers[0].fatigue.length], [0, 2])
	assert.equal(chal(g, s, 'crest').rangers[0].injuries, 0)
	g.rangers[0].token = s
	assert.equal(chal(g, s, 'crest').rangers[0].injuries, 1)
})

test('Broken Sculpture: entry 207 once every Ranger token is on it; 4 progress just clears it', () => {
	const g = table()
	const s = put(g, 'Broken Sculpture')
	g.rangers[0].token = s
	assert.equal(nudge(g).queue.length, 0)
	const done = apply(g, { t: 'manual', op: { op: 'tokens', uid: s, what: 'progress', delta: 4 } })
	assert.ok(!done.inst[s] && !done.queue.length)
	g.rangers[1].token = s
	const h = nudge(g).queue[0]
	assert.ok(h.kind === 'guide' && h.entry === '207.2')
})

test('Etra adds 1 more progress only to another human helped by this test', () => {
	const g = table()
	const [e, t] = [put(g, 'Etra, Master of Revels'), put(g, 'Local Townsfolk')]
	g.progressTo = t
	assert.equal(chal(g, e, 'mountain').inst[t].progress, 1)
	g.progressTo = e
	assert.equal(chal(g, e, 'mountain').inst[e].progress, 0)
})

test('Festival Grounds: the last task done opens entry 205.2', () => {
	const g = table()
	const f = put(g, 'Festival Grounds')
	const help = parsedOf(g.inst[f].id).tests[0].success
	const one = run(g, f, help, 1)
	assert.deepEqual([one.inst[f].tokens, one.queue.length], [1, 0])
	const h = run(one, f, help, 1).queue[0]
	assert.ok(h.kind === 'guide' && h.entry === '205.2')
})

test('Raemon trades a supply for any energy; Corvids lose 2 birds to 3 effort', () => {
	const g = table()
	const [r, c] = [put(g, 'Raemon, Caravaneer'), put(g, 'Scrounging Corvids')]
	const sum = (x: Game) => Object.values(x.rangers[0].energy).reduce((a, b) => a + b, 0)
	let x = apply(chal(g, r, 'mountain'), { t: 'answer', yes: true })
	assert.ok(x.queue[0].kind === 'aspect')
	x = apply(x, { t: 'aspect', a: 'SPI' })
	assert.deepEqual([x.inst[r].tokens, sum(x)], [1, sum(g) + 1])
	g.inst[r].tokens = 0
	assert.equal(chal(g, r, 'mountain').queue.length, 0)
	g.inst[c].tokens = 5
	const shoo = parsedOf(g.inst[c].id).tests[0].success
	assert.deepEqual([run(g, c, shoo, 2).inst[c].tokens, run(g, c, shoo, 3).inst[c].tokens], [4, 3])
})

test('Olyv learns from every cleared path card, except at a ranger station, and spends it on another card', () => {
	for (const [loc, xp] of [[CROSSING, 1], [id('Lone Tree Station', 'Core'), 0]] as const) {
		const g = table(loc)
		const [o, t] = [put(g, 'Olyv, Ranger Aspirant'), put(g, 'Local Townsfolk')]
		assert.equal(apply(g, { t: 'manual', op: { op: 'tokens', uid: t, what: 'progress', delta: 4 } }).inst[o].tokens, xp)
		assert.equal(chal(g, o, 'sun').queue.length, 0)
		g.inst[o].tokens = 1
		const x = apply(chal(g, o, 'sun'), { t: 'answer', yes: true })
		assert.deepEqual([x.inst[o].tokens, x.inst[t].progress], [0, 1])
	}
})

test('Backalley Shortcut: Discover puts your token on it, and later may take it off', () => {
	const g = table()
	const b = put(g, 'Backalley Shortcut')
	const find = parsedOf(g.inst[b].id).tests[0].success
	const on = run(g, b, find, 2)
	assert.deepEqual([on.rangers[0].token, on.queue.length], [b, 0])
	assert.equal(apply(run(on, b, find, 2), { t: 'answer', yes: false }).rangers[0].token, null)
})

/** Wild Growth (or Pollen Clouds) as the weather. */
function bloom(side: 'A' | 'B' = 'A', tokens = 0) {
	const g = table()
	const w = g.weather[0]
	Object.assign(g.inst[w], { id: '04005', side, tokens })
	return { g, w }
}

test('Wild Growth: flora enter with 1 pollen; 4 gather on it and flip it; an empty Pollen Clouds flips back', () => {
	const { g, w } = bloom('A', 1)
	const [a, t] = [put(g, 'Cultivated Gardens'), put(g, 'Local Townsfolk')]
	assert.deepEqual([g.inst[a].pollen, g.inst[t].pollen], [1, undefined])
	const b = put(g, 'Cultivated Gardens')
	let x = nudge(g)
	assert.deepEqual([x.inst[w].side, x.inst[w].tokens], ['A', 1])
	put(g, 'Cultivated Gardens')
	x = nudge(g)
	assert.deepEqual([x.inst[w].side, x.inst[w].tokens, x.inst[a].pollen, x.inst[b].pollen], ['B', 4, undefined, undefined])
	putPathInPlay(x, id('Cultivated Gardens'), 0)
	assert.ok(!Object.values(x.inst).some((i) => i.pollen))
	const c = bloom('B', 1)
	const sneeze = run(c.g, c.w, parsedOf('04005', 'B').challenge.crest)
	assert.deepEqual([sneeze.inst[c.w].side, ...sneeze.rangers.map((R) => R.fatigue.length)], ['A', 1, 1])
	c.g.inst[c.w].tokens = 0
	assert.equal(nudge(c.g).inst[c.w].side, 'A')
	const day = newDay({ seed: 5, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash')], location: CROSSING, terrain: 'thoroughfare', weather: '04005', weatherSide: 'B', missions: [], packs: ['SiB'] })
	assert.equal(day.inst[day.weather[0]].tokens, 4)
})

test('Wild Growth, sun: 1 pollen on a flora, then 1 progress or harm off it (you choose if it has both)', () => {
	const { g, w } = bloom()
	assert.equal(chal(g, w, 'sun').queue.length, 0)
	const [a] = [put(g, 'Cultivated Gardens')]
	g.inst[a].harm = 2
	const one = chal(g, w, 'sun')
	assert.deepEqual([one.inst[a].pollen, one.inst[a].harm, one.queue.length], [2, 1, 0])
	g.inst[a].progress = 2
	const both = apply(chal(g, w, 'sun'), { t: 'answer', yes: true })
	assert.deepEqual([both.inst[a].pollen, both.inst[a].progress, both.inst[a].harm], [2, 1, 2])
	const b = put(g, 'Cultivated Gardens')
	const pick = chal(g, w, 'sun')
	assert.equal(pick.queue[0].kind, 'choose')
	assert.equal(apply(pick, { t: 'choose', uids: [b] }).inst[b].pollen, 2)
})

test('Deadfall: presence 4 on the turn of a Ranger with an exhausted role; its sun and mountain', () => {
	const g = table()
	const d = put(g, 'Deadfall')
	g.phase = 'turns'
	g.acting = 0
	assert.equal(presence(g, d), 3)
	role(g).exhausted = true
	assert.deepEqual([presence(g, d), presence(g, d, 1)], [4, 3])
	g.acting = 1
	assert.equal(presence(g, d), 3)
	assert.equal(chal(g, d, 'sun').rangers[0].fatigue.length, 1)
	role(g).exhausted = false
	const ex = apply(chal(g, d, 'sun'), { t: 'answer', yes: true })
	assert.deepEqual([role(ex).exhausted, ex.rangers[0].fatigue.length], [true, 0])
	// prey only where it already is: it doesn't move
	const [here, prey] = [put(g, 'Crowded Thoroughfare'), put(g, 'Scrounging Corvids')]
	assert.equal(chal(g, d, 'mountain').inst[here].harm, 0)
	const [f, f2] = [put(g, 'Crowded Thoroughfare'), put(g, 'Cultivated Gardens')]
	for (const u of [prey, f, f2]) Object.assign(g.inst[u], { zone: 'along', owner: null })
	const x = chal(g, d, 'mountain')
	assert.deepEqual([x.inst[d].zone, x.inst[f].harm, x.inst[f2].harm, x.inst[here].harm], ['along', 1, 1, 0])
	const far = put(g, 'Scrounging Corvids')
	g.inst[far].owner = 1
	const ask = chal(g, d, 'mountain')
	assert.equal(ask.queue[0].kind, 'choose')
	const y = apply(ask, { t: 'choose', uids: [far] })
	assert.deepEqual([y.inst[d].zone, y.inst[d].owner, y.inst[f].harm], ['reach', 1, 0])
})

test('Standing rules: the crowd parts for an injured Ranger, 4 birds are an obstacle, no humans from the Backalley Shortcut', () => {
	const g = table()
	const [c, b, t, s] = [put(g, 'Crowded Thoroughfare'), put(g, 'Scrounging Corvids'), put(g, 'Local Townsfolk'), put(g, 'Backalley Shortcut')]
	assert.ok(has(g, c, 'Obstacle') && blockedBy(g, 0, g.location) === c)
	g.rangers[1].injuries = 1
	assert.ok(!has(g, c, 'Obstacle') && !has(g, b, 'Obstacle'))
	g.inst[b].tokens = 4
	assert.ok(has(g, b, 'Obstacle') && has(g, b, 'Disconnected') && blockedBy(g, 0, g.location) === b)
	g.phase = 'turns'
	g.rangers[0].energy.SPI = 2
	g.rangers[0].token = s
	const talk = tryApply(g, { t: 'test', ranger: 0, src: null, test: 'connect', target: t })
	assert.match(JSON.stringify(talk), /can't interact with humans/)
	assert.ok(!barred(g, 0, b) && !barred(g, 1, t))
})

test('Silverfin Docks: boats go by river to three places once every token is there, without a vehicle', () => {
	const g = table('04001')
	const boats = () => travelWays(g).filter((l) => l.path === 'river' && !l.why).map((l) => l.to).sort()
	g.rangers[0].token = g.location
	assert.deepEqual(boats(), [])
	g.rangers[1].token = g.location
	assert.deepEqual(boats(), ['01377', '01387', '04002'])
	g.inst[g.location].progress = 6
	assert.equal(canTravel(g), null)
	g.phase = 'travel'
	assert.equal(card(apply(g, { t: 'travel', to: '01377', camp: false, path: 'river' })), '01377')
})
const card = (g: Game) => g.inst[g.location].id

/** A young along the way and its parent within reach of Ash, with Parental Bond. */
function family(young: string, parent: string) {
	const g = table()
	const [y, p, b] = [put(g, young), put(g, parent, 'Core'), put(g, 'Parental Bond')]
	Object.assign(g.inst[y], { zone: 'along', owner: null })
	Object.assign(g.inst[p], { exhausted: false })
	Object.assign(g.inst[b], { attachedTo: p, zone: 'attached', owner: null })
	return { g, y, p, b }
}
const tok = (g: Game, uid: number, what: 'progress' | 'harm', n: number): Game => run(g, uid, { text: '', pre: [], steps: [{ k: 'addTok', what, amt: { n }, to: { r: 'self' } }], auto: true })

test('The young: another kind of predator harms them for its presence; their own kind leaves them alone', () => {
	const g = table()
	const [y, kin] = [put(g, 'Wolhund Pup'), put(g, 'Prowling Wolhund', 'Core')]
	g.inst[kin].exhausted = false
	assert.deepEqual([chal(g, y, 'mountain').inst[y].harm, chal(g, y, 'mountain').inst[kin].exhausted], [0, false])
	const foe = put(g, 'Skittish Opilion', 'Core')
	g.inst[foe].exhausted = false
	const x = chal(g, y, 'mountain')
	assert.deepEqual([x.inst[foe].exhausted, x.inst[kin].exhausted, x.inst[y].harm], [true, false, 1])
	// without a parent in play, the crest does nothing (and asks nothing)
	const c = chal(g, y, 'crest')
	assert.deepEqual([c.queue.length, c.rangers[0].injuries], [0, 0])
})

test('Parental Bond: a ready parent takes the harm for its young, an exhausted one does not; it protects its young from you', () => {
	const { g, y, p } = family('Bearsloth Cub', 'Dozing Bearsloth')
	const x = tok(JSON.parse(JSON.stringify(g)), y, 'harm', 2)
	assert.deepEqual([x.inst[y].harm, x.inst[p].harm, x.inst[p].exhausted], [0, 2, true])
	const again = tok(x, y, 'harm', 1)
	assert.deepEqual([again.inst[y].harm, again.inst[p].harm], [1, 2])
	const c = chal(g, y, 'crest')
	assert.deepEqual([c.inst[p].exhausted, c.rangers.map((R) => R.injuries)], [true, [1, 0]])
	assert.equal(chal(c, y, 'crest').rangers[0].injuries, 1)
})

test('Parental Bond: a young cleared by harm readies the parent and injures everyone; by progress, 4 progress on the parent', () => {
	const { g, y, p } = family('Wolhund Pup', 'Prowling Wolhund')
	g.inst[p].exhausted = true
	const h = tok(g, y, 'harm', 2)
	assert.deepEqual([h.inst[y], h.inst[p].exhausted, h.rangers.map((R) => R.injuries)], [undefined, false, [1, 1]])
	const q = tok(g, y, 'progress', 6)
	assert.deepEqual([q.inst[y], q.inst[p].exhausted, q.inst[p].progress, q.rangers.map((R) => R.injuries)], [undefined, true, 4, [0, 0]])
	// the parent itself clearing takes the bond with it and hurts nobody
	const gone = tok(g, p, 'harm', 4)
	assert.ok(!gone.inst[p] && !Object.values(gone.inst).some((i) => i.id === '04020') && !gone.rangers.some((R) => R.injuries))
})

test('The young, sun: the pup wakes its parent, the Lutrinal goes to it, the eggs lose progress to a Web Wall', () => {
	const w = family('Wolhund Pup', 'Prowling Wolhund')
	w.g.inst[w.p].exhausted = true
	assert.equal(chal(w.g, w.y, 'sun').inst[w.p].exhausted, false)
	const l = family('Lutrinal Pup', 'Romping Lutrinal')
	Object.assign(l.g.inst[l.p], { zone: 'reach', owner: 1 })
	const moved = chal(l.g, l.y, 'sun').inst[l.y]
	assert.deepEqual([moved.zone, moved.owner], ['reach', 1])
	const o = family('Opilion Eggs', 'Skittish Opilion')
	o.g.inst[o.y].progress = 2
	assert.equal(chal(o.g, o.y, 'sun').inst[o.y].progress, 2)
	put(o.g, 'Web Wall', 'Core')
	assert.equal(chal(o.g, o.y, 'sun').inst[o.y].progress, 1)
})

test('Hydraworm Spawn: with harm on it, it finds a Hydraworm, never another Spawn', () => {
	const g = table()
	const y = put(g, 'Hydraworm Spawn')
	const [spawn, worm] = [id('Hydraworm Spawn'), id('Hydraworm', 'Core')]
	g.pathDeck = [spawn, worm]
	assert.deepEqual(chal(g, y, 'sun').pathDeck.length, 2)
	g.inst[y].harm = 1
	assert.deepEqual(chal(g, y, 'sun').pathDeck, [spawn])
	// and a Spawn isn't "another Hydraworm"
	const adult = put(g, 'Hydraworm', 'Core')
	g.inst[y].zone = g.inst[adult].zone
	g.inst[y].owner = g.inst[adult].owner
	assert.equal(chal(g, adult, 'mountain').inst[adult].zone, g.inst[adult].zone)
})

// ---- Missions
const onMission = (mid: string, side: 'A' | 'B', loc = CROSSING, weather = '01373') => {
	const g = table(loc)
	const d = newDay({ seed: 5, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')], location: loc, terrain: 'thoroughfare', weather, missions: [{ id: mid, side }], packs: ['SiB'] })
	const m = d.missions[0]
	// that day's mission and weather, on the cleared table
	const w = d.weather[0]
	for (const u of [m, w]) g.inst[u + 1000] = { ...d.inst[u], uid: u + 1000 }
	Object.assign(g, { missions: [m + 1000], weather: [w + 1000], next: g.next + 2000 })
	return { g, m: m + 1000, sky: w + 1000, deck: d.pathDeck.map((x) => CARDS[x].name) }
}
/** Travels to a location; the entries read on arrival. */
const goTo = (g: Game, to: string) => {
	const t = structuredClone(g)
	t.phase = 'travel'
	t.queue = [{ kind: 'travel' } as never]
	t.inst[t.location].progress = 50
	const x = apply(t, { t: 'travel', to, camp: false } as never)
	return { x, read: x.queue.flatMap((q) => (q.kind === 'guide' ? [q.entry] : [])) }
}
const roadTo = (to: string) => CARDS[to].links!.find((l) => l.path !== 'river')!.to

test('Flower Collection and Supply Run add the Cloudhive and its two swarms to the path deck', () => {
	for (const [c, side] of [['04033', 'A'], ['04034', 'A'], ['04034', 'B']] as const) assert.deepEqual(onMission(c, side).deck.filter((n) => /Cloudhive/.test(n)).sort(), ['Cloudhive', 'Cloudhive Swarm', 'Cloudhive Swarm'], c + side)
})

test('Flower Collection: each of the three flora, cleared by harm, checks its own bubble once', () => {
	const { g, m } = onMission('04033', 'A')
	const one = (x: Game, name: string, how: 'harm' | 'progress') => {
		x = structuredClone(x)
		const u = put(x, name, 'Core')
		return settle(tok(x, u, how, 20))
	}
	let x = one(g, 'Sunberry Bramble', 'progress')
	assert.equal(x.inst[m].boxes, 0)
	x = one(one(x, 'Sunberry Bramble', 'harm'), 'Sunberry Bramble', 'harm')
	assert.deepEqual([x.inst[m].boxes, x.inst[m].checked], [1, ['01266']])
	x = one(one(x, 'Tryptafolium', 'harm'), 'Hanging Cherry Moss', 'harm')
	assert.equal(x.inst[m].boxes, 3)
	assert.ok(x.log.some((l) => /Return to Etra/.test(l)))
})

test('Pollen Collection: a test on every card with pollen, the weather too', () => {
	const { g, m, sky } = onMission('04033', 'B', CROSSING, '04005')
	const u = put(g, 'Cultivated Gardens')
	delete g.inst[u].pollen
	const offered = (x: Game) => availableTests(x, 0).filter((t) => t.name === 'Collect').map((t) => t.src)
	assert.deepEqual(offered(g), [])
	g.inst[u].pollen = 2
	g.inst[sky].tokens = 1
	assert.deepEqual(offered(g).sort(), [u, sky].sort())
	const collect = (from: number, effort: number) => {
		const x = structuredClone(g)
		addJob(x, { title: 'x', eff: parsedOf('04033', 'B').tests[0].success, src: m, ranger: 0, target: from, effort })
		const y = nudge(x)
		return [y.inst[m].tokens, y.inst[u].pollen, y.inst[sky].tokens]
	}
	assert.deepEqual(collect(u, 2), [1, 1, 1])
	assert.deepEqual(collect(u, 3), [2, 0, 1])
	assert.deepEqual(collect(sky, 3), [1, 2, 0])
	// the whole test, as a player performs it on the flora
	const t = availableTests(g, 0).find((y) => y.name === 'Collect' && y.src === u)!
	let p = structuredClone(g)
	p.phase = 'turns'
	p.rangers[0].energy.FOC = 5
	p = apply(p, { t: 'test', ranger: 0, src: u, test: t.test })
	assert.equal(p.queue[0].kind, 'test')
	p = settle(apply(p, { t: 'commit', energy: 5, discards: [], extra: 0 }))
	assert.equal(p.inst[m].tokens, 2)
	// mountain: from a flora to Wild Growth; nothing without it
	const wind = run(g, m, parsedOf('04033', 'B').challenge.mountain)
	assert.deepEqual([wind.inst[u].pollen, wind.inst[sky].tokens], [1, 2])
	g.inst[sky].side = 'B'
	assert.equal(run(g, m, parsedOf('04033', 'B').challenge.mountain).inst[u].pollen, 2)
})

test('Pollen Collection: entry 1.207 only with 2 and 2 per Ranger pollen on arriving at Brookside', () => {
	for (const n of [5, 6]) {
		const { g, m } = onMission('04033', 'B', roadTo(BROOK))
		g.inst[m].tokens = n
		assert.equal(goTo(g, BROOK).read.includes('1.207'), n === 6)
	}
})

test('Supply Run: White Sky; Return Trip: Raemon comes along to Brookside, or no entry', () => {
	assert.ok(goTo(onMission('04034', 'A', roadTo('01377')).g, '01377').read.includes('1.203'))
	const { g } = onMission('04034', 'B', roadTo(BROOK))
	assert.ok(!goTo(g, BROOK).read.includes('1.205'))
	const r = put(g, 'Raemon, Caravaneer')
	assert.ok(has(g, r, 'Persistent'))
	const { x, read } = goTo(g, BROOK)
	assert.ok(x.inst[r] && read.includes('1.205'))
	g.missions = []
	assert.ok(!has(g, r, 'Persistent'))
})

test('Return Trip: supplies fall off by the feature with the fewest, and come back when it clears', () => {
	const { g, m } = onMission('04034', 'B')
	const [r, a] = [put(g, 'Raemon, Caravaneer'), put(g, 'Cultivated Gardens')]
	const sun = (x: Game) => run(x, m, parsedOf('04034', 'B').challenge.sun)
	let x = sun(g)
	assert.deepEqual([x.inst[r].tokens, x.inst[r].exhausted, x.inst[a].marks?.supply], [1, true, 1])
	// exhausted already: nothing falls off
	assert.equal(sun(x).inst[r].tokens, 1)
	x = structuredClone(x)
	const b = put(x, 'Busy Marketplace')
	x.inst[r].exhausted = false
	x = sun(x)
	assert.deepEqual([x.inst[r].tokens, x.inst[a].marks?.supply, x.inst[b].marks?.supply], [0, 1, 1])
	x = settle(tok(x, a, 'progress', 20))
	assert.deepEqual([x.inst[a], x.inst[r].tokens], [undefined, 1])
	// not offered as a choice between unequal features, but with a tie the players choose
	const tie = structuredClone(g)
	put(tie, 'Busy Marketplace')
	assert.equal(sun(tie).queue[0]?.kind, 'choose')
})

test('Lost Letter: a letter on each feature away from pivotal places; Search reads one of seven entries', () => {
	const { g, m } = onMission('04032', 'A', '01384')
	assert.ok(!CARDS[g.inst[g.location].id].pivotal)
	const a = put(g, 'Busy Marketplace')
	assert.equal(g.inst[a].marks?.letter, 1)
	assert.equal(g.inst[put(g, 'Local Townsfolk')].marks?.letter, undefined)
	const far = onMission('04032', 'A', '01377').g
	assert.ok(CARDS['01377'].pivotal)
	assert.equal(far.inst[put(far, 'Busy Marketplace')].marks?.letter, undefined)
	const tests = availableTests(g, 0).filter((t) => t.name === 'Search')
	assert.deepEqual(tests.map((t) => t.src), [a])
	let p = structuredClone(g)
	p.phase = 'turns'
	p.rangers[0].energy.AWA = 5
	p = apply(p, { t: 'test', ranger: 0, src: a, test: tests[0].test })
	p = apply(p, { t: 'commit', energy: 5, discards: [], extra: 0 })
	for (let k = 0; k < 20 && !(p.queue[0]?.kind === 'ask' && p.queue[0].options?.length === 7); k++) p = settleOne(p)
	const h = p.queue[0]
	assert.ok(h.kind === 'ask' && h.cards?.length === 7 && h.options![2] === 'Entry 1.212')
	assert.deepEqual([p.inst[a].marks?.letter, p.inst[a].progress], [0, 1])
	p = apply(p, { t: 'answer', yes: false, pick: 2 })
	assert.ok(p.queue[0].kind === 'guide' && p.queue[0].entry === '1.212' && p.queue[0].pack === 'SiB')
	assert.deepEqual([p.inst[m].checked, p.inst[m].boxes], [['1.212'], 0])
	assert.ok(!availableTests(p, 0).some((t) => t.name === 'Search'))
})
const settleOne = (g: Game): Game => {
	const h = g.queue[0]
	return h?.kind === 'choose' ? apply(g, { t: 'choose', uids: h.options.slice(0, h.min) }) : h?.kind === 'ask' ? apply(g, { t: 'answer', yes: false }) : g
}

test('Letter from Bo: found letters start the day equipped, with a seal unless it was broken', () => {
	const day = (events: string[], side: 'A' | 'B' = 'A') => {
		const g = settle(newDay({ seed: 5, day: 4, rangers: [ranger('UndauntedSeeker', 'Ash')], location: '01384', terrain: 'woods', weather: '01373', missions: [{ id: '04032', side, day: 2 }], packs: ['SiB'], events }))
		return { g, m: g.inst[g.missions[0]] }
	}
	assert.equal(day([]).m.side, 'A')
	const found = day(["FOUND BO’S LETTER (day 3)"])
	assert.deepEqual([found.m.side, found.m.zone, found.m.owner, found.m.tokens, found.m.since], ['B', 'player', 0, 1, 2])
	assert.ok(!Object.values(found.g.inst).some((i) => i.marks?.letter))
	assert.equal(day(["FOUND BO'S LETTER (day 3)", 'BROKE THE SEAL (day 3)']).m.tokens, 0)
	// a campaign saved with the letter's side up still starts
	assert.deepEqual([day(["FOUND BO'S LETTER (day 3)"], 'B').m.side, day([], 'B').m.zone], ['B', 'player'])
})

test('Letter from Bo: Peek, the injury Response of its owner, and Olyv', () => {
	const { g, m } = onMission('04032', 'B')
	Object.assign(g.inst[m], { zone: 'player', owner: 0, tokens: 1 })
	const peek = (x: Game, r: number) => availableTests(x, r).some((t) => t.name === 'Peek')
	assert.deepEqual([peek(g, 0), peek(g, 1)], [true, false])
	const hurt = (x: Game, r: number) => {
		x = structuredClone(x)
		addJob(x, { title: 'x', eff: { text: '', pre: [], steps: [{ k: 'injury', amt: { n: 1 }, who: 'you' }], auto: true }, src: null, ranger: r })
		return nudge(x)
	}
	const other = hurt(g, 1)
	assert.deepEqual([other.inst[m].tokens, other.queue.length], [1, 0])
	const own = hurt(g, 0)
	assert.equal(own.inst[m].tokens, 0)
	assert.ok(own.queue[0].kind === 'guide' && own.queue[0].entry === '1.216A')
	assert.ok(!peek(own, 0))
	const again = hurt(settle(own), 0)
	assert.equal(again.queue.length, 0)
	const read = run(g, m, parsedOf('04032', 'B').tests[0].success)
	assert.ok(read.inst[m].tokens === 0 && read.queue[0].kind === 'guide' && read.queue[0].entry === '1.216')
	put(g, 'Olyv, Ranger Aspirant')
	const met = nudge(g)
	assert.deepEqual(met.queue.flatMap((q) => (q.kind === 'guide' ? [q.entry] : [])), ['1.214'])
	assert.equal(nudge(settle(met)).queue.length, 0)
})

test('Tracking Destruction: Deadfall joins the path deck away from pivotal places, and leaves a trail instead of entering play', () => {
	assert.ok(onMission('04035', 'A', '01384').deck.includes('Deadfall'))
	assert.ok(CARDS[CROSSING].pivotal && !onMission('04035', 'A').deck.includes('Deadfall'))
	const { g, m } = onMission('04035', 'A', '01384')
	const D = id('Deadfall')
	const draw = (x: Game) => {
		x = structuredClone(x)
		putPathInPlay(x, D, 0)
		return nudge(x)
	}
	// no feature: only discarded
	const none = draw(g)
	assert.deepEqual([none.pathDiscard.at(-1), none.inst[m].attachedTo, Object.values(none.inst).some((i) => i.id === D)], [D, null, false])
	const [a, b] = [put(g, 'Busy Marketplace'), put(g, 'Cultivated Gardens')]
	let x = draw(g)
	assert.ok(x.queue[0].kind === 'choose' && x.queue[0].options.length === 2)
	x = apply(x, { t: 'choose', uids: [a] })
	assert.deepEqual([x.inst[a].harm, x.inst[b].harm, x.inst[m].attachedTo, x.queue.length], [1, 0, a, 0])
	// crest: 1 AWA from a Ranger, or it comes off
	for (const R of x.rangers) R.energy.AWA = 0
	const crest = (y: Game) => run(y, m, parsedOf('04035').challenge.crest)
	assert.equal(crest(x).inst[m].attachedTo, null)
	x.rangers[1].energy.AWA = 1
	const ask = crest(x)
	assert.ok(ask.queue[0].kind === 'choose' && ask.queue[0].options.length === 1)
	const paid = apply(ask, { t: 'choose', uids: [x.rangers[1].roleUid] })
	assert.deepEqual([paid.inst[m].attachedTo, paid.rangers[1].energy.AWA], [a, 0])
	assert.equal(apply(ask, { t: 'choose', uids: [] }).inst[m].attachedTo, null)
	// cleared by harm: discarded; by progress: set aside; the second one leads to 1.218
	const lost = settle(tok(x, a, 'harm', 20))
	assert.deepEqual([lost.inst[m].attachedTo, lost.inst[m].prey, lost.pathDiscard.includes(id('Busy Marketplace'))], [null, undefined, true])
	x = settle(tok(x, a, 'progress', 20))
	assert.deepEqual([x.inst[a], x.inst[m].prey, x.inst[m].attachedTo, x.pathDiscard.includes(id('Busy Marketplace'))], [undefined, [id('Busy Marketplace')], null, false])
	x = draw(x)
	assert.equal(x.inst[m].attachedTo, b)
	const reads = tok(x, b, 'progress', 20)
	let two = reads
	const seen: string[] = []
	for (let k = 0; k < 10 && two.queue.length; k++) {
		const h = two.queue[0]
		if (h.kind === 'guide') seen.push(h.entry)
		two = h.kind === 'guide' ? apply(two, { t: 'guideRead' }) : settle(two)
	}
	assert.equal(seen.filter((e) => e === '1.218').length, 1)
	assert.deepEqual([two.inst[m].side, two.inst[m].prey, !!find(two, D)], ['B', undefined, true])
})

test('Stop the Rampage: Deadfall enters play; harm reads 1.219, progress never clears her', () => {
	const { g, m } = onMission('04035', 'B', '01384')
	const d = put(g, 'Deadfall')
	assert.ok(g.inst[d])
	const p = tok(g, d, 'progress', 20)
	assert.deepEqual([p.inst[d].progress, p.queue.length], [20, 0])
	const h = tok(g, d, 'harm', 10)
	assert.deepEqual(h.queue.flatMap((q) => (q.kind === 'guide' ? [q.entry] : [])), ['1.219'])
	assert.equal(settle(h).inst[d], undefined)
	// mountain: nothing under 4 harm; then her sun (exhaust your role or 1 fatigue) and her crest (1 injury within reach)
	const wild = (n: number) => {
		const x = structuredClone(g)
		x.inst[d].harm = n
		return run(x, m, parsedOf('04035', 'B').challenge.mountain)
	}
	assert.equal(wild(3).queue.length, 0)
	const x = settle(wild(4))
	assert.equal(x.rangers[0].injuries, 1)
	assert.ok(role(x).exhausted || x.rangers[0].fatigue.length === 1)
	// the test is hers, and what is on her helps
	const tests = availableTests(g, 0).filter((t) => t.name === 'Remove')
	assert.deepEqual(tests.map((t) => [t.src, t.diff]), [[d, 10]])
	Object.assign(g.inst[d], { harm: 7, progress: 8 })
	g.phase = 'turns'
	g.rangers[0].energy.FIT = 3
	let t = apply(g, { t: 'test', ranger: 0, src: d, test: tests[0].test })
	const q = t.queue[0]
	assert.ok(q.kind === 'test')
	assert.deepEqual(testOptions(t, q).mods.map((y) => y.effort), [7])
	t.queue = []
	t = run(t, m, parsedOf('04035', 'B').tests[0].success)
	assert.ok(t.queue[0].kind === 'guide' && t.queue[0].entry === '1.220' && t.queue[0].pack === 'SiB')
})

// ---- step 17a: what the entries of the missions do
/** Reads this entry and those it leads to; `pick` = the option taken. */
const readOut = (g: Game, entry: string, pick = 0) => {
	let x = structuredClone(g)
	x.queue.unshift({ kind: 'guide', entry, why: 'test', pack: 'SiB' })
	const read: string[] = []
	for (let k = 0; k < 30 && x.queue.length; k++) {
		const h = x.queue[0]
		if (h.kind === 'dayOver') break
		if (h.kind === 'guide') read.push(h.entry)
		if (h.kind === 'guide' && !entryDoes(h.entry, h.pack)) assert.fail(`${h.pack} ${h.entry} is by hand`)
		x = h.kind === 'ask' ? apply(x, { t: 'answer', yes: pick === 0, pick }) : h.kind === 'guide' ? apply(x, { t: 'guideRead' }) : h.kind === 'choose' ? apply(x, { t: 'choose', uids: h.options.slice(0, h.min) }) : assert.fail(h.kind)
	}
	return { g: x, read }
}
const up = (g: Game) => g.missions.map((u) => g.inst[u].id + g.inst[u].side)
const tired = (g: Game, n = 5) => {
	for (const R of g.rangers) R.fatigue.push(...R.deck.splice(0, n))
	return g
}
const left = (g: Game) => g.rangers.map((R) => R.fatigue.length)
const wrote = (g: Game) => g.tracker?.events ?? []
const find = (g: Game, c: string) => Object.values(g.inst).find((i) => i.id === c && i.kind === 'path')

test('every Spire in Bloom entry of step 17a is in the table', () => {
	for (const e of ['210', '1.201', '1.202', '1.203', '1.204', '1.205', '1.206', '1.207', '1.208', '1.212', '1.214', '1.215', '1.216', '1.216A', '1.217', '1.218', '1.219', '1.220', '1.221', '1.223']) assert.ok(entryDoes(e, 'SiB'), e)
})

test('1.201, 1.206 and 1.207: the flowers, then the pollen, once', () => {
	const { g } = onMission('04033', 'A', BROOK)
	put(g, 'Etra, Master of Revels')
	const x = readOut(tired(g), '1.201')
	assert.deepEqual([x.read, up(x.g), wrote(x.g), left(x.g), find(x.g, '04013')], [['1.201', '1.206'], ['04033B'], ['FESTIVAL SUPPLIES GATHERED'], [3, 3], undefined])
	assert.deepEqual(up(readOut(g, '1.201', 1).g), [])
	const y = readOut(x.g, '1.207').g
	assert.deepEqual([up(y), y.rewards.includes('04204')], [[], true])
	assert.deepEqual(up(readOut(y, '1.206').g), [])
})

test('1.203 to 1.205: Raemon joins with 6 supplies, is lost, or arrives', () => {
	const { g } = onMission('04034', 'A', '01377')
	const x = readOut(g, '1.203')
	const r = find(x.g, '04015')!
	assert.deepEqual([x.read, up(x.g), r.tokens], [['1.203'], ['04034B'], 6])
	const lost = settle(tok(x.g, r.uid, 'harm', 4))
	assert.deepEqual([up(lost), find(lost, '04015'), lost.pathDiscard.includes('04015'), left(lost)], [['04034A'], undefined, false, left(x.g).map((n) => n + 3)])
	for (const [n, soothed, supplies] of [[2, 2, false], [3, 2, true], [6, 4, true]] as const) {
		const y = tired(structuredClone(x.g))
		y.inst[r.uid].tokens = n
		const z = readOut(y, '1.205', 1)
		assert.deepEqual([z.read, up(z.g), find(z.g, '04015'), wrote(z.g).length > 0], [['1.205', '1.206'], [], undefined, supplies])
		assert.deepEqual(left(z.g), left(y).map((k) => k - soothed))
	}
})

test('1.214 to 1.216: the letter is found, opened or not, and delivered', () => {
	const { g } = onMission('04032', 'A')
	const x = readOut(g, '1.215').g
	const letter = Object.values(x.inst).find((i) => i.id === '04032')!
	assert.deepEqual([letter.side, letter.zone, letter.tokens, wrote(x)], ['B', 'player', 1, ["FOUND BO'S LETTER"]])
	const opened = readOut(readOut(x, '1.216').g, '1.216A').g
	assert.deepEqual(wrote(opened), ["FOUND BO'S LETTER", 'BROKE THE SEAL'])
	const o = put(x, 'Olyv, Ranger Aspirant')
	x.inst[o].progress = 2
	tired(x)
	const y = readOut(x, '1.214').g
	assert.deepEqual([up(y), y.inst[letter.uid], y.inst[o].progress, left(y)], [[], undefined, 0, left(x).map((n) => n - 2)])
	assert.deepEqual(y.completed?.map((c) => c.id + c.side), ['04032A'])
	tired(opened)
	opened.inst[letter.uid].tokens = 0
	assert.deepEqual(left(readOut(opened, '1.214').g), left(opened))
})

test('1.218 to 1.220: Deadfall is found, and once dealt with is gone for good', () => {
	const { g, m } = onMission('04035', 'A', '01384')
	const D = id('Deadfall')
	g.inst[m].prey = [id('Busy Marketplace'), id('Cultivated Gardens')]
	g.pathDeck = [D]
	// (both features are set aside, so the mission itself opens the entry)
	const first = nudge(g)
	assert.ok(first.queue[0].kind === 'guide' && first.queue[0].entry === '1.218')
	const x = { g: settle(first) }
	assert.deepEqual([ up(x.g), x.g.inst[m].prey, x.g.pathDeck], [['04035B'], undefined, []])
	const d = find(x.g, D)!
	const over = (y: Game) => {
		assert.deepEqual([up(y), find(y, D), y.pathDiscard.includes(D), y.rewards.includes('04201')], [[], undefined, false, true])
		assert.deepEqual(y.completed?.map((c) => c.id + c.side), ['04035A'])
	}
	over(settle(tok(x.g, d.uid, 'harm', 10)))
	const freed = readOut(x.g, '1.220').g
	over(freed)
	// tomorrow: not in the Valley set any more
	const c = finishDay({ ...newCampaign('T', [], []), missions: [{ id: '04035', side: 'A', day: 1, note: '', boxes: 0 }] }, apply(freed, { t: 'endDay', reason: 'x' }))
	assert.ok(c.events.some((e) => e.startsWith('Completed: Tracking Destruction')) && c.rewards.includes('04201') && !c.missions.length)
	const valley = (events: string[]) => setAll({ ...freed, events, completed: [], tracker: undefined }, 'The Valley').includes(D)
	assert.deepEqual([valley([]), valley(c.events)], [true, false])
})

test('Return Trip and Stop the Rampage start over the next day, older saves too', () => {
	for (const mid of ['04034', '04035'])
		for (const saved of ['A', 'B'] as const) {
			const { g } = onMission(mid, 'B')
			const c = finishDay({ ...newCampaign('T', [], []), missions: [{ id: mid, side: saved, day: 1, note: '', boxes: 0 }] }, apply(g, { t: 'endDay', reason: 'x' }))
			assert.deepEqual(c.missions.map((x) => x.id + x.side), [mid + 'A'])
		}
})

// ---- step 17b: getting the festival started, and the places around Spire
test('every Spire in Bloom entry of step 17b is in the table', () => {
	for (const e of ['216.1', '216.2', '216.3', '1.222', '1.224', '201', '202', '203', '203.1', '203.2', '205', '205.1', '205.2']) assert.ok(entryDoes(e, 'SiB'), e)
})

test('216.1 opens day 8, and Wild Growth goes on the tracker', () => {
	const opens = (events: string[]) => {
		const c: Campaign = { ...newCampaign('T', [prebuiltRanger('UndauntedSeeker', 'Ash')], ['SiB']), day: 8, events }
		let g = newDay(daySetup(c, 5))
		assert.ok(g.queue[0].kind === 'guide' && g.queue[0].entry === '216.1' && g.queue[0].pack === 'SiB')
		g = apply(g, { t: 'guideRead' })
		assert.deepEqual(g.weather.map((u) => g.inst[u].id), ['04005'])
		return finishDay(c, apply(settle(g), { t: 'endDay', reason: 'x' }))
	}
	const c = opens([])
	assert.deepEqual([8, 9, 11, 14, 17, 18].map((d) => dailyWeather(c, d)), ['04005', '01373', '04005', '04005', '04005', '01375'])
	assert.ok(c.missions.some((m) => m.id === '04030' && m.side === 'A'))
	assert.deepEqual(c.dayEntries?.[18], ['216.2'])
	assert.deepEqual(opens(['Completed: Remove the Reclaimers (day 7)']).dayEntries?.[14], ['216.2'])
	// a fixed weather (difficulty) gives way too, and an older save has none written
	assert.equal(dailyWeather({ ...c, weatherMode: '01375' }, 11), '04005')
	assert.equal(dailyWeather({ ...c, dayWeather: undefined }, 11), '01374')
})

test('216.2 and 216.3: the festival opens, waits for the invasion, or comes to a bad end', () => {
	const x = readOut(onMission('04034', 'B').g, '216.2').g
	assert.deepEqual([up(x), x.tracker?.above, Object.keys(x.tracker?.weather ?? {})], [['04031A'], [{ day: 5, entry: '216.3' }], ['1', '2', '3', '4']])
	for (const [mid, side] of [['01426', 'B'], ['01427', 'A'], ['01427', 'B']] as const) {
		const y = readOut(onMission(mid, side).g, '216.2').g
		assert.deepEqual([up(y), y.tracker?.above, y.tracker?.weather], [[mid + side], [{ day: 2, entry: '216.2' }], undefined])
	}
	assert.deepEqual(up(readOut(onMission('01426', 'A').g, '216.2').g), ['01426A', '04031A'])
	const ruined = readOut(x, '216.3').g
	assert.deepEqual([up(ruined), wrote(ruined)], [[], ['BROOKSIDE INFESTED']])
	const saved = structuredClone(x)
	saved.events = ['SAVED THE FESTIVAL (day 3)']
	saved.queue.unshift({ kind: 'guide', entry: '216.3', why: 'test', pack: 'SiB' })
	assert.equal(apply(saved, { t: 'guideRead' }).queue[0].kind, 'aspect')
})

test('1.222: Brookside gets ready, and you take on one errand', () => {
	const { g } = onMission('04030', 'A', BROOK)
	for (const [pick, mission] of [[0, '04034A'], [1, '04033A']] as const) {
		const x = readOut(tired(structuredClone(g)), '1.222', pick)
		assert.deepEqual([x.read, up(x.g), left(x.g), find(x.g, '04014')?.tokens], [['1.222'], [mission], [3, 3], 2])
	}
})

test('201 to 203: the places around Spire, under attack or not', () => {
	for (const [e, loc] of [['201', '04001'], ['202', CROSSING], ['203', BROOK]]) {
		const { g } = onMission('01427', 'A', loc)
		g.pathDeck = []
		const x = readOut(g, e)
		assert.equal(x.read.at(-1), '1.224')
		assert.deepEqual(x.g.pathDeck.slice().sort(), ['01332', '01332', '01332', '01333'])
	}
	const { g } = onMission('04034', 'A')
	g.pathDeck = ['04015', '04012']
	assert.deepEqual(readOut(g, '202').g.pathDeck, ['04012'])
	const calm = table(CROSSING)
	calm.pathDeck = ['04015', '04012']
	assert.deepEqual(readOut(calm, '202').g.pathDeck, ['04015', '04012'])
})

test('203.1: the bees stay at Brookside', () => {
	const g = table(BROOK)
	g.events = ['BROOKSIDE INFESTED (day 3)']
	g.pathDeck = []
	const swarms = (x: Game) => Object.values(x.inst).filter((i) => i.id === '01284').length
	const x = readOut(g, '203')
	assert.deepEqual([x.read.at(-1), !!find(x.g, '01283'), swarms(x.g), x.g.pathDeck], ['203.1', true, 0, ['01284', '01284']])
	const y = readOut({ ...g, terrain: 'old_growth', pathDeck: ['01284', '01283', '01284'] }, '203')
	assert.deepEqual([!!find(y.g, '01283'), swarms(y.g), y.g.pathDeck], [true, 2, []])
})

test('203.2 and 205: everyone goes to the Festival Grounds, ready or not', () => {
	const { g } = onMission('04031', 'A', BROOK)
	// (everyone there: 1.209 comes next, step 17b2)
	g.noDraw = true
	const y = readOut(g, '203', 1)
	assert.deepEqual(y.read.slice(1), ['203.2', '205', '1.209'])
	const x = apply(apply({ ...g, queue: [{ kind: 'guide', entry: '203.2', why: 'test', pack: 'SiB' }] }, { t: 'guideRead' }), { t: 'guideRead' })
	x.queue = []
	const grounds = find(x, '04014')!
	assert.deepEqual([x.rangers.map((R) => R.token), grounds.tokens], [[grounds.uid, grounds.uid], 2])
	const done = readOut(tired(x), '205.2').g
	assert.deepEqual([wrote(done), left(done)], [['GROUNDS PREPARED'], [3, 3]])
	assert.deepEqual(left(readOut(done, '205.2').g), [3, 3])
	const later = structuredClone(g)
	later.events = ['GROUNDS PREPARED (day 3)']
	assert.equal(find(readOut(later, '203', 1).g, '04014')!.tokens, 0)
})

test('Spire in Bloom ticked later starts on the next perfect day', () => {
	const c: Campaign = { ...newCampaign('T', []), day: 12 }
	const joins = (p: Partial<Campaign>, on = true) => {
		const n = { ...c, ...p }
		return Object.entries(withBox(n, 'SiB', on).dayEntries ?? {}).filter(([, l]) => l.includes('216.1')).map(([d]) => Number(d))
	}
	assert.deepEqual([joins({ day: 5 }), joins({ day: 9 }), joins({}), joins({ day: 50 })], [[], [9], [21], [50]])
	assert.deepEqual(joins({ missions: [{ id: '04030', side: 'A', day: 8, note: '', boxes: 0 }] }), [])
	assert.deepEqual(joins({ dayEntries: { 21: ['216.1', '12'] } }, false), [])
	assert.deepEqual(withBox(c, 'SoS', true), { expansions: ['SoS'] })
})

// ---- step 17b2: the festival itself
const FUN = '04031'
const festival = () => {
	const t = onMission(FUN, 'B', BROOK)
	const u = put(t.g, 'Festival Grounds')
	t.g.inst[u].tokens = 0
	return { ...t, u }
}

test('every entry of the festival is in the table', () => {
	for (const e of ['1.209', '1.210', '1.211', '213', ...Array.from({ length: 14 }, (_, k) => `213.${k + 1}`), '213.5a', '213.12a']) assert.ok(entryDoes(e, 'SiB'), e)
})

test('The Festivities Begin: the Thoroughfare set at Brookside; Attend only once no tasks are left', () => {
	const t = newDay({ seed: 5, day: 14, rangers: [ranger('UndauntedSeeker', 'Ash')], location: BROOK, terrain: 'woods', weather: '01373', missions: [{ id: FUN, side: 'A' }], packs: ['SiB'] })
	assert.ok([...t.pathDeck, ...Object.values(t.inst).map((i) => i.id)].includes('04012'))
	const { g } = onMission(FUN, 'A', BROOK)
	const u = put(g, 'Festival Grounds')
	const attend = (x: Game) => availableTests(x, 0).filter((y) => y.name === 'Attend' && y.src === u)
	g.inst[u].tokens = 1
	assert.equal(attend(g).length, 0)
	g.inst[u].tokens = 0
	assert.equal(attend(g).length, 1)
	g.rangers[1].token = u
	g.rangers[0].energy.SPI = 5
	let x = apply(g, { t: 'test', ranger: 0, src: u, test: attend(g)[0].test })
	const q = x.queue[0]
	assert.ok(q.kind === 'test')
	x = apply(x, { t: 'commit', energy: 5, discards: [], extra: 0 })
	assert.ok(x.queue[0].kind === 'guide' && x.queue[0].entry === '1.209')
})

test('1.209: camp and start in the morning, unless the festival ends tomorrow', () => {
	const { g } = onMission(FUN, 'A', BROOK)
	const u = put(g, 'Festival Grounds')
	for (const R of g.rangers) R.token = u
	const late = readOut(g, '1.209').g
	assert.deepEqual([late.phase, late.ended?.camp, late.tracker?.above, up(late)], ['over', true, [{ day: 2, entry: '1.210' }], ['04031A']])
	const last = structuredClone(g)
	last.noDraw = true
	last.tracker = { events: [], next: [], cross: [], above: [{ day: 2, entry: '216.3' }] }
	assert.deepEqual(up(readOut(last, '1.209').g), ['04031B'])
})

test('1.209 now: straight to the refresh phase, with 1 time, the discard and the friends in the path deck', () => {
	const { g } = onMission(FUN, 'A', BROOK)
	const u = put(g, 'Festival Grounds')
	for (const R of g.rangers) R.token = u
	g.pathDeck = []
	g.pathDiscard = ['04012']
	g.noDraw = true
	// something of the test still to come
	addJob(g, { title: 'later', eff: { text: '', pre: [], steps: [{ k: 'injury', amt: { n: 1 }, who: 'you' }], auto: true }, src: null, ranger: 0 })
	const x = readOut(g, '1.209', 1).g
	assert.deepEqual([up(x), x.inst[x.missions[0]].tokens, x.round, x.phase], [['04031B'], 1, g.round + 1, 'turns'])
	assert.deepEqual([x.rangers.map((R) => R.token), x.rangers[0].injuries, x.pathDiscard], [[null, null], 0, []])
	assert.deepEqual(x.pathDeck.slice().sort(), ['01361', '01362', '01363', '04012', '04015', '04017'])
})

test('1.209 as you arrive: that refresh phase is only done once', () => {
	const { g } = onMission(FUN, 'A', CROSSING)
	g.inst[g.location].progress = 50
	g.events = ['GROUNDS PREPARED (day 3)']
	g.phase = 'travel'
	g.queue = [{ kind: 'travel' } as Game['queue'][number]]
	let x = apply(g, { t: 'travel', to: BROOK, camp: false })
	const read: string[] = []
	for (let k = 0; k < 40 && x.queue.length && x.round === g.round; k++) {
		const h = x.queue[0]
		if (h.kind === 'guide') read.push(h.entry)
		x = h.kind === 'ask' ? apply(x, { t: 'answer', yes: false, pick: 1 }) : h.kind === 'guide' ? apply(x, { t: 'guideRead' }) : h.kind === 'choose' ? apply(x, { t: 'choose', uids: h.options.slice(0, h.min) }) : assert.fail(h.kind)
	}
	assert.ok(read.includes('203.2') && read.includes('1.209'), read.join())
	assert.deepEqual([up(x), x.inst[x.missions[0]].tokens, x.round], [['04031B'], 1, g.round + 1])
	assert.deepEqual(x.rangers.map((R, k) => R.hand.length - g.rangers[k].hand.length), [1, 1])
})

test('1.210: the festival in the morning', () => {
	const { g } = onMission(FUN, 'A', BROOK)
	g.pathDeck = []
	g.events = ['GROUNDS PREPARED (day 3)']
	const x = readOut(g, '1.210').g
	assert.deepEqual([up(x), find(x, '04014')?.tokens, x.pathDeck.length], [['04031B'], 0, 5])
})

test('Fun and Games: a cleared human stays with 1 mirth, takes no more progress, and the mission readies', () => {
	const { g, m } = festival()
	tired(g)
	const [a, b] = [put(g, 'Local Townsfolk'), put(g, 'Local Townsfolk')]
	g.inst[m].exhausted = true
	g.inst[a].progress = g.inst[b].progress = 20
	let x = nudge(g)
	const read: string[] = []
	while (x.queue[0]?.kind === 'guide') {
		read.push(x.queue[0].entry)
		x = apply(x, { t: 'guideRead' })
	}
	assert.deepEqual(read, ['213.14', '213.14'])
	for (const u of [a, b]) assert.deepEqual([x.inst[u]?.progress, x.inst[u]?.marks?.mirth], [0, 1])
	assert.deepEqual([left(x), x.inst[m].exhausted], [[3, 3], false])
	const add = (y: Game) => run(y, a, { text: '', pre: [], steps: [{ k: 'addTok', what: 'progress', amt: { n: 1 }, to: { r: 'self' } }], auto: true }).inst[a].progress
	assert.equal(add(x), 0)
	// by harm: nothing to read, and they go
	x.inst[b].harm = 20
	const hurt = nudge(x)
	assert.deepEqual([hurt.queue.length, hurt.inst[b]], [0, undefined])
})

test('213: each friend has their own part; Bo and Olyv enjoy it together', () => {
	const meets = (c: string, events: string[] = []) => {
		const { g } = festival()
		g.events = events
		putPathInPlay(g, c, 0, 'draws', 'reach')
		g.jobs = []
		let x = nudge(g)
		const h = x.queue[0]
		assert.ok(h.kind === 'guide')
		x = apply(x, { t: 'guideRead' })
		x.queue = []
		return { x, entry: h.entry, u: find(x, c)!.uid }
	}
	const clears = (x: Game, u: number) => {
		x.inst[u].progress = 20
		x = nudge(x)
		const h = x.queue[0]
		assert.ok(h.kind === 'guide')
		return { entry: h.entry, x: apply(x, { t: 'guideRead' }) }
	}
	for (const [c, enters, cleared] of [['01362', '213.1', '213.8'], ['01361', '213.2', '213.9'], ['01363', '213.3', '213.10'], ['04013', '213.4', '213.11'], ['04017', '213.5', '213.12'], ['04015', '213.6', '213.13'], ['04009', '213.7', '213.14']]) {
		const { x, entry, u } = meets(c)
		const y = clears(x, u)
		assert.deepEqual([entry, y.entry, y.x.inst[u]?.marks?.mirth, y.x.inst[u]?.progress], [enters, cleared, 1, 0], c)
	}
	const { x, entry, u } = meets('04017', ['FRIENDS RECONCILED (day 6)', 'OLYV EARNED HER CLOAK (day 6)'])
	const olyv = find(x, '04018')!
	assert.deepEqual([entry, olyv.zone, olyv.tokens], ['213.5a', 'reach', 4])
	const y = clears(x, olyv.uid)
	assert.deepEqual([y.entry, y.x.inst[u].marks?.mirth, y.x.inst[olyv.uid].marks?.mirth], ['213.12a', 1, 1])
	assert.equal(find(meets('04015', ['SHARED A DRINK (day 6)']).x, '04015')!.tokens, find(meets('04015').x, '04015')!.tokens + 4)
})

test('Fun and Games: 3 time brings the bees; travelling turns it back, and it starts over tomorrow', () => {
	const { g, m } = festival()
	g.pathDeck = []
	g.inst[m].tokens = 2
	g.inst[g.location].marks = { mirth: 1 } // (with no mirth at all, Buzzkill is lost at once)
	const x = run(g, m, parsedOf(FUN, 'B').refresh)
	assert.ok(x.queue[0].kind === 'guide' && x.queue[0].entry === '1.211')
	const swarms = (y: Game) => Object.values(y.inst).filter((i) => i.id === '01284').map((i) => i.owner)
	const y = readOut({ ...x, queue: [] }, '1.211').g
	assert.deepEqual([up(y), !!find(y, '01283'), swarms(y).length, y.completed?.at(-1)?.side], [['04030B'], true, 2, 'A'])
	const one = structuredClone(x)
	one.queue = []
	one.rangers.splice(1)
	const z = readOut(one, '1.211').g
	assert.deepEqual([swarms(z).length, z.pathDeck], [1, ['01284']])
	const away = structuredClone(g)
	away.inst[away.location].progress = 50
	away.phase = 'travel'
	away.queue = [{ kind: 'travel' } as Game['queue'][number]]
	const gone = apply(away, { t: 'travel', to: travelWays(away).find((w) => !w.why)!.to, camp: false })
	assert.deepEqual([up(gone), gone.inst[gone.missions[0]].tokens], [['04031A'], 0])
	const c: Campaign = { ...newCampaign('T', [prebuiltRanger('UndauntedSeeker', 'Ash')], ['SiB']), missions: [{ id: FUN, side: 'A', day: 11, note: '', boxes: 0 }] }
	const night = structuredClone(g)
	night.ended = { reason: 'x', camp: true }
	assert.deepEqual(finishDay(c, night).missions.map((q) => q.id + q.side), ['04031A'])
})

// ---- step 17b3: Buzzkill, and how the festival ends
const bees = (mirth = 2) => {
	const t = onMission('04030', 'B', BROOK)
	t.g.pathDeck = []
	t.g.inst[t.m].marks = { mirth }
	return t
}
const BEES = ['01283', '01284']
const opens = (g: Game) => g.queue.flatMap((q) => (q.kind === 'guide' ? [q.entry] : []))
/** This card gets that many tokens, and the clears are checked. */
const fill = (g: Game, u: number, what: 'progress' | 'harm', n: number) => {
	g = structuredClone(g)
	g.inst[u][what] = n
	return nudge(g)
}

test('every entry of the festival’s end is in the table', () => {
	for (const e of ['1.211A', '1.211B', '1.211C', '1.213', '215', '215.1', '215.2', '215.3']) assert.ok(entryDoes(e, 'SiB'), e)
	const p = parsedOf('04030', 'B')
	assert.ok(![p.refresh, p.challenge.mountain, ...p.abilities.map((a) => a.effect)].some((e) => e!.steps.some((s) => s.k === 'manual')))
})

test('Buzzkill: predators with a bee more, and a hive harder to clear', () => {
	const { g } = bees()
	const s = put(g, 'Cloudhive Swarm', 'Core')
	const h = put(g, 'Cloudhive', 'Core')
	assert.deepEqual([g.inst[s].tokens, traitsOf(g, s).includes('predator'), threshold(g, h, 'harm'), threshold(g, h, 'prog')], [2, true, 8, 14])
	g.missions = []
	assert.deepEqual([traitsOf(g, s).includes('predator'), threshold(g, h, 'harm'), threshold(g, h, 'prog')], [false, 4, 6])
	assert.equal(g.inst[put(g, 'Cloudhive Swarm', 'Core')].tokens, 1)
})

test('Buzzkill: each refresh 1 mirth goes, from the card you choose; without any the festival is lost', () => {
	const { g, m } = bees(1)
	const b = put(g, 'Bo Talos, River Trader')
	g.inst[b].marks = { mirth: 1 }
	const x = run(g, m, parsedOf('04030', 'B').refresh)
	const h = x.queue[0]
	assert.ok(h.kind === 'choose')
	assert.deepEqual([...h.options].sort(), [b, m].sort())
	const y = apply(x, { t: 'choose', uids: [b] })
	assert.deepEqual([y.inst[b].marks!.mirth, y.inst[m].marks!.mirth, opens(y)], [0, 1, []])
	const z = run(y, m, parsedOf('04030', 'B').refresh)
	assert.deepEqual(opens(z), ['1.211A'])
	const end = apply(z, { t: 'guideRead' })
	assert.deepEqual([up(end), wrote(end), end.queue.length], [[], ['BROOKSIDE INFESTED'], 0])
	assert.equal(end.completed?.at(-1)?.side, 'B')
})

test('Buzzkill: travelling away or the day’s end loses it, once', () => {
	const { g } = bees()
	g.inst[g.location].progress = 50
	g.phase = 'travel'
	g.queue = [{ kind: 'travel' } as Game['queue'][number]]
	const to = travelWays(g).find((w) => !w.why)!.to
	const gone = apply(g, { t: 'travel', to, camp: false })
	assert.equal(opens(gone).filter((e) => e === '1.211A').length, 1)
	const camp = apply(g, { t: 'travel', to, camp: true })
	assert.deepEqual([wrote(camp), camp.ended!.entries?.map((e) => e.entry), up(camp)], [['BROOKSIDE INFESTED'], ['1.211A'], []])
	const t = bees()
	const late = run(t.g, t.m, { text: '', pre: [], steps: [{ k: 'endDay', reason: 'x' }], auto: true })
	assert.deepEqual([wrote(late), late.ended!.entries?.map((e) => e.entry)], [['BROOKSIDE INFESTED'], ['1.211A']])
})

test('Buzzkill: humans read 215, whatever their own entry; their mirth is kept if they get away', () => {
	for (const n of ['Bo Talos, River Trader', 'Local Townsfolk']) {
		const { g, m } = bees()
		const u = putPathInPlay(g, id(n), 0, 'draws', 'reach')
		assert.deepEqual(opens(g), ['215'], n)
		const stung = apply(nudge(g), { t: 'guideRead' })
		assert.equal(stung.inst[u].harm, 1, n)
		stung.inst[u].marks = { mirth: 1 }
		const away = fill(stung, u, 'progress', 20)
		assert.deepEqual(opens(away), ['215.2'], n)
		const safe = apply(away, { t: 'guideRead' })
		assert.deepEqual([safe.inst[u], safe.inst[m].marks!.mirth, safe.pathDiscard.includes(id(n))], [undefined, 3, true], n)
		const hurt = fill(stung, u, 'harm', 20)
		assert.deepEqual(opens(hurt), ['215.3'], n)
		const sore = apply(hurt, { t: 'guideRead' })
		assert.deepEqual([sore.inst[u], sore.inst[m].marks!.mirth, left(sore)], [undefined, 2, [5, 5]], n)
	}
})

test('Clearing the Cloudhive saves the festival: the bees leave, the cloak, and the night or the road', () => {
	for (const [what, entry] of [['harm', '1.211B'], ['progress', '1.211C']] as const) {
		const { g } = bees()
		const h = put(g, 'Cloudhive', 'Core')
		const b = put(g, 'Bo Talos, River Trader')
		put(g, 'Cloudhive Swarm', 'Core')
		g.pathDeck = ['01284', '04015', '04009']
		g.pathDiscard = ['01284', '04017']
		const x = fill(g, h, what, 14)
		assert.deepEqual(opens(x), [entry])
		const on = (pick: boolean) => {
			let y = apply(x, { t: 'guideRead' })
			assert.deepEqual(opens(y), ['1.213'])
			y = apply(y, { t: 'guideRead' })
			assert.equal(y.queue[0].kind, 'ask')
			return apply(y, { t: 'answer', yes: pick, pick: pick ? 0 : 1 })
		}
		const y = on(false)
		assert.deepEqual([up(y), wrote(y), y.rewards.includes('04203'), Object.values(y.inst).some((i) => BEES.includes(i.id)), y.inst[b], y.pathDeck, y.pathDiscard, y.queue.length], [[], ['SAVED THE FESTIVAL'], true, false, undefined, ['04009'], [], 0])
		const night = on(true)
		assert.deepEqual([night.ended?.at?.id, wrote(night), night.ended?.entries], [BROOK, ['SAVED THE FESTIVAL'], undefined])
	}
})

test('1.211 with no mirth at all: the bees come first, then the festival is lost', () => {
	const { g } = festival()
	g.pathDeck = []
	const x = readOut(g, '1.211')
	assert.deepEqual([x.read, up(x.g), wrote(x.g), !!find(x.g, '01283')], [['1.211', '1.211A'], [], ['BROOKSIDE INFESTED'], true])
	assert.equal(find(x.g, '01284')!.tokens, 2)
})

test('Buzzkill’s mountain readies the hive or a swarm that is exhausted', () => {
	const { g, m } = bees()
	const h = put(g, 'Cloudhive', 'Core')
	const s = put(g, 'Cloudhive Swarm', 'Core')
	g.inst[s].exhausted = true
	const x = run(g, m, parsedOf('04030', 'B').challenge.mountain)
	assert.deepEqual([x.inst[h].exhausted, x.inst[s].exhausted, x.queue.length], [false, false, 0])
})

// ---- The people on the road (step 17c)
test('every entry of Raemon, the sculpture, Bo, Olyv and the villagers is in the table', () => {
	const parts = (n: number, k: number) => [`${n}`, ...Array.from({ length: k }, (_, j) => `${n}.${j + 1}`)]
	for (const e of [...parts(206, 8), ...parts(207, 3), ...parts(208, 9), ...parts(209, 6), '214']) assert.ok(entryDoes(e, 'SiB'), e)
})
/** One of them joins you (which part opens), then is cleared (which part opens then), and the entry is carried out with this choice. */
const meet = (g: Game, c: string, how: 'progress' | 'harm', pick = 0) => {
	g = structuredClone(g)
	const u = putPathInPlay(g, c, 0, 'draws', 'reach')
	let x = nudge(g)
	const enters = opens(x)
	while (x.queue[0]?.kind === 'guide') x = apply(x, { t: 'guideRead' })
	const came = x
	x = fill(x, u, how, 20)
	const cleared = opens(x)
	x = apply(x, { t: 'guideRead' })
	if (x.queue[0]?.kind === 'ask') x = apply(x, { t: 'answer', yes: pick === 0, pick })
	return { u, enters, came, cleared, x }
}
const [RAE, BOT, OLY] = ['04015', '04017', '04018']
const helps = (g: Game, u: number) => g.missions.some((m) => g.inst[m].attachedTo === u)
const cleared20 = (g: Game, u: number, pick = 0) => {
	let x = fill(g, u, 'progress', 20)
	const entry = opens(x)
	x = apply(x, { t: 'guideRead' })
	if (x.queue[0]?.kind === 'ask') x = apply(x, { t: 'answer', yes: pick === 0, pick })
	return { entry, x }
}

test('Raemon: Helping Hand until The Hearty Brew is in play, then a drink', () => {
	const g = tired(table())
	const no = meet(g, RAE, 'progress', 1)
	assert.deepEqual([no.enters, no.cleared, left(no.x), no.x.inst[no.u], no.x.queue.length], [['206.2'], ['206.7'], [3, 3], undefined, 0])
	const yes = meet(g, RAE, 'progress', 0)
	assert.deepEqual([yes.x.inst[yes.u].progress, helps(yes.x, yes.u), left(yes.x)], [0, true, [5, 5]])
	const on = cleared20(yes.x, yes.u)
	assert.deepEqual([on.entry, on.x.inst[yes.u].progress, helps(on.x, yes.u)], [['206.6'], 0, true])
	const part = cleared20(yes.x, yes.u, 1).x
	assert.deepEqual([part.inst[yes.u], part.missions.length, left(part)], [undefined, 0, [3, 3]])
	const inn = structuredClone(yes.x)
	putPathInPlay(inn, '01359', 0, 'draws', 'along')
	inn.queue = []
	inn.jobs = []
	const drink = cleared20(inn, yes.u)
	assert.deepEqual([drink.entry, wrote(drink.x), drink.x.missions.length, drink.x.inst[yes.u], left(drink.x)], [['206.5'], ['SHARED A DRINK'], 0, undefined, [3, 3]])
	const hurt = meet(g, RAE, 'harm')
	assert.deepEqual([hurt.cleared, !!hurt.x.ended], [['206.8'], true])
})

test('Raemon, once you shared a drink: 4 more supplies, and each Ranger may use one', () => {
	const g = tired(table())
	g.events = ['SHARED A DRINK (day 4)']
	const { u, enters, came, cleared, x } = meet(g, RAE, 'progress')
	assert.deepEqual([enters, came.inst[u].tokens, cleared, x.inst[u].tokens, x.inst[u].progress], [['206.1'], 6, ['206.4'], 10, 0])
	const sum = (y: Game) => y.rangers.map((R) => Object.values(R.energy).reduce((a, b) => a + b, 0))
	const was = sum(x)
	let y = x
	const asked: number[] = []
	for (let k = 0; k < 8 && y.queue.length; k++) {
		const h = y.queue[0]
		if (h.kind === 'ask') {
			asked.push(h.ranger!)
			y = apply(y, { t: 'answer', yes: asked.length === 1, pick: asked.length === 1 ? 0 : 1 })
		} else if (h.kind === 'aspect') y = apply(y, { t: 'aspect', a: 'AWA' })
		else assert.fail(h.kind)
	}
	assert.deepEqual([asked, y.inst[u].tokens, sum(y).reduce((a, b) => a + b, 0) - was.reduce((a, b) => a + b, 0), y.inst[u].progress], [[0, 1], 9, 1, 0])
	const bye = meet(g, RAE, 'progress', 1)
	assert.deepEqual([bye.x.inst[bye.u], left(bye.x)], [undefined, [3, 3]])
})

test('Raemon on Return Trip: up to 2 supplies come back from features, or everyone rests', () => {
	const { g } = onMission('04034', 'B')
	tired(g)
	const [a, b] = [put(g, 'Busy Marketplace'), put(g, 'Cultivated Gardens')]
	const u = put(g, 'Raemon, Caravaneer')
	const none = cleared20(g, u)
	assert.deepEqual([none.entry, left(none.x), !!none.x.inst[u], none.x.queue.length], [['206.3'], [3, 3], true, 0])
	g.inst[a].marks = { supply: 1 }
	g.inst[b].marks = { supply: 2 }
	let x = cleared20(g, u).x
	assert.ok(x.queue[0].kind === 'choose')
	x = apply(x, { t: 'choose', uids: [a] })
	assert.deepEqual([x.queue.length, x.inst[u].tokens, x.inst[a].marks?.supply ?? 0, x.inst[b].marks?.supply, x.inst[u].progress, left(x)], [0, g.inst[u].tokens + 2, 0, 1, 0, [5, 5]])
	const rested = cleared20(g, u, 1).x
	assert.deepEqual([rested.inst[u].tokens, left(rested)], [g.inst[u].tokens, [3, 3]])
})

test('Broken Sculpture: on Deadfall’s trail, once', () => {
	const g = tired(table())
	const s = put(g, 'Broken Sculpture')
	for (const R of g.rangers) R.token = s
	const x = nudge(g)
	assert.deepEqual(opens(x), ['207.2'])
	const does = (pick: number) => apply(apply(x, { t: 'guideRead' }), { t: 'answer', yes: pick === 0, pick })
	assert.deepEqual([up(does(0)), does(0).inst[s], left(does(0))], [['04035A'], undefined, [5, 5]])
	assert.deepEqual([up(does(1)), does(1).inst[s], left(does(1))], [[], undefined, [3, 3]])
	g.events = ['Completed: Tracking Destruction (day 3)']
	const again = nudge(g)
	assert.deepEqual([opens(again), left(apply(again, { t: 'guideRead' }))], [['207.3'], [3, 3]])
})

test('Bo: his letter, then Olyv comes along, and they make up', () => {
	const g = tired(table())
	const take = meet(g, BOT, 'progress')
	assert.deepEqual([take.enters, take.cleared, up(take.x), take.x.inst[take.u]], [['208.4'], ['208.8'], ['04032A'], undefined])
	const wait = meet(take.x, BOT, 'progress')
	assert.deepEqual([wait.enters, wait.cleared, left(wait.x)], [['208.2'], ['208.6'], [3, 3]])
	const done = structuredClone(g)
	done.events = ['Completed: Lost Letter (day 3)', 'OLYV EARNED HER CLOAK (day 5)']
	const both = meet(done, BOT, 'progress')
	assert.deepEqual([both.enters, find(both.came, OLY)?.tokens, both.cleared], [['208.3'], 4, ['208.7']])
	assert.deepEqual([both.x.inst[both.u], find(both.x, OLY), left(both.x), both.x.rewards.includes('04202'), wrote(both.x)], [undefined, undefined, [1, 1], true, ['FRIENDS RECONCILED']])
	// Olyv has left again: the letter isn't lost twice
	const alone = structuredClone(both.came)
	delete alone.inst[find(alone, OLY)!.uid]
	const talk = cleared20(alone, both.u)
	assert.deepEqual([talk.entry, up(talk.x), left(talk.x), talk.x.queue.length], [['208.8'], [], [3, 3], 0])
	const hurt = meet(g, BOT, 'harm')
	assert.deepEqual([hurt.cleared, !!hurt.x.ended], [['208.9'], true])
})

test('Bo, once they made up: each Ranger equips a gear from hand for free, or rests', () => {
	const g = tired(table())
	g.events = ['FRIENDS RECONCILED (day 6)']
	const gear = Object.values(CARDS).find((c) => c.type === 'Gear' && c.back === 'player' && c.pack === 'Core' && c.equip === 1)!.id
	g.rangers[0].hand = [gear]
	g.rangers[1].hand = []
	const { enters, cleared, x } = meet(g, BOT, 'progress')
	assert.deepEqual([enters, cleared], [['208.1'], ['208.5']])
	const h = x.queue[0]
	assert.ok(h.kind === 'pickHand' && h.ranger === 0)
	const wears = apply(x, { t: 'pickHand', index: 0 })
	const has0 = (y: Game) => Object.values(y.inst).some((i) => i.id === gear && i.zone === 'player')
	assert.deepEqual([has0(wears), wears.rangers[0].hand.length, left(wears)], [true, 0, [5, 3]])
	const skip = apply(x, { t: 'pickHand', index: null })
	assert.deepEqual([has0(skip), skip.rangers[0].hand.length, left(skip)], [false, 3, [3, 3]])
})

test('Olyv: 4 XP earn her the cloak, and she moves to the Valley set', () => {
	const g = tired(table())
	const { u, enters, cleared, x } = meet(g, OLY, 'progress')
	assert.deepEqual([enters, cleared, helps(x, u), x.inst[u].progress], [['209.2'], ['209.5'], true, 0])
	x.inst[u].tokens = 3
	const early = cleared20(x, u)
	assert.deepEqual([early.entry, early.x.inst[u].progress, helps(early.x, u), wrote(early.x)], [['209.4'], 0, true, []])
	assert.ok(setAll(early.x, 'Lone Tree Station').includes(OLY) && !setAll(early.x, 'The Valley').includes(OLY))
	x.inst[u].tokens = 4
	const cloak = cleared20(x, u).x
	assert.deepEqual([cloak.inst[u], cloak.missions.length, wrote(cloak), left(cloak)], [undefined, 0, ['OLYV EARNED HER CLOAK'], [3, 3]])
	assert.ok(!setAll(cloak, 'Lone Tree Station').includes(OLY))
	assert.equal(setAll(cloak, 'The Valley').filter((c) => c === OLY).length, 1)
	const later = tired(table())
	later.events = ['OLYV EARNED HER CLOAK (day 5)']
	const y = meet(later, OLY, 'progress')
	assert.deepEqual([y.enters, y.came.inst[y.u].tokens, y.cleared, y.x.inst[y.u].tokens, y.x.inst[y.u].progress], [['209.1'], 4, ['209.3'], 6, 0])
	const bye = meet(later, OLY, 'progress', 1)
	assert.deepEqual([bye.x.inst[bye.u], left(bye.x)], [undefined, [3, 3]])
	assert.ok(meet(g, OLY, 'harm').x.ended)
})

test('Villagers hurt: 5 fatigue each, and they go', () => {
	const g = table()
	const u = put(g, 'Local Townsfolk')
	const x = fill(g, u, 'harm', 20)
	assert.deepEqual(opens(x), ['214'])
	const y = apply(x, { t: 'guideRead' })
	assert.deepEqual([left(y), y.inst[u]], [[5, 5], undefined])
})

// ---- Etra, Master of Revels (204)
const ETR = '04013'
const etra = (mid?: string, side: 'A' | 'B' = 'A') => tired(mid ? onMission(mid, side).g : table())
/** Answers every "trade energy" question: the first Ranger trades 2 of `from`, the others say no. */
const trade = (g: Game, from: 'AWA' | 'FIT' | 'FOC' | 'SPI', to: 'AWA' | 'FIT' | 'FOC' | 'SPI') => {
	let first = true
	for (let k = 0; k < 12 && g.queue.length; k++) {
		const h = g.queue[0]
		if (h.kind === 'aspect') g = apply(g, { t: 'aspect', a: h.options.includes(from) ? from : to })
		else if (h.kind === 'ask' && h.cards) {
			g = apply(g, { t: 'answer', yes: first, pick: first ? 0 : 1 })
			first = false
		} else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: false, pick: 1 })
		else assert.fail(h.kind)
	}
	return g
}

test('every entry of Etra is in the table', () => {
	for (const e of ['204', ...Array.from({ length: 11 }, (_, k) => `204.${k + 1}`)]) assert.ok(entryDoes(e, 'SiB'), e)
})

test('Etra: Helping Hand until 4 humans are in the path discard, then the speech, and energy traded', () => {
	const g = etra()
	const no = meet(g, ETR, 'progress', 1)
	assert.deepEqual([no.enters, no.cleared, left(no.x), no.x.inst[no.u]], [['204.4'], ['204.10'], [3, 3], undefined])
	const yes = meet(g, ETR, 'progress', 0)
	assert.deepEqual([yes.x.inst[yes.u].progress, helps(yes.x, yes.u), left(yes.x)], [0, true, [5, 5]])
	yes.x.pathDiscard = ['04012', '04012', '04009']
	const few = cleared20(yes.x, yes.u)
	assert.deepEqual([few.entry, few.x.inst[yes.u].progress, helps(few.x, yes.u)], [['204.8'], 0, true])
	yes.x.pathDiscard.push('04010')
	yes.x.rangers[0].energy = { AWA: 3, FIT: 1, FOC: 0, SPI: 0 }
	const x = trade(apply(fill(yes.x, yes.u, 'progress', 20), { t: 'guideRead' }), 'AWA', 'SPI')
	assert.deepEqual([wrote(x), x.rewards.includes('04205'), x.missions.length, x.inst[yes.u]], [['SPREAD THE WORD'], true, 0, undefined])
	assert.deepEqual([x.rangers[0].energy, left(x)], [{ AWA: 1, FIT: 1, FOC: 0, SPI: 2 }, [5, 3]])
	const hurt = meet(g, ETR, 'harm')
	assert.deepEqual([hurt.cleared, !!hurt.x.ended], [['204.11'], true])
})

test('Etra, once you spread the word: a treat; without energy it is always the rest', () => {
	const g = etra()
	g.events = ['SPREAD THE WORD (day 4)']
	for (const R of g.rangers) R.energy = { AWA: 0, FIT: 0, FOC: 0, SPI: 0 }
	const { enters, cleared, x } = meet(g, ETR, 'progress')
	assert.deepEqual([enters, cleared, left(x), x.queue.length], [['204.3'], ['204.7'], [3, 3], 0])
})

test('Etra during the preparations: one errand for the other, gone from the tracker without being completed', () => {
	const g = etra('04034')
	const same = meet(g, ETR, 'progress', 1)
	assert.deepEqual([same.enters, same.cleared, up(same.x), left(same.x)], [['204.1'], ['204.5'], ['04034A'], [3, 3]])
	const { x, u } = meet(g, ETR, 'progress', 0)
	assert.deepEqual([up(x), x.completed ?? [], left(x), x.inst[u]], [['04033A'], [], [3, 3], undefined])
	const next = finishDay({ ...newCampaign('T', [], []), missions: [{ id: '04034', side: 'A', day: 1, note: '', boxes: 0 }] }, apply(x, { t: 'endDay', reason: 'x' }))
	assert.deepEqual([next.missions.map((m) => m.id), next.events.filter((e) => /Supply Run/.test(e))], [['04033'], []])
	const back = meet(etra('04033'), ETR, 'progress', 0).x
	assert.deepEqual(up(back), ['04034A'])
	const full = etra('04033')
	full.inst[full.missions[0]].boxes = 3
	putPathInPlay(full, ETR, 0, 'draws', 'reach')
	assert.deepEqual(opens(nudge(full)), ['1.201'])
})

test('Etra on The Festivities Begin: to Festival Grounds, from the path deck or already there', () => {
	const g = etra('04031')
	g.pathDeck.push('04014')
	const { enters, cleared, x } = meet(g, ETR, 'progress')
	assert.deepEqual([enters, cleared, left(x), !!find(x, '04014'), x.pathDeck.includes('04014')], [['204.2'], ['204.6'], [3, 3], true, false])
	const nowhere = etra('04031')
	nowhere.pathDeck = nowhere.pathDeck.filter((c) => c !== '04014')
	assert.equal(find(meet(nowhere, ETR, 'progress').x, '04014'), undefined)
	const h = etra('04031')
	const u = put(h, 'Festival Grounds')
	h.inst[u].tokens = 0
	let y = meet(h, ETR, 'progress').x
	assert.ok(y.queue[0].kind === 'choose')
	y = apply(y, { t: 'choose', uids: [u] })
	assert.deepEqual([y.rangers[0].token, y.queue[0]?.kind], [u, 'choose'])
	y = apply(y, { t: 'choose', uids: [] })
	assert.deepEqual([y.rangers.map((R) => R.token), y.queue.length], [[u, null], 0])
	h.inst[u].tokens = 1
	assert.equal(meet(h, ETR, 'progress').x.queue.length, 0)
})

test('Rousing Speech: each Ranger may trade energy', () => {
	const g = table()
	for (const R of g.rangers) R.energy = { AWA: 0, FIT: 3, FOC: 0, SPI: 0 }
	g.rangers[0].hand.push('04205')
	const x = trade(apply(g, { t: 'play', ranger: 0, hand: g.rangers[0].hand.length - 1 }), 'FIT', 'FOC')
	assert.deepEqual(x.rangers.map((R) => R.energy), [{ AWA: 0, FIT: 1, FOC: 2, SPI: 0 }, { AWA: 0, FIT: 3, FOC: 0, SPI: 0 }])
})

// ---- step 17c3: Parental Bond, the Backalley Shortcut, and every entry of the box
test('every Spire in Bloom guide entry is in the table', () => {
	const parts = (e: number, n: number) => [`${e}`, ...Array.from({ length: n }, (_, k) => `${e}.${k + 1}`)]
	const all = ['1', '5', ...Array.from({ length: 24 }, (_, k) => `1.${201 + k}`), ...[[201, 0], [202, 0], [203, 2], [204, 11], [205, 2], [206, 8], [207, 3], [208, 9], [209, 6], [210, 0], [211, 0], [212, 2], [213, 14], [214, 0], [215, 3], [216, 3]].flatMap(([e, n]) => parts(e, n))]
	assert.deepEqual(all.filter((e) => !entryDoes(e, 'SiB')), [])
	assert.equal(all.length, 105)
})

/** Parental Bond is drawn by the second Ranger on this terrain. */
const bonding = (terrain: string, ready: (g: Game) => void = () => {}) => {
	const g = table()
	g.terrain = terrain
	g.pathDeck = ['04014']
	g.pathDiscard = []
	ready(g)
	putPathInPlay(g, '04020', 1)
	const x = nudge(g)
	assert.deepEqual(opens(x), ['211'])
	return apply(x, { t: 'guideRead' })
}
test('Parental Bond: the parent of each terrain is found and its young enters play', () => {
	const kin = { woods: ['Prowling Wolhund', 'Wolhund Pup'], old_growth: ['Dozing Bearsloth', 'Bearsloth Cub'], mountain_pass: ['Pouncing Atrox', 'Atrox Cub'], grassland: ['Hungry Scrof', 'Scrof Shoat'], lakeshore: ['Romping Lutrinal', 'Lutrinal Pup'], river: ['Wading Ursus', 'Ursus Cub'], ravine: ['Skittish Opilion', 'Opilion Eggs'], swamp: ['Hydraworm', 'Hydraworm Spawn'] }
	for (const [terrain, [parent, young]] of Object.entries(kin))
		for (const pile of ['pathDeck', 'pathDiscard'] as const) {
			const x = bonding(terrain, (g) => g[pile].push(id(parent, 'Core')))
			const p = find(x, id(parent, 'Core'))
			assert.ok(p && find(x, id(young)), terrain)
			assert.deepEqual([find(x, '04020')!.attachedTo, find(x, '04020')!.zone, x[pile].includes(p.id)], [p.uid, 'attached', false])
			if (p.zone === 'reach') assert.equal(p.owner, 1)
		}
})
test('Parental Bond: with two possible parents in play you choose; elsewhere another card is drawn', () => {
	const two: number[] = []
	let x = bonding('woods', (g) => {
		two.push(put(g, 'Prowling Wolhund', 'Core'), put(g, 'Prowling Wolhund', 'Core'))
		g.pathDeck.push('01262')
	})
	assert.ok(x.queue[0].kind === 'choose' && x.queue[0].options.length === 2)
	x = apply(x, { t: 'choose', uids: [two[1]] })
	assert.deepEqual([find(x, '04020')!.attachedTo, x.pathDeck.includes('01262'), !!find(x, '04021')], [two[1], true, true])
	for (const terrain of ['thoroughfare', 'woods']) {
		const y = bonding(terrain)
		assert.deepEqual([find(y, '04020'), !!find(y, '04014'), y.pathDiscard.includes('04020')], [undefined, true, true], terrain)
	}
})

/** Both tokens on the Backalley Shortcut at Spire Crossing, its entry read. */
const alley = (progress: number) => {
	const g = table()
	const u = put(g, 'Backalley Shortcut')
	put(g, 'Crowded Thoroughfare')
	g.inst[g.location].progress = progress
	for (const R of g.rangers) R.token = u
	const x = nudge(g)
	assert.deepEqual(opens(x), ['212.2'])
	return { u, x: apply(x, { t: 'guideRead' }) }
}
const offered = (g: Game) => (g.queue[0].kind === 'ask' ? g.queue[0].cards!.slice(1) : [])
const pickCard = (g: Game, c: string) => apply(g, { t: 'answer', yes: true, pick: g.queue[0].kind === 'ask' ? g.queue[0].cards!.indexOf(c) : -1 })
test('Backalley Shortcut: by thoroughfare at once, or from anywhere in the village once the threshold is met', () => {
	const { u, x } = alley(0)
	assert.deepEqual([...offered(x)].sort(), ['04003', '04004'])
	const y = apply(pickCard(x, BROOK), { t: 'answer', yes: true, pick: 0 })
	assert.deepEqual([y.inst[y.location].id, y.terrain, y.inst[u], y.ended], [BROOK, 'thoroughfare', undefined, undefined])
	const met = alley(8).x
	for (const c of ['01395', '01389', '01399', '01386', '04003']) assert.ok(offered(met).includes(c), c)
	assert.ok(!offered(met).includes('01377') && !offered(met).includes(CROSSING))
	const z = apply(pickCard(met, '01395'), { t: 'answer', yes: false, pick: 1 })
	assert.equal(z.ended?.at?.id ?? z.inst[z.location].id, '01395')
	const stay = pickCard(x, CROSSING)
	assert.deepEqual([stay.inst[u], stay.inst[stay.location].id, stay.queue.length], [undefined, CROSSING, 0])
})
test('the new Spire reads the core entry; the Backalley Shortcut reads 212.1 as it enters play', () => {
	const g = table()
	putPathInPlay(g, '04029', 0)
	assert.deepEqual(opens(nudge(g)), ['212.1'])
	assert.equal(entryDoes('5', 'SiB')!.length, entryDoes('5')!.length)
})

// ---- step 17d: one Spire, not two
const OLD = '01385'
const NEW = '04004'
test('one Spire: with the box only its own is on the map, without it only the core one', () => {
	const spires = (packs: string[]) => coreLocations(['Core', ...packs]).filter((c) => c.name === 'Spire').map((c) => c.id)
	assert.deepEqual([spires([]), spires(['SoS']), spires(['SiB'])], [[OLD], [OLD], [NEW]])
	for (const l of coreLocations(['Core', 'SiB'])) {
		const ways = travelWays(table(l.id)).map((w) => w.to)
		assert.ok(!ways.includes(OLD) && ways.length, l.name)
		// every way into the old Spire now leads to a place next to the new one
		if (l.id !== NEW && l.links!.some((x) => x.to === OLD)) assert.ok(ways.some((w) => [NEW, '04001', CROSSING, BROOK].includes(w)), l.name)
	}
	assert.ok(!onMap(OLD, ['SiB']) && onMap(OLD, []) && !onMap(NEW, []))
})
test('a campaign saved at the old Spire goes on at the new one; a day begun there goes on as it was', () => {
	const c: Campaign = { ...newCampaign('x', [prebuiltRanger('UndauntedSeeker', 'Ash')], ['SiB']), location: OLD, terrain: 'woods', day: 4 }
	const g = newDay(daySetup(c, 3))
	assert.deepEqual([g.inst[g.location].id, g.decks!.Spire], [NEW, undefined])
	assert.ok(g.pathDeck.length > 10)
	const box = { ...c, expansions: [] as string[] }
	assert.equal(withBox(box, 'SiB', true).location, NEW)
	assert.equal(withBox({ ...c, location: NEW }, 'SiB', false).location, OLD)
	const old = settle(newDay({ ...daySetup(box, 3), location: OLD }))
	old.packs = ['Core', 'SiB']
	const x = nudge(old)
	assert.equal(x.inst[x.location].id, OLD)
	assert.ok(travelWays(x).some((w) => w.to === CROSSING && !w.why))
	x.ended = { reason: 'x', at: { id: OLD, terrain: 'woods' } } as Game['ended']
	assert.equal(finishDay({ ...c, game: x }, x).location, NEW)
})
test('Journey, The Fall of Spire and their entries count the new Spire', () => {
	const at = (missions: { id: string; side: 'A' | 'B'; subject?: string }[], loc: string) =>
		settle(newDay({ seed: 5, day: 3, rangers: [ranger('UndauntedSeeker', 'Ash')], location: loc, terrain: 'thoroughfare', weather: '01373', missions: missions.map((m) => ({ ...m, day: 1 })), packs: ['SiB'] }))
	const go = (g: Game, to: string) => {
		g = structuredClone(g)
		for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
		Object.assign(g, { phase: 'travel', jobs: [], queue: [{ kind: 'travel' }] })
		g.inst[g.location].progress = 20
		return apply(g, { t: 'travel', to, camp: false })
	}
	const j = go(at([{ id: '01414', side: 'A', subject: OLD }], CROSSING), NEW)
	assert.equal(j.inst[j.location].id, NEW)
	const seen = opens(j)
	assert.ok(seen.includes('1.50') || seen.includes('1.08'), seen.join())
	assert.ok(opens(go(at([{ id: '01427', side: 'A' }], CROSSING), NEW)).includes('1.29'))
	const f = at([{ id: '01427', side: 'B' }], NEW)
	Object.values(f.inst).find((i) => i.id === '01427')!.saved = ['01361', '01362', '01363']
	assert.ok(opens(go(f, CROSSING)).includes('1.30'))
})
test('a Backalley Shortcut prompt saved with both Spires still goes where you tap', () => {
	const { x } = alley(0)
	const old = structuredClone(x)
	const h = old.queue[0]
	assert.ok(h.kind === 'ask')
	h.cards!.splice(h.cards!.indexOf(NEW), 0, OLD)
	h.options!.splice(h.cards!.indexOf(OLD), 0, 'Spire')
	for (const j of old.jobs) for (const k of Object.keys(j.picks)) if (k.endsWith(':map')) delete j.picks[k]
	for (const [tap, there] of [[OLD, NEW], [NEW, NEW], [BROOK, BROOK]]) {
		const y = apply(pickCard(old, tap), { t: 'answer', yes: true, pick: 0 })
		assert.equal(y.inst[y.location].id, there, tap)
	}
})

// ---- step 17e: the reward cards
const SHARD = '04201'
const gear = (g: Game, id: string, tokens = CARDS[id].tokens?.n ?? 0) => {
	const uid = g.next++
	g.inst[uid] = { uid, id, side: 'A', exhausted: false, progress: 0, harm: 0, tokens, zone: 'player', owner: 0, attachedTo: null, kind: 'ranger', deckOf: 0 }
	return uid
}
/** The challenge deck, with these icons on top. */
const icons = (g: Game, ...syms: ('sun' | 'mountain' | 'crest')[]) => {
	const top = syms.map((s) => g.challenge.splice(g.challenge.findIndex((c) => CHALLENGE[c].symbol === s), 1)[0])
	g.challenge.unshift(...top)
}
const hurt = (g: Game) => run(g, g.rangers[0].roleUid, { text: '', pre: [], steps: [{ k: 'injury', amt: { n: 1 } }], auto: true })
const pick = (g: Game, u: number) => {
	const h = g.queue[0]
	// (the only card it could be is chosen by the game)
	if (h?.kind !== 'choose') return g
	assert.ok(h.options.includes(u))
	return apply(g, { t: 'choose', uids: [u] })
}

test('none of the reward cards is by hand', () => {
	for (const c of ['04201', '04202', '04203', '04204', '04205']) assert.ok(!JSON.stringify(parsedOf(c)).includes('"manual"'), c)
})
test('Adaptive Glass Shard: 2 harm and a crack, and a challenge card discarded for each crack', () => {
	const g = table()
	const u = gear(g, SHARD)
	const f = put(g, 'Broken Sculpture')
	icons(g, 'crest', 'sun')
	const [n, d] = [g.challenge.length, g.challengeDiscard.length]
	const x = pick(apply(g, { t: 'ability', uid: u, line: 0, ranger: 0 }), f)
	assert.deepEqual([x.inst[f].harm, x.inst[u].tokens, x.inst[u].exhausted, n - x.challenge.length, x.challengeDiscard.length - d], [2, 1, true, 1, 1])
})
test('Adaptive Glass Shard takes the place of an injury, or not', () => {
	const g = table()
	const u = gear(g, SHARD)
	icons(g, 'crest', 'mountain')
	const asked = hurt(g)
	const q = asked.queue[0]
	assert.ok(q?.kind === 'ask' && /would suffer an injury/.test(q.text) && q.no === 'Take the injury' && /Adaptive Glass Shard/.test(q.yes!))
	const yes = apply(asked, { t: 'answer', yes: true })
	assert.deepEqual([yes.rangers[0].injuries, yes.inst[u].tokens, yes.inst[u].exhausted], [0, 2, true])
	const no = apply(asked, { t: 'answer', yes: false })
	assert.deepEqual([no.rangers[0].injuries, no.inst[u].tokens, no.inst[u].exhausted, no.queue.length], [1, 0, false, 0])
	// exhausted: nothing to offer
	g.inst[u].exhausted = true
	assert.deepEqual([hurt(g).rangers[0].injuries, hurt(g).queue.length], [1, 0])
})
test('Adaptive Glass Shard explodes: an injury, and it leaves the deck and the rewards', () => {
	const base = PREBUILT.UndauntedSeeker
	const c = newCampaign('x', [{ ...ranger('UndauntedSeeker', 'Ash'), deck: [...base.deck.slice(1), SHARD], setAside: [base.deck[0]] }])
	c.rewards = [SHARD, '04204']
	const g = structuredClone(settle(newDay({ ...daySetup(c, 5), rewards: c.rewards })))
	g.rangers[0].injuries = 0
	const u = gear(g, SHARD)
	icons(g, 'crest', 'crest')
	const x = apply(hurt(g), { t: 'answer', yes: true })
	assert.deepEqual([x.inst[u], x.rangers[0].injuries, x.rewards], [undefined, 1, ['04204']])
	x.ended = { reason: 'x', camp: true }
	const n = finishDay({ ...c, game: x }, x)
	assert.deepEqual([n.rewards, n.rangers[0].deck.includes(SHARD), n.rangers[0].deck.length, n.rangers[0].setAside], [['04204'], false, 30, []])
})
test('True Friendship: a human or the location; both with Helping Hand; not without a human', () => {
	const g = table()
	const play = (g: Game) => {
		g = structuredClone(g)
		g.rangers[0].energy.SPI = 3
		g.rangers[0].hand.push('04202')
		return apply(g, { t: 'play', ranger: 0, hand: g.rangers[0].hand.length - 1 })
	}
	assert.equal(play(g).inst[g.location].progress, g.inst[g.location].progress)
	const h = put(g, 'Raemon, Caravaneer')
	const loc = g.inst[g.location].progress
	const got = (x: Game) => [x.inst[h].progress, x.inst[g.location].progress - loc]
	assert.deepEqual(got(pick(play(g), h)), [3, 0])
	assert.deepEqual(got(pick(play(g), g.location)), [0, 3])
	const m = g.next++
	g.inst[m] = { uid: m, id: '01415', side: 'A', exhausted: false, progress: 0, harm: 0, tokens: 0, zone: 'player', owner: 0, attachedTo: h, kind: 'mission' }
	g.missions.push(m)
	assert.deepEqual(got(pick(play(g), h)), [3, 3])
})
test('Floral Cloak: dodges the area of the flora you are on; Blend moves you to a flora', () => {
	const g = table()
	const u = gear(g, '04203')
	const f = put(g, 'Sitka Buck', 'Core')
	const flora = Object.values(CARDS).find((c) => c.back === 'path' && c.pack === 'Core' && /Flora/.test(c.traits ?? '') && !/Friendly/.test(c.text ?? ''))!
	const p = put(g, flora.name, 'Core')
	const opts = (g: Game) => {
		const x = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
		const q = x.queue[0]
		assert.ok(q.kind === 'test')
		return testOptions(x, q)
	}
	const mine = (g: Game) => opts(g).extras.find((e) => /Floral Cloak/.test(e.label))
	assert.equal(mine(g), undefined)
	g.rangers[0].token = f
	assert.equal(mine(g), undefined)
	g.rangers[0].token = p
	assert.ok(mine(g)!.among!.includes(f))
	assert.ok(mine(g)!.face!.id === '04203' && /^Dodge .*Sitka Buck/.test(mine(g)!.face!.does))
	g.inst[f].zone = 'along'
	g.inst[f].owner = null
	assert.ok(!mine(g)?.among?.includes(f))
	const x = run(g, u, parsedOf('04203').tests[0].success)
	const h = x.queue[0]
	assert.ok(h ? h.kind === 'choose' && !h.options.includes(u) : x.rangers[0].token === p)
})
test('Growth Serum: 1 harm off a flora, then exhaust it or resolve its mountain effect', () => {
	const g = table()
	const u = gear(g, '04204')
	const p = put(g, 'Rotting Dolewood', 'Core') // its mountain effect: 1 harm on itself
	const other = put(g, 'Raemon, Caravaneer')
	g.inst[p].harm = 1
	let x = apply(g, { t: 'ability', uid: u, line: 0, ranger: 0 })
	if (x.queue[0]?.kind === 'choose') assert.ok(!x.queue[0].options.includes(other) && !x.queue[0].options.includes(u))
	x = pick(x, p)
	assert.deepEqual([x.inst[p].harm, x.inst[u].tokens, x.inst[u].exhausted, x.queue[0]?.kind], [0, 2, true, 'ask'])
	// both choices show the flora, not the serum
	const q = x.queue[0]
	assert.ok(q.kind === 'ask')
	assert.deepEqual(q.cards, [x.inst[p].id, x.inst[p].id])
	assert.equal(apply(x, { t: 'answer', yes: true }).inst[p].exhausted, true)
	// a game saved with this question open before it showed cards
	const old = structuredClone(x)
	const oq = old.queue[0]
	if (oq.kind === 'ask') delete oq.cards
	for (const s of old.jobs[0].eff.steps) if (s.k === 'either') delete s.onThat
	assert.equal(apply(JSON.parse(JSON.stringify(old)), { t: 'answer', yes: false }).inst[p].harm, 1)
	const m = apply(x, { t: 'answer', yes: false })
	assert.deepEqual([m.inst[p].exhausted, m.inst[p].harm], [false, 1])
})
