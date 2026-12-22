// Legacy of the Ancestors: the arcology map, path decks, illumination, power, passages, special exits,
// two weathers a day and the campaign's start.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, PREBUILT } from '../data/data'
import { LOA_VALLEY, routeLock, STRATA, THE_CHIMNEY } from '../data/arcology'
import { dailyWeather, dayWeather, entriesForDay, finishDay, LOA_START_MISSION, newCampaign, prebuiltRanger } from '../campaign/campaign'
import { apply, availableTests, canTravel, commonTargetOk, has, illuminated, keywords, newDay, P, parsedOf, testOptions, travelOptions, traitsOf, tryApply, zoneCards, type DaySetup } from './engine'
import { effect } from './dsl'
import type { Game } from './types'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
const byName = (n: string, pack = 'LoA') => Object.values(CARDS).find((c) => c.name === n && c.pack === pack)!.id
const setup = (location: string, terrain = 'ancient_ruins', seed = 5, n = 2): DaySetup => ({
	seed,
	day: 1,
	rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('VoiceoftheElders', 'Bryn')].slice(0, n),
	location,
	terrain,
	weather: '03249',
	missions: [],
	packs: ['LoA'],
	story: 'loa',
	dayWeather: { valley: { id: '01374', side: 'A' }, arcology: { id: '03249', side: 'A' } },
})
function settle(g: Game): Game {
	for (let k = 0; k < 60 && g.queue.length && !g.ended; k++) {
		const h = g.queue[0]
		if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') g = apply(g, { t: 'guideRead' })
		else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, h.min) })
		else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: true })
		else if (h.kind === 'manual') g = apply(g, { t: 'manualDone' })
		else if (h.kind === 'aspect') g = apply(g, { t: 'aspect', a: h.options[0] })
		else if (h.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
		else if (h.kind === 'pickHand') g = apply(g, { t: 'pickHand', index: h.optional ? null : h.options[0] })
		else break
	}
	return g
}
/** Put a path card into play (along the way unless said otherwise) and return its uid. */
function put(g: Game, id: string, place: 'along' | 'reach' = 'along'): { g: Game; uid: number } {
	const before = new Set(Object.keys(g.inst).map(Number))
	g = apply(g, { t: 'manual', op: { op: 'search', from: 'collection', id, ranger: 0, place } })
	const uid = Object.keys(g.inst).map(Number).find((u) => !before.has(u) && g.inst[u].id === id)!
	return { g, uid }
}
/** Empty the table of path cards so a test starts clean. */
function clearTable(g: Game): Game {
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	return g
}

test('card text: Legacy of the Ancestors path cards keep their icons (tests and challenge effects are read)', () => {
	const vest = parsedOf(byName('Overgrown Vestiges'))
	assert.equal(vest.tests.length, 1, 'Overgrown Vestiges has its Discover test')
	assert.match(vest.tests[0].gate ?? '', /illuminated/)
	const light = parsedOf(byName('Bustling Lightbringer'))
	assert.equal(light.challenge.sun?.cond?.c, 'and')
	const talpid = parsedOf(byName("Talpid's Squeeze"), 'B')
	assert.equal(talpid.arrival.length, 3, 'three arrival lines')
	assert.ok(talpid.challenge.mountain, 'the challenge effect is not part of the arrival setup')
	assert.equal(talpid.tests[0].name, 'Disassemble')
})

test('map: strata, the Legacy of the Ancestors Valley and locked passages', () => {
	assert.equal(Object.keys(STRATA).length, 20)
	assert.equal(Object.values(STRATA).filter((s) => s === 1).length, 6)
	assert.equal(routeLock('03264', '03254'), 'flooded')
	assert.equal(routeLock('03254', '03264'), 'flooded', 'both ways')
	assert.equal(routeLock('03251', '03260'), null)
	// Spire in a Legacy of the Ancestors campaign: only Kobo's Market and Greenbriar Knoll (no Spire in Bloom streets)
	const g = settle(newDay(setup('01385', 'woods')))
	g.phase = 'travel'
	const to = travelOptions(g).map((o) => card(o.to).name)
	assert.deepEqual(to.sort(), ['Greenbriar Knoll', "Kobo's Market"])
	assert.ok(travelOptions(g).every((o) => LOA_VALLEY.includes(o.to)))
})

