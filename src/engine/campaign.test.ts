// Whole campaigns, day after day, played by a simple bot: nothing may be left to do by hand, and the story comes to its end.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { card, CARDS, CHIMNEY } from '../data/data'
import { daySetup, endingNow, endingsOf, finishDay, newCampaign, prebuiltRanger, readAtCamp, rewardCards, startChoices, storyTold, type Campaign } from '../campaign/campaign'
import { apply, availableTests, barred, blockedBy, canTakeTurn, canTravel, commonTargetOk, newDay, parsedOf, testOptions, threshold, travelWays, tryApply, typeOf, zoneCards } from './engine'
import { entryDoes } from './guide'
import type { Game, ManualOp } from './types'

/** What each mission wants visited (the bot walks there). */
const PLACES: Record<string, string[]> = {
	'01417A': ['01378'],
	'01417B': ['01377'],
	'01419A': ['01377', '01386', '01381'],
	'01420A': ['01394', '01390', '01402'],
	'01425A': ['01404', '01407'],
	'01427A': ['01385'],
}
interface Tale {
	c: Campaign
	read: Set<string>
	/** Steps the game left to do by hand, and entries it didn't know. */
	left: string[]
	/** Also uses the "Exhaust:" abilities of the Rangers' own cards. */
	uses?: boolean
}
/** The next step of the shortest way to one of these places. */
function wayTo(g: Game, goals: string[]) {
	const ways = travelWays(g).filter((w) => !w.why)
	const far = (from: string) => {
		const seen = new Set([from])
		let ring = [from]
		for (let n = 0; ring.length; n++) {
			if (ring.some((x) => goals.includes(x))) return n
			ring = ring.flatMap((x) => (card(x).links ?? []).filter((l) => l.path !== 'river').map((l) => l.to)).filter((x) => !seen.has(x) && !!seen.add(x))
		}
		return 99
	}
	return ways.sort((a, b) => far(a.to) - far(b.to))[0]
}
function playDay(t: Tale, seed: number, help: boolean) {
	const { c } = t
	let g = newDay(daySetup(c, seed))
	let k = 0
	let helped = 1
	const roll = (n: number) => (seed * 31 + k * 17) % n
	for (; k < 900 && !g.ended; k++) {
		const h = g.queue[0]
		if (h) {
			if (h.kind === 'mulligan') g = apply(g, { t: 'keep', ranger: h.ranger })
			else if (h.kind === 'guide') {
				t.read.add(h.entry)
				if (!entryDoes(h.entry, h.pack, c.story)) t.left.push(`day ${c.day}: entry ${h.entry}`)
				g = apply(g, { t: 'guideRead' })
			} else if (h.kind === 'manual') {
				t.left.push(`day ${c.day}: ${h.title}: ${h.text}`)
				g = apply(g, { t: 'manualDone' })
			} else if (h.kind === 'choose') g = apply(g, { t: 'choose', uids: h.options.slice(0, Math.max(h.min, Math.min(1, h.max))) })
			else if (h.kind === 'ask' && h.options) {
				const pick = roll(h.options.length)
				g = apply(g, { t: 'answer', yes: pick === 0, pick })
			} else if (h.kind === 'ask') {
				// "Is this true right now?" asks Kris to judge what the game can't read
				if (!h.yes) t.left.push(`day ${c.day}: asks ${h.title}: ${h.text}`)
				g = apply(g, { t: 'answer', yes: roll(2) === 0 })
			} else if (h.kind === 'aspect') g = apply(g, { t: 'aspect', a: h.options[0] })
			else if (h.kind === 'scout') g = apply(g, { t: 'scouted', top: h.cards, bottom: [] })
			else if (h.kind === 'pickHand') g = apply(g, { t: 'pickHand', index: h.options[0] ?? null })
			else if (h.kind === 'equip') g = apply(g, { t: 'manual', op: { op: 'discard', uid: zoneCards(g, 'player', h.ranger).find((i) => i.kind === 'ranger')!.uid } })
			else if (h.kind === 'test') {
				for (const x of testOptions(g, h).extras) assert.ok(x.card || x.hand != null || x.label.includes(card(x.face!.id).name), `no card to tap for: ${x.label}`)
				const res = tryApply(g, { t: 'commit', energy: Math.min(h.src === g.location || h.name === 'Traverse' ? 5 : 2, g.rangers[h.ranger].energy[h.aspect]), discards: g.rangers[h.ranger].hand.length > 2 ? [0, 1] : [], extra: 0, dodgeRole: true })
				g = res.err ? apply(g, { t: 'commit', energy: 1, discards: [], extra: 0 }) : res.g
			} else if (h.kind === 'travel') {
				const goals = g.missions.flatMap((u) => (g.inst[u] ? [...(PLACES[g.inst[u].id + g.inst[u].side] ?? []), ...(g.inst[u].id === '01414' && g.inst[u].subject ? [g.inst[u].subject!] : [])] : [])).filter((x) => x !== g.inst[g.location].id)
				const way = canTravel(g) ? undefined : goals.length ? wayTo(g, goals) : ((w) => w[roll(w.length || 1)])(travelWays(g).filter((w) => !w.why))
				const res = way ? tryApply(g, { t: 'travel', to: way.to, path: way.path, camp: g.round > 5 }) : null
				g = res && !res.err ? res.g : apply(g, { t: 'stay' })
			} else break
			continue
		}
		const r = g.rangers.findIndex((_, i) => canTakeTurn(g, i) == null)
		if (r < 0) break
		if (help && helped < g.round) {
			// a helping hand each round, so that clearing cards and moving on come up often enough
			helped = g.round
			const cards = Object.values(g.inst).filter((i) => i.kind === 'path' && !i.faceDown && ['along', 'reach'].includes(i.zone))
			const i = cards[roll(cards.length || 1)]
			for (const op of [{ op: 'soothe', ranger: r, n: 3 }, { op: 'heal', ranger: r, n: 1 }, { op: 'tokens', uid: g.location, what: 'progress', delta: 2 }, ...(i ? [{ op: 'tokens', uid: i.uid, what: 'progress', delta: 4 }] : [])] as ManualOp[]) {
				const res = g.queue.length || g.ended ? null : tryApply(g, { t: 'manual', op })
				if (res && !res.err) g = res.g
			}
			continue
		}
		const tries: Parameters<typeof tryApply>[1][] = []
		const R = g.rangers[r]
		const near = [g.location, ...Object.values(g.inst).filter((i) => i.kind === 'path' && !i.faceDown && i.zone !== 'attached').map((i) => i.uid)].filter((u) => blockedBy(g, r, u) == null)
		for (const x of availableTests(g, r)) {
			if (R.energy[x.aspect] < 1) continue
			if (x.needsTarget) for (const u of near) if (commonTargetOk(g, String(x.test), u, r) && (x.test !== 'avoid' || typeOf(g, u) === 'Being')) tries.push({ t: 'test', ranger: r, src: null, test: x.test, target: u })
			if (!x.needsTarget && x.src != null) tries.push({ t: 'test', ranger: r, src: x.src, test: x.test })
		}
		R.hand.forEach((id, i) => ['Gear', 'Moment', 'Attachment', 'Being', 'Feature'].includes(card(id).type) && tries.push({ t: 'play', ranger: r, hand: i, target: near[roll(near.length)] }))
		if (t.uses)
			for (const i of zoneCards(g, 'player', r))
				if (!i.exhausted && barred(g, r, i.uid) == null) parsedOf(i.id, i.side).abilities.forEach((a, line) => a.kind === 'exhaust' && !a.timing && !/^Exhaust[^:]*: When /i.test(a.text) && tries.push({ t: 'ability', ranger: r, uid: i.uid, line }))
		// the way on first, as soon as nothing is in the way
		const on = canTravel(g) && blockedBy(g, r, g.location) == null ? tries.findIndex((x) => x.t === 'test' && (threshold(g, g.location, 'prog') === 'ranger' && R.token !== g.location ? x.src === g.location : x.test === 'traverse' && x.target === g.location)) : -1
		const at = R.fatigue.length > 12 ? -1 : on >= 0 && roll(3) ? on : roll(tries.length + 1)
		const res = tries[at] ? tryApply(g, tries[at]) : null
		g = res && !res.err ? res.g : apply(g, { t: 'rest', ranger: r })
	}
	assert.ok(g.ended || k >= 900, `day ${c.day}, round ${g.round}: stuck at ${g.queue[0]?.kind ?? g.phase}`)
	if (!g.ended) g = apply(g, { t: 'endDay', reason: 'test' })
	for (const e of g.ended!.entries ?? []) {
		t.read.add(e.entry)
		if (!entryDoes(e.entry, e.pack, c.story)) t.left.push(`day ${c.day}: entry ${e.entry} as the day ends`)
	}
	// each day starts from what was saved the evening before
	t.c = JSON.parse(JSON.stringify(finishDay({ ...c, game: g }, g)))
}
const DECKS = ['UndauntedSeeker', 'VoiceoftheElders', 'MasterfulEngineer', 'AdherentoftheFirstIdeal']
const begin = (seed: number): Tale => {
	const rangers = DECKS.slice(seed % 4, (seed % 4) + 1 + (seed % 2)).map((d, k) => prebuiltRanger(d, `R${k}`))
	const c = newCampaign('Test', rangers)
	return { c: readAtCamp(c, '1', seed % startChoices(c).length), read: new Set(), left: [] }
}
function tell(t: Tale, seed: number, help: boolean, until: (c: Campaign) => boolean): Tale {
	while (!until(t.c)) playDay(t, seed * 1000 + t.c.day, help)
	return t
}

