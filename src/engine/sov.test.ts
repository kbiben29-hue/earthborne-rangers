// Stewards of the Valley: spirits, spiritspeaking, abilities that happen at a moment, aspirations.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, PREBUILT } from '../data/data'
import { apply, availableTests, canTravel, commonTargetOk, equipUsed, newDay, parsedOf, testOptions, tryApply, zoneCards, type DaySetup } from './engine'
import type { Game, Inst } from './types'
import { finishDay, newCampaign } from '../campaign/campaign'

const ranger = (k: string, name: string) => ({ name, role: PREBUILT[k].role, aspect: PREBUILT[k].aspect, deck: PREBUILT[k].deck })
const setup = (seed = 7): DaySetup => ({ seed, day: 1, rangers: [ranger('UndauntedSeeker', 'Ash')], location: '01378', terrain: 'woods', weather: '01373', missions: [] })
function settle(g: Game): Game {
	for (let k = 0; k < 30 && g.queue.length && !g.ended; k++) {
		const h = g.queue[0]
		if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
		else if (h.kind === 'guide') g = apply(g, { t: 'guideRead' })
		else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, h.min) })
		else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: true })
		else if (h.kind === 'manual') g = apply(g, { t: 'manualDone' })
		else if (h.kind === 'aspect') g = apply(g, { t: 'aspect', a: h.options[0] })
		else if (h.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
		else if (h.kind === 'pickHand') g = apply(g, { t: 'pickHand', index: h.options[0] })
		else break
	}
	return g
}
/** A clean table: no path cards, plenty of energy. */
function table(): Game {
	const g = structuredClone(settle(newDay(setup())))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	g.rangers[0].energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
	return g
}
function put(g: Game, id: string, zone: Inst['zone'], extra: Partial<Inst> = {}): number {
	const uid = g.next++
	g.inst[uid] = { uid, id, side: 'A', exhausted: false, progress: 0, harm: 0, tokens: card(id).tokens?.n ?? 0, zone, owner: 0, attachedTo: null, kind: 'ranger', deckOf: 0, ...extra }
	return uid
}
/** Commit to the test in progress, with a challenge card of known value on top. */
function commit(g: Game, energy: number, extras: string[] = []): Game {
	g = structuredClone(g)
	g.challenge.unshift(g.challenge.find((c) => !CHALLENGE_NEG(c)) ?? g.challenge[0])
	return apply(g, { t: 'commit', energy, discards: [], extra: 0, extras })
}
import { CHALLENGE } from '../data/data'
const CHALLENGE_NEG = (c: number) => CHALLENGE[c].AWA < 0 || CHALLENGE[c].FIT < 0 || CHALLENGE[c].FOC < 0 || CHALLENGE[c].SPI < 0

test('spiritspeaking swaps the common tests for the Spirit Speaker tests until the role readies', () => {
	let g = table()
	g.inst[g.rangers[0].roleUid].id = '03038' // Cartographer of Many Worlds: "Exhaust: Spend 1 energy to spiritspeak."
	g = apply(g, { t: 'ability', ranger: 0, uid: g.rangers[0].roleUid, line: 0 })
	g = settle(g)
	assert.ok(g.rangers[0].spiritspeak)
	const names = availableTests(g, 0).map((t) => t.name)
	assert.deepEqual(names.slice(0, 4), ['Influence', 'Awaken', 'Commune', 'Measure'])
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location }).err ?? '', /spiritspeaking/i)
	// the role readies at refresh: spiritspeaking ends
	for (const R of g.rangers) R.rested = false
	g = apply(g, { t: 'rest', ranger: 0 })
	g = settle(g)
	if (g.queue[0]?.kind === 'travel') g = settle(apply(g, { t: 'stay' }))
	assert.ok(!g.rangers[0].spiritspeak)
})

test('common tests cannot interact with spirits; Commune adds 2 progress per effort', () => {
	let g = table()
	const sp = put(g, '03051', 'reach') // Spirit of the Valley
	assert.equal(commonTargetOk(g, 'connect', sp), false)
	assert.equal(commonTargetOk(g, 'commune', sp), true)
	g.rangers[0].spiritspeak = true
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'commune', target: sp })
	g = commit(g, 2)
	if (g.lastTest!.success) assert.ok(g.inst[sp].progress >= 2 * g.lastTest!.effort)
})

test('an "After you succeed" gear ability is offered: Kinetic Power Generator adds a token to the attached tech', () => {
	let g = table()
	const tech = put(g, '01049', 'player') // a tech gear
	const kpg = put(g, '03006', 'attached', { attachedTo: tech })
	const before = g.inst[tech].tokens
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	g = commit(g, 4)
	assert.ok(g.lastTest!.success)
	assert.equal(g.queue[0]?.kind, 'ask')
	g = settle(apply(g, { t: 'answer', yes: true }))
	assert.equal(g.inst[tech].tokens, before + 1)
	assert.ok(g.inst[kpg].exhausted)
})

test('Spirit of the Silverfin can prevent an injury by discarding 3 progress', () => {
	let g = table()
	const sp = put(g, '03055', 'reach', { progress: 3 })
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	// fail on purpose: difficulty way up
	g = structuredClone(g)
	g = apply(g, { t: 'commit', energy: 1, discards: [], extra: 0, diff: 99 })
	assert.equal(g.lastTest!.success, false)
	assert.equal(g.queue[0]?.kind, 'ask')
	g = settle(apply(g, { t: 'answer', yes: true }))
	assert.equal(g.rangers[0].injuries, 0)
	assert.equal(g.inst[sp].progress, 0)
	assert.ok(g.inst[sp].exhausted)
})

test('without enough progress the spirit does not offer to prevent', () => {
	let g = table()
	put(g, '03055', 'reach', { progress: 1 })
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location })
	g = apply(g, { t: 'commit', energy: 1, discards: [], extra: 0, diff: 99 })
	g = settle(g)
	assert.equal(g.rangers[0].injuries, 1)
})

test('Featherweight Gauzeweave reduces the equip value of the attached gear by 2', () => {
	const g = table()
	const gear = Object.values(CARDS).find((c) => c.type === 'Gear' && (c.equip ?? 0) >= 2)!
	const uid = put(g, gear.id, 'player')
	const before = equipUsed(g, 0)
	put(g, '03008', 'attached', { attachedTo: uid })
	assert.equal(equipUsed(g, 0), before - 2)
})

test('Deployed gear changes effort: Empathy Amplifier commits 1 effort to Connect', () => {
	let g = table()
	put(g, '03031', 'player')
	const b = put(g, '01269', 'reach', { kind: 'path', deckOf: undefined })
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'connect', target: b })
	const pr = g.queue[0] as Extract<Game['queue'][0], { kind: 'test' }>
	assert.deepEqual(testOptions(g, pr).mods.map((m) => m.effort), [1])
})