test('passages: a locked route opens only after its passage is cleared at that location', () => {
	let g = settle(newDay(setup(byName('Scuttler Network'), 'cave_system')))
	g = clearTable(g)
	g.inst[g.location].progress = 99
	g.phase = 'travel'
	g.queue = [{ kind: 'travel' }]
	const terminal = byName('Terminal Artery')
	const opt = travelOptions(g).find((o) => o.to === terminal)!
	assert.equal(opt.lock, 'flooded')
	assert.match(opt.blocked ?? '', /Flooded Passage/)
	assert.match(tryApply(g, { t: 'travel', to: terminal, camp: false }).err ?? '', /Flooded Passage/)
	// clearing the Flooded Passage: "You will be able to travel from this location along routes locked by the [swim] icon"
	const st = parsedOf(byName('Flooded Passage')).clear[0].effect.steps
	assert.ok(st.some((x) => x.k === 'unlock'))
	g.unlocked = ['flooded']
	assert.equal(travelOptions(g).find((o) => o.to === terminal)!.blocked, undefined)
	g = apply(g, { t: 'travel', to: terminal, camp: false })
	assert.equal(card(g.inst[g.location].id).name, 'Terminal Artery')
	assert.deepEqual(g.unlocked, [], 'the passage only counts at the location it was cleared')
})

test('passages: progress goes on a Flooded Passage only from a Ranger with a Rebreather equipped', () => {
	let g = settle(newDay(setup(byName('Scuttler Network'), 'cave_system')))
	let fp: number
	;({ g, uid: fp } = put(g, byName('Flooded Passage')))
	const add = (g: Game) => {
		g.acting = 0
		g.jobs.push({ title: 't', eff: effect('Add 2[progress] to Flooded Passage.'), src: null, ranger: 0, effort: 0, target: null, that: null, stage: 'cond', i: 0, picks: {} })
		return apply(g, { t: 'manual', op: { op: 'note', text: 'run' } })
	}
	g = add(g)
	assert.equal(g.inst[fp].progress, 0, 'no Rebreather: no progress')
	g = apply(g, { t: 'manual', op: { op: 'search', from: 'collection', id: byName('Rebreather'), ranger: 0, place: 'play' } })
	g = add(g)
	assert.equal(g.inst[fp].progress, 2, 'with a Rebreather equipped')
})

test('path deck: below the Valley the Arcology set replaces the Valley set', () => {
	const g = newDay(setup(byName('Orlin\'s Vault'), 'ancient_ruins'))
	const sets = g.pathDeck.map((id) => card(id).set)
	assert.equal(sets.filter((s) => s === 'Arcology').length, 3)
	assert.equal(sets.filter((s) => s === 'The Valley' || s === 'Valley').length, 0)
	assert.equal(sets.filter((s) => s === 'Ancient Ruins').length, g.pathDeck.length - 3)
})

test('path deck: the Arteries take 2, all or 1 Artery cards (Terminal Artery sets the rest aside, Refresh brings one back)', () => {
	const artery = (n: string) => newDay(setup(byName(n), 'ancient_ruins')).pathDeck.filter((id) => card(id).set === 'Artery').length
	assert.equal(artery('Severed Artery'), 2)
	assert.equal(artery('Branching Artery'), 5)
	let g = newDay(setup(byName('Terminal Artery'), 'ancient_ruins'))
	assert.equal(g.pathDeck.filter((id) => card(id).set === 'Artery').length, 1)
	assert.equal(g.decks!['Artery (set aside)'].length, 4)
	const rf = parsedOf(byName('Terminal Artery')).refresh!
	assert.equal(rf.steps[0].k, 'sideShuffleIn')
	g = settle(g)
	const before = g.pathDeck.filter((id) => card(id).set === 'Artery').length + g.pathDiscard.filter((id) => card(id).set === 'Artery').length
	const left0 = g.decks!['Artery (set aside)'].length
	g.jobs.push({ title: 'Refresh', eff: rf, src: g.location, ranger: 0, effort: 0, target: null, that: null, stage: 'cond', i: 0, picks: {} })
	g = apply(g, { t: 'manual', op: { op: 'note', text: 'run' } })
	assert.equal(g.decks!['Artery (set aside)'].length, left0 - 1)
	assert.equal(g.pathDeck.filter((id) => card(id).set === 'Artery').length + g.pathDiscard.filter((id) => card(id).set === 'Artery').length, before + 1)
})

