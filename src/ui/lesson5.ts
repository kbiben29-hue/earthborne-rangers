// The tutorial's fifth chapter, "The wild acts on its own" (chapters.ts lists them all): one test for each symbol. A sun calls the Sitka Buck to the
// doe, a mountain lets the wolhund hunt her (cleared by harm), and a crest would make the buck charge, had she still been there.
import { card } from '../data/data'
import { between, nameOf, presence, threshold, tryApply } from '../engine/engine'
import type { Sym } from '../engine/text'
import type { Game, Intent } from '../engine/types'
import { aiming, during, head, testing, tileOf, uidOf, type LessonStep } from './lesson'
import { idOf, take } from './lesson2'

const DOE = 'Sitka Doe'
const BUCK = 'Sitka Buck'
const WOLHUND = 'Prowling Wolhund'
/** Nothing that helps Connect or Remember: the doe must stay short of the progress she needs. */
const HAND = ['01043', '01105', '01008', '01005', '01056', '01099']
/** What Remember finds (Eagle Eye, Meticulous), and the fatigue of the last Traverse. */
const DECK = ['01001', '01101', '01042', '01093']
/** Connect +1 SPI (sun), Remember +1 FOC (mountain), Traverse +1 FIT (crest). */
const CHALLENGE = [20, 2, 9]

/** Stacks the decks and plays up to the first turn. */
export function wildSetup(g0: Game): Game {
	let g = g0
	const act = (it: Intent) => {
		const r = tryApply(g, it)
		if (r.err) throw new Error(r.err)
		g = r.g
	}
	const R = g.rangers[0]
	const all = [...R.hand, ...R.deck]
	R.hand = take(all, HAND)
	R.deck = [...take(all, DECK), ...all]
	// arriving at the station shuffles the deck if there is a predator in it, so the wolhund only comes in afterwards
	const calm = g.pathDeck.filter((id) => !/predator/i.test(card(id).traits ?? ''))
	const top = take(calm, [idOf(DOE), idOf(BUCK)])
	// no other buck to fight this one, if the player goes on
	g.pathDeck = [...top, ...calm.filter((id) => id !== idOf(BUCK))]
	g.pathDiscard.push(idOf(WOLHUND))
	g.challenge = [...CHALLENGE, ...g.challenge.filter((c) => !CHALLENGE.includes(c))]
	act({ t: 'keep', ranger: 0 })
	while (g.queue[0]?.kind === 'guide') act({ t: 'guideRead' })
	act({ t: 'manual', op: { op: 'search', from: 'pathDiscard', id: idOf(WOLHUND), ranger: 0, place: 'reach' } })
	act({ t: 'manual', op: { op: 'move', uid: uidOf(g, BUCK)!, zone: 'along' } })
	g.log = ['A Sitka Doe and a Prowling Wolhund are within reach. A Sitka Buck is along the way.']
	return g
}

const me = (g: Game) => g.rangers[0]
const inst = (g: Game, name: string) => g.inst[uidOf(g, name) ?? -1]
const active = (g: Game, name: string) => !!inst(g, name) && !inst(g, name).exhausted
/** Fatigue for going past what is in the way of that card. */
const toll = (g: Game, uid: number) => between(g, 0, uid).reduce((n, u) => n + presence(g, u), 0)
/** The last test was this one, and its challenge card showed this symbol. */
const showed = (g: Game, test: string, s: Sym) => g.lastTest?.name === test && !testing(g, test) && g.lastTest.symbol === s
const done = (name: string) => (g: Game) => g.lastTest?.name === name && !testing(g, name)
const spent = (g: Game, a: 'SPI' | 'FOC' | 'FIT', name: string) => me(g).energy[a] < 1 && !testing(g, name)
// shared by all the steps of one test, so `back` never sends the player to a step that is skipped
const noConnect = (g: Game) => done('Connect')(g) || !inst(g, DOE) || spent(g, 'SPI', 'Connect')
const noRemember = (g: Game) => done('Remember')(g) || spent(g, 'FOC', 'Remember')
const noTraverse = (g: Game) => done('Traverse')(g) || spent(g, 'FIT', 'Traverse')
const hunted = (g: Game) => !inst(g, DOE) && !!inst(g, WOLHUND)?.exhausted
const DRAW = 'Tap “Draw a challenge card”.'