test('aspirations: records made in play count at the end of the day and unlock the personal reward', () => {
	let g = table()
	g.records = [{ ranger: 0, what: 'seed', n: 6 }]
	const c = newCampaign('T', [{ name: 'Ash', role: PREBUILT.UndauntedSeeker.role, aspect: PREBUILT.UndauntedSeeker.aspect, deck: [...PREBUILT.UndauntedSeeker.deck, '03016', '03016'], setAside: [] }])
	const n = finishDay(c, g)
	const a = n.aspirations!.find((x) => x.card === '03016')!
	assert.equal(a.marks, 6)
	assert.ok(a.done)
	assert.deepEqual(n.rangers[0].personal, ['03204']) // Brightfruit Tree
})

test('a random day with Stewards of the Valley decks plays out without crashing', () => {
	const sov = Object.values(CARDS).filter((c) => c.pack === 'SoV' && c.back === 'player' && !['Role', 'Aspect', 'Reference'].includes(c.type))
	for (let seed = 1; seed <= 40; seed++) {
		const deck = Array.from({ length: 15 }, (_, k) => sov[(seed * 7 + k * 13) % sov.length].id).flatMap((id) => [id, id])
		const roles = Object.values(CARDS).filter((c) => c.pack === 'SoV' && c.type === 'Role')
		let g = settle(newDay({ ...setup(seed), rangers: [{ name: 'Sil', role: roles[seed % roles.length].id, aspect: PREBUILT.UndauntedSeeker.aspect, deck }, ranger('VoiceoftheElders', 'Bryn')] }))
		for (let k = 0; k < 300 && !g.ended; k++) {
			const h = g.queue[0]
			if (h) {
				if (h.kind === 'test') {
					const opt = testOptions(g, h)
					g = apply(g, { t: 'commit', energy: 1, discards: [0], extra: 0, extras: opt.extras.slice(0, 1).map((x) => x.key) })
				} else if (h.kind === 'travel') g = apply(g, { t: 'stay' })
				else if (h.kind === 'equip') g = apply(g, { t: 'manual', op: { op: 'discard', uid: zoneCards(g, 'player', h.ranger).filter((i) => i.kind === 'ranger')[0].uid } })
				else if (h.kind === 'dayOver') break
				else g = settle(g)
				continue
			}
			const r = g.rangers.findIndex((x, i) => !x.rested && (g.lastTurn !== i || g.rangers.filter((y) => !y.rested).length === 1))
			if (r < 0) break
			const R = g.rangers[r]
			const choice = (seed + k) % 4
			if (choice === 0) {
				const tests = availableTests(g, r).filter((t) => R.energy[t.aspect] > 0)
				const t = tests[(seed * k) % Math.max(1, tests.length)]
				const target = t?.needsTarget ? (Object.values(g.inst).find((i) => commonTargetOk(g, String(t.test), i.uid))?.uid ?? null) : null
				const res = t ? tryApply(g, { t: 'test', ranger: r, src: t.src, test: t.test, target }) : { g, err: 'x' }
				g = res.err ? apply(g, { t: 'rest', ranger: r }) : res.g
			} else if (choice === 1 && R.hand.length) {
				const h = (seed + k) % R.hand.length
				const c = card(R.hand[h])
				const target = c.type === 'Attachment' ? (Object.values(g.inst).find((i) => i.kind === 'path' || i.kind === 'ranger')?.uid ?? null) : null
				const res = tryApply(g, { t: 'play', ranger: r, hand: h, target: target ?? undefined })
				g = res.err ? apply(g, { t: 'rest', ranger: r }) : res.g
			} else if (choice === 2) {
				const role = g.inst[R.roleUid]
				const res = role.exhausted ? { g, err: 'x' } : tryApply(g, { t: 'ability', ranger: r, uid: R.roleUid, line: 0 })
				g = res.err ? apply(g, { t: 'rest', ranger: r }) : res.g
			} else g = apply(g, { t: 'rest', ranger: r })
		}
		assert.ok(g.round >= 1)
	}
})

// ---- gear and features
/** Lets what is waiting on the table happen (clears). */
const nudge = (g: Game): Game => apply(g, { t: 'manual', op: { op: 'ready', uid: g.rangers[0].roleUid } })
const path = (g: Game, id: string, zone: Inst['zone'], extra: Partial<Inst> = {}) => put(g, id, zone, { kind: 'path', deckOf: undefined, owner: zone === 'reach' ? 0 : null, tokens: 0, ...extra })

test("Needle Moss: the flora's harm goes to a being in the same area when harm clears it, not when progress does", () => {
	for (const how of ['harm', 'progress'] as const) {
		let g = table()
		const flora = put(g, '03204', 'reach', { harm: 4 })
		if (how === 'progress') Object.assign(g.inst[flora], { id: '01047', harm: 0, progress: 9 }) // Hidden Trail, cleared by progress
		put(g, '03014', 'attached', { attachedTo: flora })
		const near = path(g, '01269', 'reach')
		const far = path(g, '01269', 'along')
		g.inst[near].harm = -9 // stays in play, so the harm can be counted
		g = settle(nudge(g))
		assert.deepEqual([g.inst[near].harm, g.inst[far].harm], [how === 'harm' ? -5 : -9, 0])
		assert.ok(how === 'progress' || !g.inst[flora])
	}
})

test('Power Cell Recycler: 2 tokens or a tech from hand become tokens on an equipped tech', () => {
	const g = table()
	for (const i of Object.values(g.inst)) if (i.zone === 'player' && i.kind === 'ranger') delete g.inst[i.uid]
	const pcr = put(g, '03025', 'player')
	g.rangers[0].hand = []
	const use = (g: Game, line: number) => tryApply(g, { t: 'ability', ranger: 0, uid: pcr, line })
	const a = put(g, '01063', 'player', { tokens: 3 })
	assert.match(use(g, 0).err ?? '', /No other/)
	const b = put(g, '01063', 'player', { tokens: 1 })
	const x = use(g, 0).g
	assert.deepEqual([x.inst[a].tokens, x.inst[b].tokens, x.inst[pcr].exhausted, x.queue.length], [1, 2, true, 0])
	assert.match(use(g, 1).err ?? '', /no tech in your hand/)
	g.rangers[0].hand = ['01049', '03007']
	const y = settle(use(g, 1).g)
	assert.equal(y.inst[a].tokens + y.inst[b].tokens, 6)
	assert.deepEqual([y.rangers[0].hand, y.rangers[0].discard.at(-1)], [['01049'], '03007'])
	g.inst[a].tokens = 1
	assert.match(use(g, 0).err ?? '', /2 tokens/)
	assert.ok(!g.inst[pcr].exhausted)
})