test('path deck: Oasis of Sunlight adds 3 Woods cards; pivotal locations use their own set', () => {
	const oasis = newDay(setup(byName('Oasis of Sunlight'), 'cave_system'))
	assert.equal(oasis.pathDeck.filter((id) => card(id).set === 'Woods').length, 3)
	const cage = newDay(setup(byName('The Cage'), 'ancient_ruins'))
	assert.ok(cage.pathDeck.some((id) => card(id).set === 'The Cage'))
	assert.ok(!cage.pathDeck.some((id) => card(id).set === 'Arcology'))
})

test('illumination: Powered [1] lights the Lightbringer and its area; lit cards lose Obstacle and gain tests', () => {
	let g = settle(newDay(setup(byName('Orlin\'s Vault'), 'ancient_ruins')))
	g = clearTable(g)
	let lb: number, vest: number
	;({ g, uid: lb } = put(g, byName('Bustling Lightbringer')))
	;({ g, uid: vest } = put(g, byName('Overgrown Vestiges')))
	g.inst[lb].zone = 'along'
	g.inst[vest].zone = 'along'
	g.inst[lb].tokens = 0
	assert.equal(illuminated(g, vest), false)
	assert.ok(has(g, vest, 'Obstacle'))
	assert.ok(!availableTests(g, 0).some((t) => t.src === vest))
	g.inst[lb].tokens = 1
	assert.ok(keywords(g, lb).includes('Illumination'))
	assert.equal(illuminated(g, vest), true)
	assert.ok(!has(g, vest, 'Obstacle'), 'the way becomes clear')
	assert.ok(availableTests(g, 0).some((t) => t.src === vest && t.name === 'Discover'))
	// a card within reach is in another area: not lit
	g.inst[vest].zone = 'reach'
	g.inst[vest].owner = 0
	assert.equal(illuminated(g, vest), false)
})

test('illumination: a lit predator loses Ambush; "Powered [N]" challenge effects need the power', () => {
	let g = settle(newDay(setup(byName('Drenching Chamber'), 'flooded_ruins')))
	g = clearTable(g)
	let ax: number, quisi: number
	;({ g, uid: ax } = put(g, byName('Veiled Axolotak')))
	assert.ok(has(g, ax, 'Ambush'))
	;({ g, uid: quisi } = put(g, byName('Quisi Vos, Rapscallion')))
	g.inst[quisi].zone = g.inst[ax].zone
	g.inst[quisi].owner = g.inst[ax].owner
	assert.ok(!has(g, ax, 'Ambush'), 'Quisi (Illumination) lights its area')
	const sun = P(g, ax).challenge.sun!
	assert.ok(sun)
	const pw = effect('Powered [2]: Discard 1 power from this feature.')
	assert.deepEqual(pw.cond, { c: 'powered', n: 2 })
})

test("light from Ranger cards: Quisi's Lantern lights within reach while it has gleams; the Lambance Rig lights a path card until the end of the turn", () => {
	let g = settle(newDay(setup(byName('Orlin\'s Vault'), 'ancient_ruins')))
	g = clearTable(g)
	let maw: number
	;({ g, uid: maw } = put(g, byName('Snapping Maw'), 'reach'))
	g.inst[maw].owner = 0
	assert.equal(illuminated(g, maw), false)
	g = apply(g, { t: 'manual', op: { op: 'search', from: 'collection', id: byName("Quisi's Lantern"), ranger: 0, place: 'play' } })
	const lantern = Object.values(g.inst).find((i) => card(i.id).name === "Quisi's Lantern")!
	assert.ok(lantern.tokens > 0)
	assert.equal(illuminated(g, maw), true)
	lantern.tokens = 0
	assert.equal(illuminated(g, maw), false)
	const rig = parsedOf(byName('Lambance Rig')).abilities[0].effect
	g.jobs.push({ title: 'rig', eff: rig, src: lantern.uid, ranger: 0, effort: 0, target: null, that: null, stage: 'cond', i: 0, picks: {} })
	g = apply(g, { t: 'manual', op: { op: 'note', text: 'run' } })
	if (g.queue[0]?.kind === 'choose') g = apply(g, { t: 'choose', uids: [maw] })
	assert.equal(illuminated(g, maw), true)
	g = apply(g, { t: 'rest', ranger: 0 })
	assert.equal(illuminated(g, maw), false, 'until the end of the turn')
})