export const WILD: LessonStep[] = [
	{
		key: 'hello',
		title: 'The wild acts on its own',
		body: 'The valley doesn’t wait for you. Every time you try something, the cards around you may act too: on you, and on each other. This chapter shows how to see it coming.',
		next: true,
	},
	{
		key: 'reach',
		title: 'Within reach',
		body: 'The doe and the wolhund are within reach: close to you. Nothing stands between you and them, so a test on either of them costs no fatigue.',
		target: (g) => (inst(g, DOE) && inst(g, WOLHUND) ? `${tileOf(g, DOE)}, ${tileOf(g, WOLHUND)}` : null),
		next: true,
	},
	{
		key: 'along',
		title: 'Along the way',
		body: (g) => `The Sitka Buck is along the way: further off. To do something with him you go past everything within reach, which costs ${toll(g, uidOf(g, BUCK)!)} fatigue now. The station is further still, past both places.`,
		target: (g) => (inst(g, BUCK)?.zone === 'along' ? tileOf(g, BUCK) : null),
		next: true,
	},
	{
		key: 'symbols',
		title: 'Sun, mountain, crest',
		body: 'Every challenge card has one of three symbols: a sun, a mountain or a crest. After your test, every card on the table with that symbol in its text does what it says there, whether you succeeded or failed.',
		target: () => '[data-anchor="challenge"]',
		next: true,
	},
	{
		key: 'read',
		title: 'Read the symbols',
		body: 'Hold your finger on the doe to read her. On a sun, she calls every Sitka Buck to her. On a mountain, a predator hunts her. Now let’s see it happen.',
		target: (g) => tileOf(g, DOE),
		next: true,
	},
	{
		key: 'connect',
		title: 'Make a friend',
		body: 'Start with the doe. Tap Connect.',
		target: () => '[data-act="connect"]',
		done: (g, ui) => ui.picking === 'connect' || testing(g, 'Connect'),
		skip: noConnect,
		todo: 'Tap Connect',
	},
	{
		key: 'connect-pick',
		title: 'Choose the doe',
		body: 'Tap the Sitka Doe.',
		target: (g) => tileOf(g, DOE),
		done: (g) => testing(g, 'Connect'),
		skip: noConnect,
		back: aiming('Connect'),
		todo: 'Tap the Sitka Doe',
	},
	{
		key: 'elsewhere',
		title: 'That is not the doe',
		body: 'You are about to connect with another animal. For this chapter choose the Sitka Doe: tap Cancel at the bottom of the test and pick again. It costs nothing.',
		target: () => '.tray .prompt',
		skip: (g) => !(g.queue[0]?.kind === 'test' && testing(g, 'Connect') && g.queue[0].target !== uidOf(g, DOE)),
		todo: 'Tap Cancel',
	},
	{
		key: 'connect-energy',
		title: 'Spend your Spirit',
		body: 'The difficulty is her presence, 1, and she needs 4 progress to clear. Tap + to spend both your SPI: every effort is 1 progress.',
		target: () => '[data-tut="energy"]',
		next: true,
		back: during('Connect'),
		skip: noConnect,
	},
	{
		key: 'connect-draw',
		keepResult: true,
		title: 'Flip the challenge card',
		body: `${DRAW} This time, look at its symbol too.`,
		target: () => '.commit-btn',
		done: done('Connect'),
		back: during('Connect'),
		skip: noConnect,
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'sun',
		keepResult: true,
		title: 'A sun',
		body: 'Your test worked, and the card shows a sun. So now every card with a sun effect acts. The cards along the way go first, then the ones within reach.',
		target: () => '.last-test',
		next: true,
		skip: (g) => !showed(g, 'Connect', 'sun'),
	},
	{
		key: 'called',
		keepResult: false,
		title: 'The doe called him',
		body: 'The doe’s sun effect moved the buck from along the way to within reach. You didn’t do that: the wild did. Now he is in your way too.',
		target: (g) => (inst(g, BUCK)?.zone === 'reach' ? tileOf(g, BUCK) : null),
		next: true,
		skip: (g) => !showed(g, 'Connect', 'sun'),
	},
	{
		key: 'danger',
		keepResult: false,
		title: 'What could come next',
		body: 'Hold the buck to read him. On a crest, if a doe is there, he charges to protect her: you suffer an injury. Symbols work from along the way as well, so distance would not have saved you.',
		target: (g) => tileOf(g, BUCK),
		next: true,
		skip: (g) => !active(g, DOE) || !active(g, BUCK),
	},
	{
		key: 'remember',
		title: 'Any test will do it',
		body: 'Even a test that touches nobody wakes the wild. Tap Remember to look for a card in your deck.',
		target: () => '[data-act="remember"]',
		done: (g) => testing(g, 'Remember'),
		skip: noRemember,
		todo: 'Tap Remember',
	},
	{
		key: 'remember-draw',
		keepResult: true,
		title: 'Flip the challenge card',
		body: `${DRAW} Will it be a sun, a mountain or a crest?`,
		target: () => '.commit-btn',
		done: done('Remember'),
		back: during('Remember'),
		skip: noRemember,
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'scout',
		title: 'Your part comes first',
		body: 'First you finish your own test: put the card you want on top, then tap “Done and draw”. The wild acts after that.',
		target: () => '.tray .prompt',
		done: (g) => head(g) !== 'scout',
		skip: (g) => head(g) !== 'scout',
		todo: 'Choose, then “Done and draw”',
	},
	{
		key: 'mountain',
		keepResult: true,
		title: 'A mountain',
		body: 'The card shows a mountain, and that is the hunt. Look what the wolhund did.',
		target: () => '.last-test',
		next: true,
		skip: (g) => !showed(g, 'Remember', 'mountain') || !hunted(g),
	},
	{
		key: 'hunt',
		keepResult: false,
		title: 'The wolhund hunted',
		body: 'The doe’s mountain effect exhausted the wolhund and put harm on her equal to its presence: 2. It is busy eating, so it is out of your way until the next round.',
		target: (g) => tileOf(g, WOLHUND),
		next: true,
		skip: (g) => !showed(g, 'Remember', 'mountain') || !hunted(g),
	},
	{
		key: 'harm',
		keepResult: false,
		title: 'Cleared by harm',
		body: 'The doe could take only 2 harm, so she was cleared and lies here, in the path discard. Enough progress or enough harm: either one clears a card, and they are never added together.',
		target: () => '[data-anchor="path-discard"]',
		next: true,
		skip: (g) => !hunted(g),
	},
	{
		key: 'either',
		keepResult: false,
		title: 'Two ways to clear',
		body: (g) => {
			const u = uidOf(g, BUCK)!
			return `The buck clears with ${threshold(g, u, 'prog')} progress or ${threshold(g, u, 'harm')} harm. You can do harm too, for example with the Strike test on your Hiking Stave. Read the card first: for some, how you clear them changes what happens.`
		},
		target: (g) => tileOf(g, BUCK),
		next: true,
	},
	{
		key: 'traverse',
		title: 'One more test',
		body: 'There is still one symbol to see. Tap Traverse.',
		target: () => '[data-act="traverse"]',
		done: (g, ui) => ui.picking === 'traverse' || testing(g, 'Traverse'),
		skip: noTraverse,
		todo: 'Tap Traverse',
	},
	{
		key: 'traverse-pick',
		title: 'Choose the station',
		body: 'Tap Lone Tree Station.',
		target: (g) => `[data-uid="${g.location}"]`,
		done: (g) => testing(g, 'Traverse'),
		skip: noTraverse,
		back: aiming('Traverse'),
		todo: 'Tap Lone Tree Station',
	},
	{
		key: 'in-way',
		title: 'Who is in your way',
		body: (g) => {
			const h = g.queue[0]
			const names = h?.kind === 'test' && h.target != null ? between(g, 0, h.target).map((u) => nameOf(g, u)) : []
			return names.length ? `Ready cards within reach and along the way both count here: ${names.join(', ')}. Exhausted and cleared cards don’t.` : 'Nothing is in your way now: exhausted and cleared cards don’t count.'
		},
		target: () => '[data-tut="in-way"]',
		next: true,
		back: during('Traverse'),
		skip: noTraverse,
	},
	{
		key: 'traverse-energy',
		title: 'Spend enough',
		body: 'The difficulty is 1. Tap + to spend 2 or 3 FIT, so a bad card can’t hurt you.',
		target: () => '[data-tut="energy"]',
		next: true,
		back: during('Traverse'),
		skip: noTraverse,
	},
	{
		key: 'traverse-draw',
		keepResult: true,
		title: 'Flip the challenge card',
		body: DRAW,
		target: () => '.commit-btn',
		done: done('Traverse'),
		back: during('Traverse'),
		skip: noTraverse,
		todo: 'Tap “Draw a challenge card”',
	},
	{
		key: 'crest',
		keepResult: true,
		title: 'A crest',
		body: 'The dangerous one! On a crest the buck charges if a doe is there, and the wolhund bites if you have 3 or more fatigue.',
		target: () => '.last-test',
		next: true,
		skip: (g) => !showed(g, 'Traverse', 'crest'),
	},
	{
		key: 'quiet',
		keepResult: false,
		title: 'But nothing happened',
		body: 'The doe is gone, so the buck has nobody to protect. And the wolhund is exhausted: exhausted cards don’t act. One test earlier, that same crest would have injured you.',
		target: (g) => (inst(g, BUCK) && inst(g, WOLHUND) ? `${tileOf(g, BUCK)}, ${tileOf(g, WOLHUND)}` : null),
		next: true,
		skip: (g) => !showed(g, 'Traverse', 'crest') || !hunted(g) || me(g).injuries > 0,
	},
	{
		key: 'charged',
		keepResult: false,
		title: 'That hurt',
		body: 'You were injured on the way. A crest makes the buck charge while a doe is there, and a tired Ranger gets bitten by the wolhund. That is why it pays to read the symbols first.',
		target: () => '.mat.me .hurt',
		next: true,
		skip: (g) => me(g).injuries === 0,
	},
	{
		key: 'plan',
		keepResult: false,
		title: 'Look before every test',
		body: 'You can’t choose the symbol, but you can be ready. Before a test ask: what would a sun, a mountain or a crest do now? If one of them is bad, avoid that being first: once exhausted, it can’t act.',
		target: () => '[data-act="avoid"]',
		next: true,
	},
	{
		key: 'free',
		title: 'Well done',
		body: 'Now you can read the wild. Sometimes you can even let the animals clear each other for you. Go on to another chapter, or keep playing this day with the coach.',
		next: true,
	},
]