test('Superior Trail: each feature is moved, gets 3 progress or soothes its presence', () => {
	let g = table()
	const trail = put(g, '03202', 'reach', { progress: 2 })
	const ids = Object.values(CARDS).filter((c) => c.pack === 'Core' && c.back === 'path' && c.type === 'Feature' && c.presence === 2 && typeof c.prog === 'object' && (c.prog.n ?? 0) >= 4 && !/Ambush|When|After/.test(c.text ?? '')).map((c) => c.id)
	const [a, b, c] = [0, 0, 0].map(() => path(g, ids[0], 'along'))
	const R = g.rangers[0]
	R.fatigue = R.deck.splice(0, 5)
	const hand = R.hand.length
	g = nudge(g)
	const h = g.queue[0]
	assert.deepEqual(h.kind === 'choose' && [h.options, h.min], [[a, b, c], 0])
	g = apply(g, { t: 'choose', uids: [a] })
	assert.deepEqual(g.queue[0].kind === 'choose' && g.queue[0].options, [b, c])
	g = apply(g, { t: 'choose', uids: [b] })
	assert.deepEqual([g.inst[a].exhausted, g.inst[a].zone, g.inst[a].progress], [true, 'reach', 0])
	assert.deepEqual([g.inst[b].exhausted, g.inst[b].zone, g.inst[b].progress], [false, 'along', 3])
	assert.deepEqual([g.inst[c].zone, g.inst[c].progress], ['along', 0])
	assert.deepEqual([g.rangers[0].fatigue.length, g.rangers[0].hand.length], [3, hand + 2])
	assert.ok(!g.inst[trail] && !g.queue.length)
	// alone on the table: nothing to ask
	g = table()
	const alone = put(g, '03202', 'reach', { progress: 2 })
	g = nudge(g)
	assert.ok(!g.inst[alone] && !g.queue.length)
})

test('Brightfruit Tree: a Ranger who harms it gains 1 energy; Harvest does, and soothes', () => {
	let g = table()
	const tree = put(g, '03204', 'reach')
	const R = g.rangers[0]
	R.fatigue = R.deck.splice(0, 3)
	g = apply(g, { t: 'test', ranger: 0, src: tree, test: 0, target: tree })
	g = apply(g, { t: 'commit', energy: 5, discards: [], extra: 0, diff: -9 })
	for (let k = 0; k < 9 && g.queue.length && g.queue[0].kind !== 'aspect'; k++) g = apply(g, g.queue[0].kind === 'ask' ? { t: 'answer', yes: false } : { t: 'choose', uids: [] })
	assert.equal(g.inst[tree].harm, 2)
	assert.equal(g.rangers[0].fatigue.length, 1)
	assert.equal(g.queue[0]?.kind, 'aspect')
	const before = g.rangers[0].energy.SPI
	g = apply(g, { t: 'aspect', a: 'SPI' })
	assert.equal(g.rangers[0].energy.SPI, before + 1)
	assert.equal(g.queue.length, 0)
})

const being = (ok: (tr: string) => boolean, not: string[] = []) => Object.values(CARDS).find((c) => c.pack === 'Core' && c.back === 'path' && c.type === 'Being' && !not.includes(c.name) && ok(c.traits ?? '') && typeof c.prog === 'object' && (c.prog.n ?? 0) >= 4 && !/Ambush|When|After/.test(c.text ?? ''))!.id

test('Zoological Recorder: a being from the path discard goes facedown, for 1 record and 2 progress on its twin in play', () => {
	let g = table()
	const rec = put(g, '03011', 'player')
	const use = (x: Game) => tryApply(x, { t: 'ability', ranger: 0, uid: rec, line: 0 })
	const one = being((t) => !/Human/.test(t))
	const two = being((t) => !/Human/.test(t), [card(one).name])
	const a = path(g, one, 'along')
	g.pathDiscard = [two]
	assert.match(use(g).err ?? '', /No being/)
	g.pathDiscard = [two, one]
	g = use(g).g
	assert.deepEqual([g.queue.length, g.inst[a].progress, g.inst[rec].tokens, g.inst[rec].exhausted], [0, 2, 1, true])
	assert.deepEqual(Object.values(g.inst).filter((i) => i.attachedTo === rec).map((i) => [i.id, i.faceDown]), [[one, true]])
	assert.deepEqual(g.pathDiscard, [two])
	// the same name again: refused; two names to choose from, then which twin
	g.inst[rec].exhausted = false
	g.pathDiscard = [one]
	assert.match(use(g).err ?? '', /No being/)
	const three = being((t) => !/Human/.test(t), [card(one).name, card(two).name])
	const [b, c] = [path(g, two, 'along'), path(g, two, 'reach')]
	path(g, three, 'along')
	g.pathDiscard = [one, two, three]
	g = use(g).g
	const h = g.queue[0]
	assert.deepEqual(h.kind === 'pickHand' && h.cards, [two, three])
	g = apply(g, { t: 'pickHand', index: 0 })
	assert.deepEqual(g.queue[0].kind === 'choose' && g.queue[0].options, [b, c])
	g = apply(g, { t: 'choose', uids: [c] })
	assert.deepEqual([g.inst[b].progress, g.inst[c].progress, g.inst[rec].tokens], [0, 2, 2])
	// at the end of the day the records count for the aspiration
	const p = PREBUILT.UndauntedSeeker
	const camp = newCampaign('T', [{ name: 'Ash', role: p.role, aspect: p.aspect, deck: [...p.deck, '03011'], setAside: [] }])
	const goal = finishDay(camp, g).aspirations?.find((x) => x.card === '03011')
	assert.equal(goal?.marks, 2)
})