test('Glitterain: "for the rest of this test all areas count as illuminated", and it ends with the test', () => {
	const e = parsedOf('03250').challenge.mountain!
	assert.equal(e.steps[0].k, 'allLit')
})

test('Mycelial cards share traits, keywords and challenge effects', () => {
	let g = settle(newDay(setup(byName('Mycelial Conclave'), 'fungal_forest')))
	g = clearTable(g)
	let a: number, b: number
	;({ g, uid: a } = put(g, byName('Poison Mushroom')))
	;({ g, uid: b } = put(g, byName('Parasitic Mushroom')))
	assert.ok(traitsOf(g, a).includes('hazard'), 'Poison Mushroom gains Hazard from the Parasitic Mushroom')
	assert.ok(has(g, b, 'Fatiguing'), 'Parasitic Mushroom gains Fatiguing from the Poison Mushroom')
})

test('Dangerous: a dangerous card that fatigues you also injures you', () => {
	let g = settle(newDay(setup(byName('Mycelial Conclave'), 'fungal_forest', 5, 1)))
	g = clearTable(g)
	let sm: number
	;({ g, uid: sm } = put(g, byName('Spore Mushroom'), 'reach'))
	g.inst[sm].exhausted = false
	assert.ok(has(g, sm, 'Dangerous'))
	const inj = g.rangers[0].injuries
	g.jobs.push({ title: 't', eff: effect('It fatigues you.'), src: sm, ranger: 0, effort: 0, target: null, that: [sm], stage: 'cond', i: 0, picks: {} })
	g = apply(g, { t: 'manual', op: { op: 'note', text: 'run' } })
	assert.equal(g.rangers[0].injuries, inj + 1)
})

test("Untraversable and Connect: the Ferrymen can't be Traversed, but Mycelial features can be Connected with while they're in play", () => {
	let g = settle(newDay(setup(byName('Mycelial Conclave'), 'fungal_forest')))
	g = clearTable(g)
	let fm: number, gm: number
	;({ g, uid: gm } = put(g, byName('Glowing Mushroom')))
	assert.equal(commonTargetOk(g, 'connect', gm), false)
	;({ g, uid: fm } = put(g, byName('The Ferrymen')))
	assert.equal(commonTargetOk(g, 'traverse', fm), false)
	assert.equal(commonTargetOk(g, 'connect', gm), true)
})

test("Talpid's Squeeze: no travel while debris is on the location", () => {
	const g = settle(newDay(setup(byName("Talpid's Squeeze"), 'fungal_forest')))
	g.inst[g.location].progress = 99
	for (const i of Object.values(g.inst)) if (i.kind === 'path') i.exhausted = true
	g.inst[g.location].tokens = 1
	assert.match(canTravel(g) ?? '', /debris/)
	g.inst[g.location].tokens = 0
	assert.equal(canTravel(g), null)
})

test('locations: Inverted Forest commits 1 effort to common tests while your token is on it; Drenching Chamber lets you pay any energy for +1', () => {
	let g = settle(newDay(setup(byName('Inverted Forest'), 'cave_system')))
	g = clearTable(g)
	g.rangers[0].token = g.location
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	const pr = g.queue[0]
	assert.equal(pr.kind, 'test')
	assert.ok(testOptions(g, pr as Extract<Game['queue'][0], { kind: 'test' }>).mods.some((m) => m.label === 'Inverted Forest' && m.effort === 1))
	let d = settle(newDay(setup(byName('Drenching Chamber'), 'cave_system')))
	d = clearTable(d)
	d = apply(d, { t: 'test', ranger: 0, src: null, test: 'traverse', target: d.location })
	assert.ok(testOptions(d, d.queue[0] as Extract<Game['queue'][0], { kind: 'test' }>).extras.some((x) => /Drenching Chamber: spend 1/.test(x.label)))
})