test('whole campaigns: every day to day 30 and past it leaves nothing to do by hand, and the story comes home', () => {
	const read = new Set<string>()
	let home = 0
	for (let seed = 1; seed <= Number(process.env.TALES ?? 12); seed++) {
		const t = tell(begin(seed), seed, seed % 5 !== 0, (c) => c.day > 42)
		assert.deepEqual(t.left, [], `seed ${seed}`)
		assert.equal(t.c.history.length, 42)
		assert.ok(endingsOf(t.c).includes('days'))
		// without the other boxes, their places are never offered
		for (const h of t.c.history) assert.ok(Object.values(CARDS).some((x) => x.type === 'Location' && x.pack === 'Core' && h.summary.endsWith(`(${x.name})`)), h.summary)
		if (endingsOf(t.c).includes('story')) home++
		for (const e of t.read) read.add(e)
	}
	if (process.env.TALES) console.log(`${home} came home, ${read.size} entries read`)
	assert.ok(home >= 3 && read.size > 120, `${home} came home, ${read.size} entries read`)
})
/** Every box: how often the game may stop in 8 campaigns of 35 days for something done by hand, or an entry it doesn't know. Only ever lower a number (docs/campaign.md). */
const BOXES: { name: string; packs: string[]; story?: string; from?: string; stops: number }[] = [
	{ name: 'Core, with rewards', packs: [], stops: 0 },
	{ name: 'Core + Spire in Bloom', packs: ['SiB'], stops: 0 },
	{ name: 'Core + Shadow of the Storm', packs: ['SoS'], stops: 279 },
	{ name: 'Core + Moments on the Path', packs: ['MoP'], stops: 113 },
	{ name: 'Core + Bloom + Storm + Moments in the Valley', packs: ['SiB', 'SoS', 'MoV'], stops: 185 },
	{ name: 'Legacy, above ground', packs: [], story: 'LoA', stops: 877 },
	{ name: 'Legacy, begun below ground, + Moments', packs: ['MoP', 'MoV'], story: 'LoA', from: CHIMNEY, stops: 2629 },
]
/** A few of the box's rewards (its own, or Stewards' and Legacy's) and two of the core box take the place of other cards in each deck. */
function rewarded(c: Campaign, packs: string[], seed: number): Campaign {
	const of = (own: string[]) => rewardCards().filter((x) => own.includes(x.pack)).map((x) => x.id)
	const [box, core] = [of(packs), of(['Core'])]
	c.rangers.forEach((R, k) => {
		const some = [...new Set([...[0, 1, 2, 3, 4].map((n) => box[(seed * 5 + k * 3 + n) % box.length]), ...[0, 1].map((n) => core[(seed * 2 + k * 7 + n) % core.length])])].filter(Boolean)
		some.forEach((id, n) => (R.deck[n * 4] = id))
		c.rewards = [...new Set([...c.rewards, ...some])]
	})
	return c
}
for (const box of BOXES)
	test(`the bot plays ${box.name}: it stops for something by hand no more often than before`, () => {
		const left: string[] = []
		for (let seed = 1; seed <= Number(process.env.TALES ?? 8); seed++) {
			let c = newCampaign('Test', begin(seed).c.rangers, box.packs, box.story)
			c = rewarded(readAtCamp(c, '1', seed % startChoices(c).length), box.story ? ['LoA', 'SoV'] : box.packs, seed)
			if (box.from) c.location = box.from
			left.push(...tell({ c, read: new Set(), left: [], uses: true }, seed, seed % 5 !== 0, (x) => x.day > 35).left)
		}
		if (process.env.TALES) {
			const n = new Map<string, number>()
			for (const x of left.map((x) => x.replace(/^day \d+: /, '').slice(0, 160))) n.set(x, (n.get(x) ?? 0) + 1)
			console.log([`${box.name}: ${left.length} stops`, ...[...n].sort((a, b) => b[1] - a[1]).map(([x, k]) => `  ${k} × ${x}`)].join('\n'))
		} else assert.ok(left.length <= box.stops, `${left.length} stops, ${box.stops} before. TALES=8 prints the list.`)
	})