test('Zoological Compendium: keeps non-human beings, and Apply shuffles one back for 3 progress on its kin', () => {
	let g = table()
	const book = put(g, '03203', 'player')
	const human = being((t) => /Human/.test(t))
	const one = being((t) => !/Human/.test(t))
	const use = (x: Game) => tryApply(x, { t: 'ability', ranger: 0, uid: book, line: 0 })
	const mine = (x: Game) => Object.values(x.inst).filter((i) => i.attachedTo === book)
	g.pathDiscard = [human]
	assert.match(use(g).err ?? '', /no non-human/)
	assert.ok(!availableTests(g, 0).some((t) => t.src === book))
	assert.match(tryApply(g, { t: 'test', ranger: 0, src: book, test: 0, target: null }).err ?? '', /no card attached/)
	g.pathDiscard = [human, one]
	g = use(g).g
	assert.deepEqual([mine(g).map((i) => [i.id, i.faceDown]), g.pathDiscard, g.queue.length], [[[one, true]], [human], 0])
	const kin = path(g, one, 'along')
	const other = path(g, human, 'along')
	const deck = g.pathDeck.length
	g = apply(g, { t: 'test', ranger: 0, src: book, test: 0, target: null })
	g = apply(g, { t: 'commit', energy: 5, discards: [], extra: 0, diff: -9 })
	for (let k = 0; k < 9 && g.queue.length; k++) g = settle(g)
	assert.deepEqual([mine(g).length, g.pathDeck.filter((id) => id === one).length > 0, g.pathDeck.length], [0, true, deck + 1])
	// (the location's own challenge effect may add more)
	assert.ok(g.log.includes(`3 progress added to ${card(one).name}.`))
	assert.deepEqual([g.inst[kin].exhausted, g.inst[other].progress], [true, 0])
})

test('Alloy Recycler: keeps discarded gear facedown, then commits one to a test for its icons', () => {
	let g = table()
	const rec = put(g, '03007', 'player')
	const drop = (x: Game, uid: number) => apply(x, { t: 'manual', op: { op: 'discard', uid } })
	const under = (x: Game) => Object.values(x.inst).filter((i) => i.attachedTo === rec)
	const [a, b] = [put(g, '03064', 'player'), put(g, '03048', 'player')]
	const used = equipUsed(g, 0)
	// gear only, and only if you want to
	const pile = g.rangers[0].discard.length
	g = drop(g, a)
	assert.deepEqual(g.queue[0]?.kind === 'pickHand' && [g.queue[0].cards, g.queue[0].optional], [['03064'], true])
	const no = apply(g, { t: 'pickHand', index: null })
	assert.deepEqual([under(no).length, no.rangers[0].discard.length, no.queue.length], [0, pile + 1, 0])
	g = apply(g, { t: 'pickHand', index: 0 })
	assert.deepEqual(under(g).map((i) => [i.id, i.faceDown, i.deckOf]), [['03064', true, 0]])
	assert.equal(g.rangers[0].discard.length, pile)
	g = apply(drop(g, b), { t: 'pickHand', index: 0 })
	assert.equal(under(g).length, 2)
	assert.equal(equipUsed(g, 0), used - 4)
	// Traverse uses exploration: neither has it. Connect uses connection: both do, one can go
	assert.ok(!testOptions(...prompt(apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location }))).extras.some((x) => x.card))
	const who = path(g, being((t) => /Human/.test(t)), 'reach')
	g = apply(g, { t: 'test', ranger: 0, src: null, test: 'connect', target: who })
	const xs = testOptions(...prompt(g)).extras.filter((x) => x.card)
	assert.deepEqual(xs.map((x) => [x.card, x.effort]), [['03064', 1], ['03048', 1]])
	g = commit(g, 1, xs.map((x) => x.key))
	assert.equal(g.lastTest?.base, 2)
	assert.deepEqual([g.inst[rec].exhausted, under(g).map((i) => i.id), g.rangers[0].discard.includes('03064')], [true, ['03048'], true])
	// discarded itself: what's under it goes too
	g = settle(g)
	g = drop(g, rec)
	assert.ok(['03048', '03007'].every((id) => g.rangers[0].discard.includes(id)) && !g.queue.length)
})
const prompt = (g: Game) => [g, g.queue[0]] as unknown as Parameters<typeof testOptions>

test('Carbonforged Drum: one more challenge effect of an active being, for 1 beat', () => {
	const g0 = table()
	const drum = put(g0, '03048', 'player')
	const buck = path(g0, '01262', 'along')
	path(g0, '01269', 'along', { exhausted: true })
	const g1 = commit(apply(g0, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g0.location }), 5)
	const h = g1.queue[0]
	assert.ok(h.kind === 'ask' && h.options && h.cards)
	// beings that are ready, icons that weren't revealed
	const sym = { sun: '☀', mountain: '⛰', crest: '⚜' }[g1.lastTest!.symbol]
	assert.deepEqual([...new Set(h.cards)], ['01262', null])
	assert.ok(h.options.every((o) => !o.startsWith(`${card('01262').name} ${sym}`)))
	const count = (g: Game) => g.jobs.filter((j) => j.chal && j.src === buck).length
	const yes = apply(g1, { t: 'answer', yes: true, pick: 0 })
	assert.deepEqual([yes.inst[drum].exhausted, yes.inst[drum].tokens], [true, 2])
	assert.ok(yes.log.some((l) => /Carbonforged Drum: .* resolves too/.test(l)))
	assert.ok(yes.chal === undefined || yes.chal.done.length + count(yes) >= 1)
	const no = apply(g1, { t: 'answer', yes: false, pick: h.options.length - 1 })
	assert.deepEqual([no.inst[drum].exhausted, no.inst[drum].tokens], [false, 3])
	assert.equal(yes.chal!.done.length + count(yes), no.chal!.done.length + count(no) + 1)
	// spent, or nobody active: no question
	for (const off of [{ exhausted: true }, { tokens: 0 }]) {
		const g = structuredClone(g0)
		Object.assign(g.inst[drum], off)
		const q = commit(apply(g, { t: 'test', ranger: 0, src: null, test: 'traverse', target: g.location }), 5).queue[0]
		assert.notEqual(q?.kind === 'ask' && q.title, 'Carbonforged Drum')
	}
})

test('Transverse Ocarina: readies an attachment or a card with a tale; exhausts the card you attach to for its presence', () => {
	let g = table()
	const oca = put(g, '03064', 'player')
	const use = (x: Game) => tryApply(x, { t: 'ability', ranger: 0, uid: oca, line: 0 })
	const plain = path(g, '01262', 'along', { exhausted: true })
	assert.match(use(g).err ?? '', /No attachment/)
	const told = path(g, '01269', 'along', { exhausted: true })
	put(g, '03057', 'attached', { attachedTo: told, owner: null })
	const att = put(g, '01072', 'attached', { attachedTo: plain, owner: null, exhausted: true })
	const c = use(g).g
	assert.deepEqual(c.queue[0]?.kind === 'choose' && [...c.queue[0].options].sort(), [told, att].sort())
	const done = apply(c, { t: 'choose', uids: [told] })
	assert.deepEqual([done.inst[told].exhausted, done.inst[att].exhausted, done.inst[plain].exhausted, done.inst[oca].tokens, done.inst[oca].exhausted], [false, true, true, 3, true])

	// after an attachment on a path card: X melodies for its presence (2)
	const play = (melodies: number) => {
		g = table()
		const o = put(g, '03064', 'player', { tokens: melodies })
		const host = path(g, '01262', 'along')
		g.rangers[0].hand = ['01072']
		return { g: apply(g, { t: 'play', ranger: 0, hand: 0, target: host }), o, host }
	}
	const p = play(4)
	const q = p.g.queue[0]
	assert.ok(q?.kind === 'ask' && /2 melodies/.test(q.yes ?? ''))
	const y = apply(p.g, { t: 'answer', yes: true })
	assert.deepEqual([y.inst[p.host].exhausted, y.inst[p.o].tokens, y.inst[p.o].exhausted], [true, 2, true])
	assert.equal(play(1).g.queue.length, 0)
})

