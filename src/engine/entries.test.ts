// Which campaign guide entry is read, and when (rulebook: Campaign Guide Icon, Travel step 5).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CARDS, PREBUILT } from '../data/data'
import { apply, newDay, parsedOf, putPathInPlay, type DaySetup } from './engine'
import { arrivalEntry } from './entries'
import type { Game } from './types'

const by = (n: string, pack = 'Core') => Object.values(CARDS).find((c) => c.name.startsWith(n) && c.pack === pack && c.back !== 'player')!.id
const setup = (extra: Partial<DaySetup> = {}): DaySetup => ({
	seed: 5,
	day: 2,
	rangers: [{ name: 'Ash', role: PREBUILT.UndauntedSeeker.role, aspect: PREBUILT.UndauntedSeeker.aspect, deck: PREBUILT.UndauntedSeeker.deck }],
	location: '01378',
	terrain: 'woods',
	weather: '01373',
	missions: [],
	...extra,
})
/** A day with nothing waiting. */
function quiet(extra: Partial<DaySetup> = {}): Game {
	const g = structuredClone(newDay(setup(extra)))
	g.queue = []
	g.jobs = []
	return g
}
const guide = (g: Game) => {
	const h = g.queue.find((q) => q.kind === 'guide')
	return h?.kind === 'guide' ? h : undefined
}
function clear(g: Game, uid: number, what: 'progress' | 'harm') {
	g.queue = []
	return apply(g, { t: 'manual', op: { op: 'tokens', uid, what, delta: 20 } })
}

test('path cards of every box read their title-bar entry when they enter play', () => {
	for (const [n, pack, e] of [['Kordo', 'Core', '44'], ['The Waterspinner', 'Core', '75'], ['Mysterious Verdessian', 'Core', '90'], ['Etra', 'SiB', '204'], ['Viv Terra', 'SoS', '233']]) {
		const g = quiet({ packs: ['SiB', 'SoS'] })
		putPathInPlay(g, by(n, pack), 0)
		assert.equal(guide(g)?.entry, e, n)
		assert.equal(guide(g)?.pack, pack)
	}
	const g = quiet()
	putPathInPlay(g, by('Sitka Doe'), 0)
	assert.equal(guide(g), undefined, 'no number, no entry')
	assert.equal(parsedOf('01209').guide, undefined, 'the Ranger card Quiet is not the path card Quiet')
})

test('a clear says how the card was cleared', () => {
	for (const how of ['progress', 'harm'] as const) {
		let g = quiet()
		const u = putPathInPlay(g, by('Kordo'), 0)
		g = clear(g, u, how)
		assert.equal(guide(g)?.entry, how === 'harm' ? '44.7' : '44.6', 'straight to the part that fits')
		assert.match(guide(g)!.why, new RegExp(`cleared by ${how}`))
	}
})

test('missions replace the usual entries, on entering play and on clearing', () => {
	const missions = [{ id: by('Biscuit Delivery'), side: 'A' as const }]
	let g = quiet({ missions })
	const u = putPathInPlay(g, by('Kordo'), 0)
	assert.equal(guide(g)?.entry, '91')
	g = clear(g, u, 'progress')
	assert.equal(guide(g)?.entry, '91.5')
	g = quiet({ missions })
	putPathInPlay(g, by('Vira'), 0)
	assert.equal(guide(g)?.entry, '49', 'others keep theirs')
	g = quiet({ missions: [{ ...missions[0], side: 'B' as never }] })
	putPathInPlay(g, by('Kordo'), 0)
	assert.equal(guide(g)?.entry, '44', 'not once the mission is flipped')
})

test('Deeper Motives only counts at Tumbledown; Return Trip only for harm', () => {
	const dm = [{ id: '01421', side: 'B' as const }]
	let g = quiet({ missions: dm })
	putPathInPlay(g, by('Spirit Speaker Nal'), 0)
	assert.equal(guide(g)?.entry, '45')
	g = quiet({ missions: dm, location: '01413' })
	putPathInPlay(g, by('Spirit Speaker Nal'), 0)
	assert.equal(guide(g)?.entry, '92')
	for (const [how, e] of [['harm', '1.204'], ['progress', '206.3']] as const) {
		g = quiet({ packs: ['SiB'], missions: [{ id: '04034', side: 'B' }] })
		const u = putPathInPlay(g, by('Raemon', 'SiB'), 0)
		assert.equal(guide(g)?.entry, '206')
		g = clear(g, u, how)
		assert.equal(guide(g)?.entry, e)
	}
})

test('arriving: the mission’s "Arrive at" entry, and replaced location entries', () => {
	assert.equal(arrivalEntry(CARDS['01427'].text, '01385')?.entry, '1.29')
	assert.equal(arrivalEntry(CARDS['01427'].text, '01378'), null)
	assert.equal(arrivalEntry(CARDS['03357'].B!.text, '01398')?.entry, '1.107', '“the” is ignored')
	assert.match(arrivalEntry(CARDS['04034'].B!.text, by('Brookside', 'SiB'))!.when, /Raemon/)
	// on the road from Lone Tree Station to a neighbour, with a mission that replaces White Sky's entry
	let g = newDay(setup({ location: '01377', missions: [{ id: '01419', side: 'A' }] }))
	g = apply(g, { t: 'keep', ranger: 0 })
	assert.equal(guide(g)?.entry, '1.05')
	// travelling
	const from = CARDS['01385'].links!.find((l) => l.path !== 'river')!
	const t = quiet({ location: from.to, missions: [{ id: '01427', side: 'A' }] })
	t.phase = 'travel'
	t.queue = [{ kind: 'travel' } as never]
	t.inst[t.location].progress = 50
	const there = apply(t, { t: 'travel', to: '01385', camp: false } as never)
	assert.deepEqual(there.queue.filter((q) => q.kind === 'guide').map((q) => q.kind === 'guide' && q.entry).slice(0, 2), ['1.29', '5'])
})