test('Arcology Threshold: in a Legacy of the Ancestors campaign, clearing it lets you go down to the Chimney at once (Ancient Ruins); the Chimney brings out the Spiral Stairway', () => {
	let g = settle(newDay({ ...setup('01385', 'woods'), weather: '01374' }))
	g = clearTable(g)
	let th: number
	;({ g, uid: th } = put(g, '01360', 'reach'))
	const clear = parsedOf('01360').clear[0].effect
	assert.ok(clear.steps.some((s) => s.k === 'exitNow'))
	g.jobs.push({ title: 'Arcology Threshold: clear', eff: clear, src: th, ranger: 0, effort: 0, target: null, that: null, stage: 'cond', i: 0, picks: {} })
	g = apply(g, { t: 'manual', op: { op: 'note', text: 'run' } })
	assert.equal(g.queue[0].kind, 'guide')
	assert.equal((g.queue[0] as { entry: string }).entry, '58')
	g = apply(g, { t: 'guideRead' })
	assert.equal(g.queue[0].kind, 'ask')
	g = apply(g, { t: 'answer', yes: true })
	assert.equal(g.phase, 'travel')
	assert.equal(g.queue[0].kind, 'travel')
	const opts = travelOptions(g)
	assert.ok(opts.some((o) => o.to === THE_CHIMNEY && o.exit && o.path === 'ancient_ruins'))
	g.inst[g.location].progress = 0 // the location doesn't need its progress for this
	g = apply(g, { t: 'travel', to: THE_CHIMNEY, camp: false })
	assert.equal(g.inst[g.location].id, THE_CHIMNEY)
	assert.equal(g.terrain, 'ancient_ruins')
	assert.equal(g.cameFrom, 'Spire')
	// below the Valley: the arcology weather comes into play
	assert.equal(g.inst[g.weather[0]].id, '03249')
	g = settle(g)
	assert.ok(Object.values(g.inst).some((i) => card(i.id).name === 'The Spiral Stairway'), 'traveled from Spire: The Spiral Stairway')
	assert.ok(!Object.values(g.inst).some((i) => card(i.id).name === 'The Plinth'))
})

test('Arcology Threshold in Lure of the Valley: only its guide entry (no trip below)', () => {
	let g = settle(newDay({ ...setup('01385', 'woods'), story: undefined, packs: [], dayWeather: undefined, weather: '01373' }))
	let th: number
	;({ g, uid: th } = put(g, '01360', 'reach'))
	g.jobs.push({ title: 'clear', eff: parsedOf('01360').clear[0].effect, src: th, ranger: 0, effort: 0, target: null, that: null, stage: 'cond', i: 0, picks: {} })
	g = apply(g, { t: 'manual', op: { op: 'note', text: 'run' } })
	g = apply(g, { t: 'guideRead' })
	assert.notEqual(g.queue[0]?.kind, 'ask')
	assert.notEqual(g.phase, 'travel')
})

test('Elevated Passage: with every Ranger token on it, travel goes up a stratum (Cave System), or to the Valley from stratum 1', () => {
	let g = settle(newDay(setup(byName('Severed Artery'), 'ancient_ruins')))
	g = clearTable(g)
	let ep: number
	;({ g, uid: ep } = put(g, byName('Elevated Passage')))
	for (const R of g.rangers) R.token = ep
	g.phase = 'travel'
	const up = travelOptions(g).filter((o) => o.exit)
	assert.ok(up.length > 0 && up.every((o) => STRATA[o.to] === 1 && o.path === 'cave_system' && o.entry === '155.1'))
	g.inst[g.location] = { ...g.inst[g.location], id: THE_CHIMNEY }
	const top = travelOptions(g).filter((o) => o.exit)
	assert.ok(top.every((o) => LOA_VALLEY.includes(o.to) && o.to !== '01396'))
})

test('weather: two weathers a day in Legacy of the Ancestors, swapped when you change maps', () => {
	const c = newCampaign('L', [prebuiltRanger('UndauntedSeeker', 'Ash')], ['SiB', 'MoP'], 'loa')
	assert.equal(c.story, 'loa')
	assert.deepEqual(c.expansions, ['LoA', 'MoP'])
	assert.equal(c.weather, '01374', 'day 1 is Downpour (the prologue says so too)')
	assert.equal(c.missions[0].id, LOA_START_MISSION)
	assert.equal(card(LOA_START_MISSION).name, 'The Descent')
	assert.deepEqual(c.entries, ['Prologue'])
	assert.deepEqual(dayWeather({ ...c, location: THE_CHIMNEY }, 7), { id: '03250', side: 'B' }, 'Shimmering Runoff below on days 7–8')
	assert.equal(dailyWeather(c, 7), '01375', 'Howling Winds above')
	assert.deepEqual(entriesForDay(c, 4), ['199.2'])
	assert.deepEqual(entriesForDay(c, 3), [], 'no Lure of the Valley entries')
	// a day that ends below the Valley gives the next day's arcology weather
	let g = settle(newDay({ ...setup(THE_CHIMNEY, 'ancient_ruins'), rangers: [ranger('UndauntedSeeker', 'Ash')] }))
	g.ended = { reason: 'x', camp: true }
	const n = finishDay({ ...c, day: 3 }, g)
	assert.equal(n.location, THE_CHIMNEY)
	assert.equal(n.weather, '03250')
	assert.equal(card(n.weather).name, 'Glitterain')
})