/** Play the only card in hand. */
const playIt = (g: Game, id: string, target?: number) => {
	g = structuredClone(g)
	g.rangers[0].hand = [id]
	return tryApply(g, { t: 'play', ranger: 0, hand: 0, target })
}

test('A Deeper Connection: within reach only; Connect soothes 1; discarded to prevent harm', () => {
	const g0 = table()
	const near = path(g0, '01262', 'reach')
	const far = path(g0, '01269', 'along')
	assert.match(playIt(g0, '03012', far).err ?? '', /within reach/)
	const g = playIt(g0, '03012', near).g
	const att = Object.values(g.inst).find((i) => i.id === '03012')!
	assert.equal(att.attachedTo, near)
	g.rangers[0].fatigue = g.rangers[0].deck.splice(0, 4)
	const ready = nudge(g)
	const done = commit(apply(ready, { t: 'test', ranger: 0, src: null, test: 'connect', target: near }), 4)
	assert.ok(done.log.some((l) => /soothes 1/.test(l)), done.log.slice(-8).join('\n'))
	// harm from a Ranger card: Quiet adds 3 to a being
	const h = structuredClone(ready)
	const quiet = put(h, '01209', 'reach')
	delete h.inst[far]
	const hit = apply(h, { t: 'ability', ranger: 0, uid: quiet, line: 0 })
	assert.deepEqual([hit.inst[near].harm, hit.inst[att.uid], hit.rangers[0].discard.includes('03012')], [0, undefined, true])
})

test('The Brilliant Gardener: easier for each flora, 1 progress on a feature and 1 seed; no feature is needed for the seed', () => {
	const flora = Object.values(CARDS).filter((c) => c.pack === 'Core' && c.back === 'path' && c.type === 'Feature' && /Flora/.test(c.traits ?? '') && !/When|After|Obstacle/.test(c.text ?? '')).map((c) => c.id)
	const g0 = table()
	const bare = playIt(g0, '03016').g
	assert.ok(bare.queue[0]?.kind === 'test' && bare.queue[0].diff === 5 && bare.queue[0].target === null)
	assert.deepEqual(commit(bare, 5).records, [{ ranger: 0, what: 'seed', n: 1 }])
	const a = path(g0, flora[0], 'reach')
	const one = playIt(g0, '03016').g
	assert.ok(one.queue[0]?.kind === 'test' && one.queue[0].diff === 4 && one.queue[0].target === a)
	const won = commit(one, 5)
	// (its own challenge effect may add progress too)
	assert.ok(won.inst[a].progress >= 1 && won.log.some((l) => l === `1 progress added to ${card(flora[0]).name}.`))
	assert.deepEqual([won.records], [[{ ranger: 0, what: 'seed', n: 1 }]])
	path(g0, flora[1], 'reach')
	const two = playIt(g0, '03016').g
	assert.ok(two.queue[0]?.kind === 'choose' && two.queue[0].options.length === 2)
	const t = apply(two, { t: 'choose', uids: [a] }).queue[0]
	assert.ok(t?.kind === 'test' && t.diff === 3 && t.target === a)
	assert.ok(![bare, one, two].some((g) => g.queue.some((q) => q.kind === 'manual')))
})

test('Show No Fear: a being with 0 presence is discarded, a predator goes on top of the path deck', () => {
	const g0 = table()
	const zero = (g: Game, u: number) => void (g.calm = { [u]: 2 })
	const buck = path(g0, '01262', 'reach')
	const no = playIt(g0, '03028')
	assert.match(no.err ?? '', /0 presence/)
	zero(g0, buck)
	const g = playIt(g0, '03028').g
	assert.deepEqual([g.inst[buck], g.pathDiscard.at(-1)], [undefined, '01262'])
	const pred = Object.values(CARDS).find((c) => c.pack === 'Core' && c.back === 'path' && c.type === 'Being' && /Predator/.test(c.traits ?? ''))!.id
	const g1 = table()
	zero(g1, path(g1, pred, 'reach'))
	const p = playIt(g1, '03028').g
	assert.deepEqual([p.pathDeck[0], p.pathDiscard.length], [pred, g1.pathDiscard.length])
})

test('The Better Part of Valor: fatigued by the being, it is shuffled away, then scout its presence and draw', () => {
	const g0 = table()
	assert.match(playIt(g0, '03058').err ?? '', /no being within reach/)
	path(g0, '01269', 'along')
	const buck = path(g0, '01262', 'reach')
	const n = g0.pathDeck.length
	const g = playIt(g0, '03058').g
	assert.equal(g.rangers[0].fatigue.length, g0.rangers[0].fatigue.length + 2)
	assert.deepEqual([g.inst[buck], g.pathDeck.length], [undefined, n + 1])
	const q = g.queue[0]
	assert.ok(q?.kind === 'scout' && q.cards.length === 2)
	const d = apply(g, { t: 'scouted', top: [q.cards[1]], bottom: [q.cards[0]] })
	assert.ok(d.log.some((l) => l.includes(`draws ${card(q.cards[1]).name}`)), d.log.slice(-5).join('\n'))
})

const P1 = (id: string) => parsedOf(id).challenge
/** Starts a common test on a being, with these cards in hand. */
function testOn(g0: Game, hand: string[], target: number, key = 'connect'): Game {
	const g = structuredClone(g0)
	g.rangers[0].hand = hand
	return apply(g, { t: 'test', ranger: 0, src: null, test: key, target })
}
/** A challenge card with this icon on top, no modifier in SPI below 0. */
function top(g: Game, sym: string): Game {
	g = structuredClone(g)
	g.challenge.unshift(CHALLENGE.findIndex((c) => c.symbol === sym && c.SPI >= 0 && !c.reshuffle))
	return g
}

