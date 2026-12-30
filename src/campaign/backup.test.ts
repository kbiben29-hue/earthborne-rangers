import assert from 'node:assert/strict'
import test from 'node:test'
import { newDay, tryApply } from '../engine/engine'
import { asCopy, fromFile, toFile } from './backup'
import { addCampaigns, daySetup, loadAll, newCampaign, prebuiltRanger, type Campaign } from './campaign'

const midDay = (): Campaign => {
	const c = newCampaign('Kris: the/Valley', [prebuiltRanger('UndauntedSeeker', 'Kris')])
	const g = tryApply(newDay(daySetup(c, 7)), { t: 'keep', ranger: 0 }).g
	return { ...c, game: g }
}
function store(room = Infinity) {
	const m = new Map<string, string>()
	Object.defineProperty(globalThis, 'localStorage', {
		configurable: true,
		value: {
			getItem: (k: string) => m.get(k) ?? null,
			setItem: (k: string, v: string) => {
				if (v.length > room) throw new Error('full')
				m.set(k, v)
			},
		},
	})
}

test('a campaign in the middle of a day comes back from a file as it was, and plays on the same', () => {
	const c = midDay()
	const f = toFile([c, { ...midDay(), tutorial: true }])
	assert.match(f.name, /^Earthborne Kris the Valley day 1 \d{4}-\d\d-\d\d\.json$/)
	const back = fromFile(f.text)
	assert.deepEqual(back, JSON.parse(JSON.stringify([c])))
	const it = { t: 'manual', op: { op: 'draw', ranger: 0, n: 1 } } as never
	assert.deepEqual(tryApply(back[0].game!, it).g, JSON.parse(JSON.stringify(tryApply(c.game!, it).g)))
})

test('a file from an older version gets what it lacks', () => {
	const x = JSON.parse(toFile([midDay()]).text)
	const o = x.campaigns[0]
	for (const k of ['entries', 'expansions', 'lead', 'weatherSide', 'camped']) delete o[k]
	delete o.rangers[0].setAside
	delete o.game.jobs
	delete o.game.lastTest
	o.game.queue.push({ kind: 'gone' })
	const [c] = fromFile(JSON.stringify(x))
	assert.deepEqual([c.entries, c.expansions, c.lead, c.weatherSide, c.camped], [['1'], [], 0, 'A', true])
	assert.deepEqual([c.rangers[0].setAside, c.game!.jobs, c.game!.lastTest], [[], [], null])
	assert.ok(!c.game!.queue.some((p) => (p.kind as string) === 'gone'))
})

test('other files, damaged ones and cards from a newer version are refused in plain words', () => {
	for (const t of ['', 'hello', '[]', 'null', '{"campaigns":[]}']) assert.throws(() => fromFile(t), /isn’t a file saved/)
	const change = (f: (x: any) => void) => {
		const x = JSON.parse(toFile([midDay()]).text)
		f(x)
		return JSON.stringify(x)
	}
	assert.throws(() => fromFile(change((x) => delete x.campaigns[0].rangers)), /damaged/)
	assert.throws(() => fromFile(change((x) => (x.campaigns[0].missions = 3))), /damaged/)
	assert.throws(() => fromFile(change((x) => (x.v = 2))), /newest version/)
	assert.throws(() => fromFile(change((x) => (x.campaigns[0].rangers[0].deck[0] = '99999'))), /newest version/)
	assert.throws(() => fromFile(change((x) => (x.campaigns = []))), /no campaign/)
})

test('loading: a copy stands beside the first, and a full browser changes nothing', () => {
	store()
	const c = midDay()
	const other = midDay()
	assert.ok(addCampaigns([c, other]))
	const two = asCopy(c, loadAll())
	assert.equal(two.name, `${c.name} (2)`)
	assert.ok(addCampaigns([two]))
	assert.deepEqual(loadAll().map((x) => x.id), [two.id, c.id, other.id])
	assert.ok(addCampaigns([{ ...c, day: 9 }]))
	assert.deepEqual(loadAll().map((x) => x.day), [9, 1, 1])
	const size = JSON.stringify([c]).length
	store(size + 10)
	assert.ok(addCampaigns([c]))
	assert.equal(addCampaigns([other]), false)
	assert.deepEqual(loadAll(), JSON.parse(JSON.stringify([c])))
	Reflect.deleteProperty(globalThis, 'localStorage')
})