test('LoA reader: the new phrasing turns into steps', () => {
	assert.equal(effect('Move 1 power from one machine to another.').steps[0].k, 'moveTok')
	assert.equal(effect('Powered [1]: Add 1 power to the machine with the least power.').steps[0].k, 'addTok')
	assert.deepEqual(effect('If this predator is illuminated, [right_arrow] Discard 1[progress] from it.').cond, { c: 'lit', who: 'self', negate: false })
	assert.deepEqual(effect('If within reach is not illuminated [then] Suffer 1 fatigue.').cond, { c: 'lit', area: 'reach', negate: true })
	assert.equal(effect('If there is a water feature in another area, exhaust it [right_arrow] Move this being to that area.').cond?.c, 'exists')
	assert.equal(effect('You will be able to travel from this location along routes locked by the [lock] icon.').steps[0].k, 'unlock')
})

test('days at every Legacy of the Ancestors location play out without crashing', () => {
	const locs = Object.values(CARDS).filter((c) => c.type === 'Location' && c.pack === 'LoA')
	let seed = 1
	for (const loc of locs)
		for (let rep = 0; rep < 3; rep++, seed++) {
			const terrain = loc.links?.[0]?.path ?? 'ancient_ruins'
			let g = settle(newDay({ ...setup(loc.id, terrain, seed) }))
			for (let k = 0; k < 250 && !g.ended; k++) {
				const h = g.queue[0]
				if (h) {
					if (h.kind === 'test') {
						// a card can't be both played for its effect and committed
						const x = testOptions(g, h).extras.filter((y) => y.cost?.aspect !== h.aspect || g.rangers[h.ranger].energy[h.aspect] > y.cost.n).slice(0, 1)
						const c = tryApply(g, { t: 'commit', energy: 1, discards: x[0]?.hand ? [] : [0], extra: 0, dodgeRole: true, extras: x.map((y) => y.key) })
						g = c.err ? apply(g, { t: 'cancelTest' }) : c.g
					}
					else if (h.kind === 'travel') {
						const opts = travelOptions(g).filter((o) => !o.blocked)
						g = canTravel(g) == null && opts.length ? apply(g, { t: 'travel', to: opts[k % opts.length].to, camp: false }) : apply(g, { t: 'stay' })
					} else if (h.kind === 'equip') g = apply(g, { t: 'manual', op: { op: 'discard', uid: zoneCards(g, 'player', h.ranger).filter((i) => i.kind === 'ranger')[0].uid } })
					else if (h.kind === 'dayOver') break
					else g = settle(g)
					continue
				}
				const r = g.rangers.findIndex((x, i) => !x.rested && (g.lastTurn !== i || g.rangers.filter((y) => !y.rested).length === 1))
				if (r < 0) break
				const R = g.rangers[r]
				const tests = availableTests(g, r).filter((t) => R.energy[t.aspect] > 0)
				const t = tests[(seed * k) % Math.max(1, tests.length)]
				if (t && k % 3 !== 2) {
					const target = t.needsTarget ? (t.test === 'traverse' ? g.location : (Object.values(g.inst).find((i) => commonTargetOk(g, String(t.test), i.uid))?.uid ?? null)) : null
					const res = tryApply(g, { t: 'test', ranger: r, src: t.src, test: t.test, target })
					g = res.err ? apply(g, { t: 'rest', ranger: r }) : res.g
				} else g = apply(g, { t: 'rest', ranger: r })
			}
			assert.ok(g.round >= 1, card(loc.id).name)
		}
})