test('Conductor: fits any test for a conduit token and 1 fatigue each, and doubles the energy', () => {
	const g0 = table()
	const buck = path(g0, '01262', 'reach')
	const none = testOn(g0, ['03035'], buck)
	assert.ok(none.queue[0]?.kind === 'test' && !testOptions(none, none.queue[0]).extras.some((x) => x.double), 'no conduit')
	const rod = put(g0, '01092', 'player', { tokens: 1 })
	const one = testOn(g0, ['03035', '03035'], buck)
	assert.ok(one.queue[0]?.kind === 'test')
	assert.deepEqual(testOptions(one, one.queue[0]).extras.filter((x) => x.double).map((x) => x.hand), [0], 'one token, one Conductor')

	const g = commit(one, 2, ['c0'])
	assert.equal(g.lastTest?.base, 4)
	assert.deepEqual([g.rangers[0].hand, g.rangers[0].discard.includes('03035'), g.rangers[0].energy.SPI], [['03035'], true, 3])
	assert.ok(g.log.some((l) => /1 fatigue.*Conductor|Conductor.*1 fatigue/.test(l)), g.log.slice(-8).join('\n'))
	assert.equal(g.inst[rod].tokens, g.log.some((l) => /1 song/i.test(l)) ? 1 : 0)
	const both = structuredClone(one)
	both.inst[rod].tokens = 2
	assert.equal(commit(both, 2, ['c0', 'c1']).lastTest?.base, 8)
})

test('Influential: after a success you pick which of the being\'s challenge effects resolve, or none', () => {
	const being = Object.values(CARDS).find((c) => c.pack === 'Core' && c.back === 'path' && c.type === 'Being' && Object.keys(P1(c.id)).length === 2 && !/Obstacle|Friendly|Disconnected/.test(c.text ?? ''))!.id
	const syms = Object.keys(P1(being))
	const g0 = table()
	const u = path(g0, being, 'reach')
	g0.inst[u].progress = 0
	const start = top(testOn(g0, ['03030'], u), syms[0])
	const go = (discards: number[], diff = 1) => apply(start, { t: 'commit', energy: 1, discards, extra: 0, diff })
	const asked = go([0])
	const q = asked.queue[0]
	assert.ok(q?.kind === 'ask' && q.title === 'Influential' && q.options!.length === 3, JSON.stringify(q))
	assert.ok(q.options![0].includes(P1(being)[syms[0] as 'sun']!.text), 'the revealed one first')
	assert.deepEqual(q.cards, [being, being, null])
	const no = apply(asked, { t: 'answer', yes: true, pick: 2 })
	assert.ok(no.log.some((l) => /no challenge effect of/.test(l)))
	assert.deepEqual([no.chal?.done.length ?? 0, no.jobs.length, no.queue.length], [0, 0, 0])
	// not committed, or failed: as usual
	for (const g of [go([]), go([0], 9)]) assert.ok(!g.queue.some((x) => x.kind === 'ask' && x.title === 'Influential'))
	// the other effect instead of the revealed one
	const other = apply(asked, { t: 'answer', yes: true, pick: 1 })
	const next = other.queue[0]
	assert.ok(next?.kind === 'ask' && next.options!.length === 2 && next.options![1] === 'No more')
})

test('Go Forth, Fearless Ranger: a test at double difficulty; success soothes 2 and records the first difficulty in feats', () => {
	const two = structuredClone(settle(newDay({ ...setup(), rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('UndauntedSeeker', 'Bo')] })))
	for (const i of Object.values(two.inst)) if (i.kind === 'path') delete two.inst[i.uid]
	for (const R of two.rangers) R.energy = { AWA: 5, FIT: 5, FOC: 5, SPI: 5 }
	const buck = path(two, '01262', 'along')
	two.rangers[1].rested = true
	two.rangers[1].fatigue = two.rangers[1].deck.splice(0, 4)
	const ask = playIt(two, '03061').g
	assert.ok(ask.queue[0]?.kind === 'choose' && ask.queue[0].options.length === 2)
	const ready = apply(ask, { t: 'choose', uids: [ask.rangers[1].roleUid] })
	assert.deepEqual([ready.bonus, ready.lastTurn], [{ ranger: 1, bold: 0 }, 0])
	const t = apply(ready, { t: 'test', ranger: 1, src: null, test: 'connect', target: buck })
	const h = t.queue[0]
	assert.ok(h?.kind === 'test' && h.bold)
	assert.deepEqual([h.diff, h.again], [2 * h.bold.n, undefined])
	const f0 = t.rangers[1].fatigue.length
	const won = commit(t, 5)
	assert.ok(won.lastTest?.success)
	assert.deepEqual(won.records, [{ ranger: 0, what: 'feat', n: h.bold.n }])
	assert.ok(won.log.some((l) => /soothes 2/.test(l)) && f0 >= 4)
	assert.deepEqual([won.bonus, won.lastTurn, won.acting, won.rangers[1].rested], [undefined, 0, null, true])
	const lost = apply(top(t, 'sun'), { t: 'commit', energy: 1, discards: [], extra: 0, diff: 20 })
	assert.equal(lost.records?.length ?? 0, 0)
	// a table saved while the test is waiting loads as it was
	assert.equal(apply(JSON.parse(JSON.stringify(ready)), { t: 'test', ranger: 1, src: null, test: 'connect', target: buck }).queue[0]?.kind, 'test')
	// no energy left for a test: it can't be played
	const poor = table()
	poor.rangers[0].energy = { AWA: 0, FIT: 1, FOC: 0, SPI: 0 }
	assert.match(playIt(poor, '03061').err ?? '', /no Ranger has energy/)
})

const clear2 = (): Game => {
	const g = structuredClone(settle(newDay({ ...setup(), rangers: [ranger('UndauntedSeeker', 'Ash'), ranger('UndauntedSeeker', 'Bo')] })))
	for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
	for (const R of g.rangers) Object.assign(R, { hand: [], energy: { AWA: 5, FIT: 5, FOC: 5, SPI: 5 } })
	return g
}
const reload = (g: Game): Game => JSON.parse(JSON.stringify(g))

test('All is Clay: path cards trade places, without ambush, and each area keeps its number', () => {
	const g0 = table()
	put(g0, '01083', 'player') // Stave of the Sun: a conduit
	const doe = path(g0, '01264', 'along')
	assert.match(playIt(g0, '03034').err ?? '', /trade places/)
	const hare = path(g0, '01262', 'along')
	const lut = path(g0, '01276', 'reach') // ambush
	const irix = path(g0, '01268', 'reach')
	const g = reload(playIt(g0, '03034').g)
	const h = g.queue[0]
	assert.ok(h?.kind === 'choose')
	assert.deepEqual(h.options.slice().sort(), [doe, hare, lut, irix].sort())
	assert.match(tryApply(g, { t: 'choose', uids: [doe] }).err ?? '', /as many/)
	assert.match(tryApply(g, { t: 'choose', uids: [doe, hare, lut] }).err ?? '', /as many/)
	const x = apply(g, { t: 'choose', uids: [doe, lut] })
	assert.deepEqual([doe, hare, lut, irix].map((u) => x.inst[u].zone), ['reach', 'along', 'along', 'reach'])
	const back = playIt({ ...x, rangers: x.rangers.map((R) => ({ ...R, rested: false })), inst: { ...x.inst, [put(x, '01083', 'player')]: x.inst[x.next - 1] } }, '03034')
	assert.equal(back.err, null)
	const f = back.g.rangers[0].fatigue.length
	const y = apply(back.g, { t: 'choose', uids: [doe, lut] })
	assert.deepEqual([y.inst[lut].zone, y.rangers[0].fatigue.length], ['reach', f])
	assert.equal(apply(g, { t: 'choose', uids: [] }).inst[doe].zone, 'along')
})

