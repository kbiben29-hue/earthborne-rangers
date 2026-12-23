import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { card } from '../data/data'
import { newDay } from '../engine/engine'
import { aspectsThatFit, checkDeck, deckNumber, draftOf, isLegal, kindOf, rangerName, readList, suggest, toRanger, usesStewards, type DeckList } from './decks'

const list = JSON.parse(readFileSync('data/community-decks.json', 'utf8')) as DeckList
const deck = (id: number) => list.decks.find((d) => d.id === id)!

test('community decks: the list is there, nearly all are legal, and each becomes a Ranger who can start a day', () => {
	assert.ok(list.decks.length > 500)
	const legal = list.decks.filter(isLegal)
	assert.ok(legal.length / list.decks.length > 0.95, `${legal.length} of ${list.decks.length}`)
	for (const d of legal.filter((x) => x.likes >= 5)) {
		const r = toRanger(draftOf(d), 'Ash')
		assert.equal(r.deck.length, 30)
		assert.equal(card(r.role).type, 'Role')
		const g = newDay({ seed: d.id, day: 1, rangers: [r], location: '01378', terrain: 'woods', weather: '01373', missions: [] })
		assert.equal(g.rangers[0].deck.length + g.rangers[0].hand.length, 30)
		assert.deepEqual(['AWA', 'FIT', 'FOC', 'SPI'].map((a) => g.rangers[0].aspects[a as 'AWA']), d.aspects)
	}
})
test('community decks: a link, a number, or something else', () => {
	assert.equal(deckNumber('https://rangersdb.com/decks/view/6696'), 6696)
	assert.equal(deckNumber('look: rangersdb.com/de/decks/view/6696?x=1'), 6696)
	assert.equal(deckNumber(' 6696 '), 6696)
	assert.equal(deckNumber('2x Bold'), null)
})
test('community decks: a deck page copied as text gives the same deck', () => {
	const d = deck(6696)
	const names = Object.keys(d.cards).map((id) => card(id).name)
	const page = ['RangersDB', 'My Decks', 'My Campaigns', 'Cards', 'Decklists', d.name, 'Zoo', 'February 17, 2024', 'Share', '187', '186', card(d.role).name, 'Shepherd - Conciliator', '2', 'AWA', '2', 'SPI', '3', 'FIT', '1', 'FOC', 'Personality', 'AWA', ...names.flatMap((n) => [n, 'Attribute / Innate', '1 AWA', '×2']), 'Description', '4 AWA is a lot. Bold is good.'].join('\n\n')
	const r = readList(page)
	assert.deepEqual(r.cards, d.cards)
	assert.deepEqual([r.role, r.aspect, r.name], [d.role, draftOf(d).aspect, d.name])
	assert.deepEqual(checkDeck(r), { stop: [], note: [] })
})
test('community decks: a plain card list; what is missing or unknown is said', () => {
	const d = deck(6696)
	const names = Object.keys(d.cards).map((id) => card(id).name)
	const r = readList([...names.map((n, k) => (k % 3 === 0 ? `2x ${n}` : k % 3 === 1 ? `${n} x2` : `- 2 ${n.toUpperCase()}`)), '2x Sword of Nowhere'].join('\n'))
	assert.deepEqual(r.cards, d.cards)
	assert.deepEqual(r.unknown, ['2x Sword of Nowhere'])
	assert.deepEqual(checkDeck(r).stop, ['Choose the role card.', 'Choose the aspect card.'])
	assert.ok(aspectsThatFit(r).some((a) => a.id === draftOf(d).aspect))
	assert.match(checkDeck({ ...r, cards: { '01096': 2 } }).stop[0], /this has 2/)
	assert.deepEqual(readList(names.map((n) => `2x ${n}`).join(', ')).cards, d.cards)
})
test('community decks: suggestions for 1 to 4 Rangers', () => {
	for (const stewards of [false, true])
		for (const n of [1, 2, 3, 4]) {
			const s = suggest(list.decks, n, stewards)
			assert.ok(s.length >= 3, `${n}: ${s.length}`)
			for (const x of s) {
				assert.equal(x.decks.length, n)
				assert.equal(new Set(x.decks.map((d) => d.id)).size, n)
				assert.ok(x.decks.every(isLegal))
				if (!stewards) assert.ok(!x.decks.some((d) => usesStewards(draftOf(d))))
				if (n > 1 && !x.team) assert.equal(new Set(x.decks.map((d) => kindOf(d).specialty)).size, n)
			}
			if (n === 1) assert.ok(s.every((x) => x.decks[0].for!.includes('s')))
		}
	assert.equal(suggest(list.decks, 4, false)[0].title, 'The First Four')
})
test('community decks: Ranger names', () => {
	assert.equal(rangerName('Kohl Rabi, Walking Library', 1), 'Kohl Rabi')
	assert.equal(rangerName('[Solo] Wandering Druid', 1), 'Wandering Druid')
	assert.equal(rangerName('Shepherd - Conciliator', 2), 'Ranger 2')
})