test('the three ways the story can end all lead home to its ending', () => {
	for (const [id, location, terrain, event] of [['01424', '01380', 'woods', 'RECLAIMERS WASHED AWAY'], ['01425', '01408', 'swamp', 'RECLAIMERS CONSUMED'], ['01427', '01385', 'woods', 'SPIRE FALLEN']] as const) {
		const t = begin(id === '01424' ? 3 : 4)
		t.c = { ...t.c, day: 18, location, terrain, missions: [{ id, side: 'B', day: 17, note: '', boxes: 0 }], history: [{ day: 17, summary: '' }] }
		tell(t, 7, true, (c) => endingsOf(c).includes('story') || c.day > 60)
		assert.deepEqual(t.left, [], id)
		assert.ok(t.c.events.some((e) => e.startsWith(event)), `${id}: ${t.c.events.join('; ')}`)
		assert.ok(endingsOf(t.c).includes('story'), `${id}: day ${t.c.day} at ${card(t.c.location).name}`)
		assert.equal(storyTold(t.c).length, 1)
	}
})
test('endings: the story, its secrets, the last day; each shown once, and never while a day is on', () => {
	const c = { ...begin(1).c, day: 20 }
	assert.equal(endingNow(c), null)
	const told: Campaign = { ...c, missions: [{ id: '01423', side: 'B', day: 19, note: '', boxes: 0 }] }
	assert.equal(endingNow(told), 'story')
	assert.equal(endingNow({ ...told, game: newDay(daySetup(told, 1)) }), null)
	const on: Campaign = { ...told, endings: endingsOf(told) }
	assert.equal(endingNow(on), null)
	assert.equal(endingNow({ ...on, missions: [], events: ['Completed: The Valley’s Secrets (day 25)'] }), 'secrets')
	assert.equal(endingNow({ ...on, day: 30 }), null)
	assert.equal(endingNow({ ...on, day: 31 }), 'days')
	assert.equal(endingNow({ ...c, day: 31 }), 'days')
	assert.equal(endingNow({ ...c, day: 31, tutorial: true }), null)
})
test('The Fractured Wall and The Concordant Ziggurats: you can travel once every Ranger’s token is there', () => {
	for (const location of ['01388', '01398']) {
		let g = newDay(daySetup({ ...begin(1).c, location, terrain: 'woods' }, 3))
		for (let k = 0; k < 40 && g.queue.length; k++) {
			const h = g.queue[0]
			g = apply(g, h.kind === 'mulligan' ? { t: 'keep', ranger: h.ranger } : h.kind === 'guide' ? { t: 'guideRead' } : h.kind === 'choose' ? { t: 'choose', uids: h.options.slice(0, h.min) } : h.kind === 'scout' ? { t: 'scouted', top: h.cards, bottom: [] } : { t: 'answer', yes: false, pick: 0 })
		}
		g = structuredClone(g)
		for (const i of Object.values(g.inst)) if (i.kind === 'path') delete g.inst[i.uid]
		g.inst[g.location].progress = 20
		g.rangers[0].token = g.location
		assert.match(canTravel(g)!, /R1/)
		g.rangers[1].token = g.location
		assert.equal(canTravel(g), null)
		// "You may discard up to 2 progress from this location to commit an equal amount of effort"
		const aspect = location === '01388' ? 'FOC' : 'AWA'
		g.rangers[0].token = null
		g.rangers[0].energy[aspect] = 1
		g = apply(g, { t: 'test', ranger: 0, src: g.location, test: 0 })
		const h = g.queue[0]
		assert.ok(h.kind === 'test')
		assert.deepEqual(testOptions(g, h).extras.filter((x) => x.group === 'steps').map((x) => x.effort), [1, 2])
		g = apply(g, { t: 'commit', energy: 1, discards: [], extra: 0, extras: ['steps2'] })
		assert.equal(g.inst[g.location].progress, 18)
	}
})
test('Wrist-mounted Darter leaves nothing to do by hand', () => {
	const t = parsedOf('01058').tests[0]
	assert.deepEqual([t.success!.steps.map((s) => s.k), t.always?.steps ?? []], [['addTok'], []])
})
test('Search, other side: progress never clears the one you’re rescuing, harm opens entry 1.48', () => {
	for (const [what, entry] of [['progress', null], ['harm', '1.48']] as const) {
		let g = newDay(daySetup({ ...begin(4).c, location: '01380', missions: [{ id: '01429', side: 'B', subject: '01338', day: 1, note: '', boxes: 0 }] }, 3))
		for (let k = 0; k < 40 && g.queue.length; k++) {
			const h = g.queue[0]
			g = apply(g, h.kind === 'mulligan' ? { t: 'keep', ranger: h.ranger } : h.kind === 'guide' ? { t: 'guideRead' } : h.kind === 'choose' ? { t: 'choose', uids: h.options.slice(0, h.min) } : h.kind === 'scout' ? { t: 'scouted', top: h.cards, bottom: [] } : { t: 'answer', yes: false, pick: 0 })
		}
		const lunn = Object.values(g.inst).find((i) => i.id === '01338' && i.kind === 'path')!
		g = apply(g, { t: 'manual', op: { op: 'tokens', uid: lunn.uid, what, delta: 20 } })
		assert.equal(g.queue[0]?.kind === 'guide' ? g.queue[0].entry.slice(0, 4) : null, entry)
		if (!entry) assert.ok(g.inst[lunn.uid])
	}
})