test('All is Clay with two Rangers: asks where a card goes only when there is a choice', () => {
	const g0 = clear2()
	put(g0, '01083', 'player')
	const a = path(g0, '01264', 'along')
	const b = path(g0, '01262', 'reach', { owner: 0 })
	const c = path(g0, '01268', 'reach', { owner: 1 })
	let g = apply(playIt(g0, '03034').g, { t: 'choose', uids: [a, b, c] })
	const h = g.queue[0]
	assert.ok(h?.kind === 'choose')
	assert.deepEqual(h.options, g.rangers.map((R) => R.roleUid))
	g = apply(g, { t: 'choose', uids: [g.rangers[1].roleUid] })
	assert.equal(g.queue[0]?.kind, undefined)
	assert.deepEqual([a, b, c].map((u) => [g.inst[u].zone, g.inst[u].owner]), [['reach', 1], ['along', null], ['reach', 0]])
})

test('Essays on Shepherding: 1 essay stops a being that would move, not one you move yourself', () => {
	const g0 = table()
	const book = put(g0, '03010', 'player')
	const irix = path(g0, '01268', 'along')
	const flora = path(g0, '01262', 'reach')
	// the Irix's sun effect: "If this being is along the way, move it within reach."
	let g = apply(g0, { t: 'test', ranger: 0, src: null, test: 'connect', target: flora })
	g = apply(top(g, 'sun'), { t: 'commit', energy: 1, discards: [], extra: 0 })
	for (let k = 0; k < 9 && g.queue.length && !(g.queue[0].kind === 'ask' && /Essays/.test(g.queue[0].title)); k++) g = apply(g, g.queue[0].kind === 'ask' ? { t: 'answer', yes: false } : { t: 'choose', uids: (g.queue[0] as { options: number[] }).options.slice(0, 1) })
	g = reload(g)
	assert.equal(g.queue[0]?.kind, 'ask')
	assert.equal(g.inst[irix].zone, 'along')
	const stop = apply(g, { t: 'answer', yes: true })
	assert.deepEqual([stop.inst[irix].zone, stop.inst[book].tokens], ['along', 1])
	const go = apply(g, { t: 'answer', yes: false })
	assert.deepEqual([go.inst[irix].zone, go.inst[book].tokens], ['reach', 2])
	// its own first line: no question
	let own = apply(g0, { t: 'ability', ranger: 0, uid: book, line: 0 })
	own = apply(own, { t: 'choose', uids: [irix] })
	assert.deepEqual([own.queue.length, own.inst[irix].zone, own.inst[book].tokens], [0, 'reach', 1])
})

test('Gratitude of the Valley: on arrival each Ranger adds 2 tokens to a gear or equips one for free', () => {
	const g0 = clear2()
	assert.match(playIt(g0, '03201').err ?? '', /Response/)
	g0.inst[g0.location].progress = 99
	g0.rangers[0].hand = ['03201']
	g0.rangers[1].hand = ['03010']
	const stave = put(g0, '01083', 'player')
	let g = g0
	for (const r of [0, 1]) g = apply(g, { t: 'rest', ranger: r })
	const asked = (x: Game) => x.queue[0]?.kind === 'ask' && /Gratitude/.test(x.queue[0].title)
	for (let k = 0; k < 20 && !asked(g); k++) {
		const h = g.queue[0]
		if (h?.kind === 'travel') {
			g = apply(g, { t: 'travel', to: card(g.inst[g.location].id).links![0].to, camp: false, path: card(g.inst[g.location].id).links![0].path })
		} else if (h?.kind === 'ask') g = apply(g, { t: 'answer', yes: false })
		else if (h?.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, h.min) })
		else if (h?.kind === 'guide') g = apply(g, { t: 'guideRead' })
		else break
	}
	assert.ok(asked(g), 'offered on arrival')
	g = apply(g, { t: 'answer', yes: true })
	assert.ok(g.rangers[0].discard.includes('03201'))
	const seen: string[] = []
	for (let k = 0; k < 4 && g.queue.length && 'title' in g.queue[0] && /Gratitude/.test(g.queue[0].title); k++) {
		const h = g.queue[0]
		seen.push(`${h.kind}${'ranger' in h ? h.ranger : ''}`)
		if (h.kind === 'choose') {
			const n = g.inst[stave].tokens
			g = apply(g, { t: 'choose', uids: [stave] })
			assert.equal(g.inst[stave].tokens, n + 2)
		} else if (h.kind === 'pickHand' && h.ranger === 0) g = apply(g, { t: 'pickHand', index: null })
		else if (h.kind === 'pickHand') g = apply(g, { t: 'pickHand', index: h.options.find((n) => g.rangers[1].hand[n] === '03010')! })
	}
	assert.ok(seen.includes('choose0') && seen.includes('pickHand1'), seen.join())
	const essays = Object.values(g.inst).find((i) => i.id === '03010')
	assert.deepEqual([essays?.owner, essays?.tokens, g.rangers[1].hand.includes('03010')], [1, 2, false])
})

/** Answers prompts that aren't about `name`, until one is (or nothing is left to answer). */
function until(g: Game, name: string): Game {
	for (let k = 0; k < 20 && g.queue.length; k++) {
		const h = g.queue[0]
		if (h.kind === 'ask' && h.title.startsWith(name)) return g
		if (h.kind === 'travel') g = apply(g, { t: 'stay' })
		else if (h.kind === 'ask') g = apply(g, { t: 'answer', yes: false })
		else if (h.kind === 'guide') g = apply(g, { t: 'guideRead' })
		else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, h.min) })
		else return g
	}
	return g
}

