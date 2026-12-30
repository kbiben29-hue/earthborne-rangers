import assert from 'node:assert/strict'
import test from 'node:test'
import { aspectCards, buildProblems, buildToRanger, emptyBuild, isExpert, PREBUILT_NAMES, prebuiltRanger, roles, withAspect, type Build } from '../campaign/campaign'
import { ASPECTS, card, type Aspect } from '../data/data'
import { backgrounds, isConduit, madeUp, MAKE_STEPS, needsConduit, outsideSets, pickForMe, READY_WORDS, SET_WORDS, specialties } from './makeranger'

const picked = (aspect: string, background: string, specialty: string, sov: boolean): Build => {
	let b: Build = { ...emptyBuild(), name: 'Ash', aspect, background, specialty }
	for (const s of MAKE_STEPS) b = pickForMe(b, s.key, sov)
	return b
}

test('“Pick for me” makes a legal deck of 30 with every aspect card, background and specialty', () => {
	for (const sov of [false, true])
		for (const a of aspectCards(sov))
			for (const bg of backgrounds(sov))
				for (const sp of specialties(sov)) {
					const b = picked(a.id, bg, sp, sov)
					const what = `${a.name} ${bg} ${sp}`
					assert.deepEqual(buildProblems(b), [], what)
					assert.ok(MAKE_STEPS.every((s) => madeUp(b, s.key)), what)
					assert.equal(buildToRanger(b).deck.length, 30, what)
					assert.ok(!needsConduit(b), `${what}: a conduit for its manifestations`)
				}
})

test('“Pick for me” keeps what is chosen', () => {
	const b = pickForMe({ ...emptyBuild(), aspect: '01258', background: 'Traveler', backgroundCards: ['01002', '01004'].filter((id) => card(id).set === 'Traveler') }, 'background', false)
	assert.equal(b.backgroundCards.length, 5)
	assert.equal(new Set(b.backgroundCards).size, 5)
})

test('changing the aspect card takes out what it no longer allows', () => {
	const b: Build = { ...picked('01258', 'Traveler', 'Explorer', false), specialtyCards: ['01044', '01042'], personality: { FIT: '01100' } }
	assert.equal(card('01044').level, 3)
	const n = withAspect(b, aspectCards(false).find((c) => c.aspects!.FIT === 1)!.id)
	assert.deepEqual(n.specialtyCards, ['01042'])
	assert.equal(n.personality.FIT, undefined)
	assert.ok(buildProblems({ ...b, aspect: n.aspect }).some((p) => /^Bold needs FIT 2/.test(p)), 'personality cards need the aspect too')
})

test('what the builder says is true', () => {
	for (const s of [...backgrounds(true), ...specialties(true)]) assert.ok(SET_WORDS[s], s)
	assert.deepEqual(Object.keys(READY_WORDS).sort(), Object.keys(PREBUILT_NAMES).sort())
	// ready-made Rangers are whole decks, two of each card
	for (const k of Object.keys(PREBUILT_NAMES)) {
		const r = prebuiltRanger(k, 'A')
		assert.equal(r.deck.length, 30, k)
		assert.equal(new Set(r.deck).size, 15, k)
	}
	// each aspect card is under one heading: its highest number
	for (const c of aspectCards(true)) assert.equal(ASPECTS.filter((a) => c.aspects![a as Aspect] >= 3).length, 1, c.name)
	// every role is used by exhausting it
	for (const s of specialties(true)) for (const r of roles(s, true)) assert.match(r.text ?? '', /Exhaust/, r.name)
	// every conduit needs 3 of its aspect, and may start in play
	for (const a of ASPECTS) {
		const b = picked(aspectCards(false).find((c) => c.aspects![a as Aspect] === 3)!.id, 'Artisan', 'Shaper', false)
		const con = b.specialtyCards.map(card).filter(isConduit)
		assert.deepEqual(con.map((c) => [c.aspect, c.level]), [[a, 3]])
		assert.match(con[0].text ?? '', /Setup/)
	}
	for (const x of outsideSets(emptyBuild(), true)) assert.ok(!x.cards.some(isExpert))
})