test('The Best Teacher: a path card cleared by progress; the Ranger names a trait and finds the next moment with it', () => {
	const g0 = table()
	assert.match(playIt(g0, '03004').err ?? '', /Response/)
	const flora = path(g0, '01262', 'reach')
	const R = g0.rangers[0]
	R.hand = ['03004']
	R.deck = ['01001', '03018', '03034', '01002'].filter((id) => card(id))
	R.discard = ['03062']
	const clear = (g: Game, what: 'progress' | 'harm') => until(apply(g, { t: 'manual', op: { op: 'tokens', uid: flora, what, delta: 20 } } as never), 'The Best Teacher')
	assert.ok(clear(g0, 'harm').queue[0]?.kind !== 'ask', 'not when cleared by harm')
	let g = clear(g0, 'progress')
	assert.match((g.queue[0] as { title: string }).title, /Best Teacher/)
	g = reload(apply(g, { t: 'answer', yes: true }))
	const h = g.queue[0]
	assert.ok(h?.kind === 'ask' && h.options && h.cards?.length === h.options.length)
	assert.ok(!h.options.some((o) => /^Experience \(/.test(o) && !R.deck.some((id) => /Experience/.test(card(id).traits ?? '') && card(id).type === 'Moment')), 'the one being played is not counted')
	// Tale: only in the discard
	const tale = apply(g, { t: 'answer', yes: false, pick: h.options.findIndex((o) => o.startsWith('Tale')) })
	assert.deepEqual([tale.rangers[0].hand, tale.rangers[0].discard], [['03062'], ['03004']])
	// Wisdom: the deck
	const wise = apply(g, { t: 'answer', yes: false, pick: h.options.findIndex((o) => o.startsWith('Wisdom')) })
	assert.ok(wise.rangers[0].hand.includes('03018'))
	assert.equal(wise.rangers[0].deck.length, R.deck.length - 1)
})

test('A Circuitous Route: offered as a new round begins; discards the top path card for fatigue equal to its presence', () => {
	const g0 = table()
	assert.match(playIt(g0, '03018').err ?? '', /Response/)
	g0.rangers[0].hand = ['03018']
	g0.pathDeck.unshift('01262')
	const n = card('01262').presence as number
	let g = until(apply(g0, { t: 'rest', ranger: 0 }), 'A Circuitous Route')
	assert.match((g.queue[0] as { title: string }).title, /Circuitous/)
	g = reload(g)
	const [deck, tired] = [g.pathDeck.length, g.rangers[0].fatigue.length]
	const yes = apply(g, { t: 'answer', yes: true })
	assert.equal(yes.pathDeck.length, deck - 1)
	assert.equal(yes.pathDiscard.at(-1), '01262')
	assert.equal(yes.rangers[0].fatigue.length, tired + n)
	assert.ok(yes.rangers[0].discard.includes('03018') && !Object.values(yes.inst).some((i) => i.id === '01262'))
	const no = apply(g, { t: 'answer', yes: false })
	assert.equal(no.rangers[0].fatigue.length, tired)
	assert.ok(no.rangers[0].hand.includes('03018') && Object.values(no.inst).some((i) => i.id === '01262'))
	// no energy: no question
	const poor = structuredClone(g0)
	poor.rangers[0].aspects = { ...poor.rangers[0].aspects, AWA: 0 }
	poor.rangers[0].energy.AWA = 0
	assert.ok(!/Circuitous/.test(JSON.stringify(until(apply(poor, { t: 'rest', ranger: 0 }), 'A Circuitous Route').queue)))
})

test('A Circuitous Route with two Rangers: each draw is settled before the next one', () => {
	const g0 = clear2()
	g0.rangers[0].hand = []
	g0.rangers[1].hand = []
	g0.rangers[g0.lead].hand = ['03018']
	g0.rangers[g0.lead].energy.AWA = 5
	g0.pathDeck.unshift('01262', '01268')
	let g = g0
	for (const r of [0, 1]) g = apply(g, { t: 'rest', ranger: r })
	g = until(g, 'A Circuitous Route')
	assert.match((g.queue[0] as { title: string }).title, /Circuitous/)
	assert.equal(g.pathDeck[0], '01262')
	g = apply(g, { t: 'answer', yes: true })
	assert.ok(Object.values(g.inst).some((i) => i.id === '01268') && !Object.values(g.inst).some((i) => i.id === '01262'))
})

test('The Tale of Two Rivers: Remember scouts and draws from the fatigue stack; it comes back with 5 or more fatigue', () => {
	const go = (tired: number) => {
		const g0 = table()
		assert.match(playIt(g0, '03062').err ?? '', /Response/)
		const R = g0.rangers[0]
		R.hand = ['03062']
		R.fatigue = R.deck.splice(0, tired)
		let g = apply(g0, { t: 'test', ranger: 0, src: null, test: 'remember', target: null })
		g = apply(top(g, 'crest'), { t: 'commit', energy: 3, discards: [], extra: 0 })
		return reload(until(g, 'The Tale of Two Rivers'))
	}
	const g = go(6)
	assert.match((g.queue[0] as { title: string }).title, /Two Rivers/)
	const [deck, stack] = [g.rangers[0].deck, g.rangers[0].fatigue]
	let yes = apply(g, { t: 'answer', yes: true })
	const h = yes.queue[0]
	assert.ok(h?.kind === 'scout' && h.deck === 'fatigue')
	assert.deepEqual(h.cards, stack.slice(-h.cards.length).reverse(), 'the top of the stack first')
	// the second card on top, the others at the bottom
	yes = apply(yes, { t: 'scouted', top: [h.cards[1]], bottom: h.cards.filter((_, k) => k !== 1) })
	assert.deepEqual(yes.rangers[0].deck, deck)
	assert.deepEqual([yes.rangers[0].fatigue.length, yes.rangers[0].hand], [5, [h.cards[1], '03062']])
	assert.ok(!yes.rangers[0].discard.includes('03062'))
	// fewer than 5 left: it stays in the discard
	let few = apply(go(3), { t: 'answer', yes: true })
	few = apply(few, { t: 'scouted', top: (few.queue[0] as { cards: string[] }).cards, bottom: [] })
	assert.deepEqual([few.rangers[0].fatigue.length, few.rangers[0].hand.length, few.rangers[0].discard.includes('03062')], [2, 1, true])
	// not played: the deck, asked only once
	const no = apply(g, { t: 'answer', yes: false })
	const s = no.queue[0]
	assert.ok(s?.kind === 'scout' && s.deck === 'ranger')
	const after = apply(no, { t: 'scouted', top: s.cards, bottom: [] })
	assert.deepEqual([after.rangers[0].fatigue.length, after.rangers[0].hand.includes(deck[0]), after.queue[0]?.kind], [6, true, undefined])
	// no fatigue: no question
	assert.ok(!/Two Rivers/.test(JSON.stringify(go(0).queue)))
})
