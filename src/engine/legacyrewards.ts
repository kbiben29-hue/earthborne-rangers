// Legacy of the Ancestors reward cards (02201–02229), step by step. Keys like REWRITE in scripts.ts: `id+side:part`.
// The printed cards win over the data's text (CARD_FIX in scripts/build-game-data.mjs).
// What they do during something else is in engine.ts: testExtras() (Rebreather, Lunn's Door Opener, Repellent Spores, Echoes of the
// Estians, Quisi's Lantern), wind() (Carried by the Wind), hammock(), lantern(), offerRelief() ("Lucky" Cloak), commit() (Silaro's
// Fastidiousness), checkClears() (Ren Kobo's Hat), startTravelPhase() (Call the Scuttlebus), commonTargetOk() (Mycelial Incense).
import type { Effect, Filter, StepWhen } from './dsl'

const eff = (text: string, steps: StepWhen[], pre: StepWhen[] = []): (() => Effect) => () => ({ text, pre: structuredClone(pre), steps: structuredClone(steps), auto: true })
const w = (...words: string[]): Filter => ({ words })
const one = { n: 1 }
const self = { r: 'self' as const }
const that = { r: 'that' as const }
const same = { same: true as const }
const effort = { effort: true as const }
const some = { c: 'lastAmt' as const, min: 1 }

/** '' = handled by the engine where it happens: nothing to offer (or to resolve as a challenge effect). */
export const REWARD_REWRITE: Record<string, string> = {
	// "Lucky" Cloak: its icons belong to its own draw
	'02202A:sun': '',
	'02202A:mountain': '',
	'02202A:crest': '',
	'02206A:ab0': '',
	'02214A:ab1': '',
	'02218A:ab0': '',
}

/** "You may exhaust this spirit and discard 3[progress] from it to …" */
const spend3 = (text: string, la: string, a: StepWhen[]) => eff(text, [{ k: 'either', la, lb: 'No thanks', a: [{ k: 'exhaust', to: self }, { k: 'remTok', what: 'progress', amt: { n: 3 }, to: self }, ...a], b: [], when: { c: 'selfTok', what: 'progress', min: 3 } }])

export const REWARD_BUILT: Record<string, () => Effect> = {
	// Lambance Rig
	'02201A:ab0': eff('Choose a path card. It gains illumination until the end of the turn.', [{ k: 'chooseSome', f: { path: true }, amt: one, min: 1 }, { k: 'light', to: that }]),
	// A Frog this Way Comes (X = what was paid)
	'02203A:play': eff('Exhaust X path cards, or shuffle one with X or less presence into the path deck, and a Fractal Frog.', [
		{
			k: 'either',
			la: 'Exhaust X path cards',
			lb: 'Shuffle a path card with X or less presence into the path deck, then a Fractal Frog',
			a: [{ k: 'chooseSome', f: { path: true, ready: true }, amt: effort, min: 99, text: 'Exhaust which path cards?' }, { k: 'exhaust', to: that }],
			b: [{ k: 'chooseSome', f: { path: true, presenceWithinEffort: true }, amt: one, min: 1, text: 'Shuffle which path card into the path deck?' }, { k: 'shuffleIn', to: that }, { k: 'searchSet', set: 'General', f: w('fractal frog'), then: 'shuffle', n: 1 }],
		},
	]),
	// The Shapeshifter
	'02204A:ab0': eff('Shuffle the attached being into the path deck: a predator adds 3 harm to another being, a prey 4 progress; any other exhausts one.', [{ k: 'dropShape' }]),
	'02204A:test0': eff('Attach a non-human being from the path discard facedown to this biomeld. Then exhaust it.', [{ k: 'takeShape' }, { k: 'exhaust', to: self }]),
	// Grasp of the Verdessa
	'02205A:play': eff('Add 1 harm to a flora to place a path card on top of the path deck (a biomeld: on the bottom).', [
		{ k: 'addTok', what: 'harm', amt: one, to: { r: 'choose', f: w('flora') } },
		{ k: 'chooseSome', f: { path: true }, amt: one, min: 1, when: some, text: 'Place which path card on top of the path deck? (A biomeld goes to the bottom.)' },
		{ k: 'bottomOfPath', to: that, when: { c: 'and', all: [some, { c: 'thatIs', f: w('biomeld') }] } },
		{ k: 'topOfPath', to: that, when: some },
	]),
	// Fate of the Reclaimers
	'02207A:play': () => ({
		text: 'With a weapon equipped, add 3 harm to a being. It fatigues you; for 2 or more, add 2 more harm.',
		cond: { c: 'exists', f: { words: ['weapon'], mine: true }, bind: false },
		pre: [],
		steps: [
			{ k: 'addTok', what: 'harm', amt: { n: 3 }, to: { r: 'choose', f: { words: ['being'], notFriendly: true } } },
			{ k: 'fatiguesYou', from: that },
			{ k: 'addTok', what: 'harm', amt: { n: 2 }, to: that, when: { c: 'lastAmt', min: 2 } },
		],
		auto: true,
	}),
	// Gus the Mole
	'02209A:ab0': eff('Look at the top card of the path deck. Add progress equal to its presence to a path card in play of the same type.', [{ k: 'topCard' }]),
	// Portable Generator
	'02210A:ab0': eff("The attached feature gains illumination until the end of the turn. If it's a machine, add 1 unique token to it.", [{ k: 'light', to: { r: 'host' } }, { k: 'addTok', what: 'tokens', amt: one, to: { r: 'host' }, when: { c: 'hostIs', f: { words: ['machine'], hasTokens: true } } }]),
	// Wanderer Spirit
	'02211A:test0': eff('You may move your Ranger token to a feature in the same area.', [{ k: 'addTok', what: 'progress', amt: effort, to: self }, { k: 'chooseSome', f: { words: ['feature'], sameArea: true }, amt: one, text: 'You may move your Ranger token to a feature in the same area.' }, { k: 'rangerToken', to: that }]),
	'02211A:mountain': eff('You may exhaust this spirit to move up to 3 progress from it to the location.', [
		{
			k: 'either',
			la: 'Exhaust this spirit to move up to 3 progress from it to the location',
			lb: 'No thanks',
			a: [{ k: 'exhaust', to: self }, { k: 'number', max: { progressSelf: 3 }, min: 1, text: 'Move how much progress to the location?' }, { k: 'moveTok', what: 'progress', from: self, to: { r: 'location' }, amt: same }],
			b: [],
			when: { c: 'selfTok', what: 'progress', min: 1 },
		},
	]),
	// Expedition Logbook
	'02212A:test0': eff('Add 1 progress to a feature for every 2 effort; to a ruin or machine, progress equal to your effort.', [
		{ k: 'chooseSome', f: w('feature'), amt: one, min: 1 },
		{ k: 'addTok', what: 'progress', amt: effort, to: that, when: { c: 'thatIs', f: w('ruin', 'machine') } },
		{ k: 'addTok', what: 'progress', amt: { effort: true, per: 2 }, to: that, when: { c: 'not', x: { c: 'thatIs', f: w('ruin', 'machine') } } },
		{ k: 'guide', entry: '197' },
	]),
	// The Ambition of the Estians
	'02213A:play': eff('Move a feature. It fatigues you. Then add progress to it equal to your fatigue.', [{ k: 'move', to: { r: 'choose', f: w('feature') } }, { k: 'fatiguesYou', from: that }, { k: 'addTok', what: 'progress', amt: { myFatigue: true }, to: that }]),
	// Ren Kobo's Hat
	'02214A:ab0': eff('Add progress to the location equal to the fatigue suffered.', [{ k: 'addTok', what: 'progress', amt: effort, to: { r: 'location' } }]),
	// As Above, So Below
	'02215A:play': eff('Each Ranger may move their Ranger token to a being, feature, or the location.', [{ k: 'eachRanger', steps: [{ k: 'chooseSome', f: w('being', 'feature', 'location'), amt: one, text: 'You may move your Ranger token: choose a being, a feature or the location.' }, { k: 'rangerToken', to: that }] }]),
	// Lunn's Door Opener
	'02216A:test0': eff('Add 1 unique token to a machine for every 2 effort.', [{ k: 'addTok', what: 'tokens', amt: { effort: true, per: 2 }, to: { r: 'choose', f: { words: ['machine'], hasTokens: true } } }]),
	// Stripe, Loyal Lutrinal
	'02217A:ab0': eff('Discard 3 progress from this being to resolve a challenge effect on a being.', [{ k: 'chooseSome', f: w('being'), amt: one, min: 1, text: 'Resolve a challenge effect on which being?' }, { k: 'resolveOne' }], [{ k: 'remTok', what: 'progress', amt: { n: 3 }, to: self }]),
	'02217A:test0': eff('Add 1 progress to a feature for every 2 effort, and as much to this being. Move it.', [{ k: 'addTok', what: 'progress', amt: { effort: true, per: 2 }, to: { r: 'choose', f: w('feature') } }, { k: 'addTok', what: 'progress', amt: same, to: self }, { k: 'move', to: self }]),
	// Archivist Spirit
	'02219A:crest': spend3('You may exhaust this spirit and discard 3 progress from it to place the fatigue you suffered this test on the bottom of your deck.', 'Exhaust it and discard 3 progress: this test’s fatigue goes to the bottom of your deck', [{ k: 'testFatigueUnder' }]),
	// Bursting with Life
	'02224A:play': (() => {
		const being: StepWhen = { k: 'addTok', what: 'progress', amt: { n: 4 }, to: { r: 'choose', f: { words: ['being'], nearThat: true, not: 'biomeld' } } }
		return eff('Choose a flora: remove 1 harm from it or add 2 progress to it. Then add 4 progress to a non-biomeld being in the same area.', [
			{ k: 'chooseSome', f: w('flora'), amt: one, min: 1 },
			{ k: 'either', onThat: true, la: 'Remove 1 harm from it', lb: 'Add 2 progress to it', a: [{ k: 'remTok', what: 'harm', amt: { upTo: 1 }, to: that }, being], b: [{ k: 'addTok', what: 'progress', amt: { n: 2 }, to: that }, being], when: { c: 'thatIs', f: {} } },
		])
	})(),
	// Mycelial Incense
	'02226A:ab0': eff('Soothe 1 fatigue. If that flora is mycelial, add progress equal to your effort to each other mycelial flora.', [{ k: 'soothe', amt: one }, { k: 'addTok', what: 'progress', amt: effort, to: { r: 'each', f: { words: ['flora'], kw: 'Mycelial', notThat: true } }, when: { c: 'thatIs', f: { kw: 'Mycelial' } } }]),
	// Gardener Spirit
	'02227A:test0': eff('You may discard 1 harm from a feature. If it is a flora, soothe 2 fatigue.', [
		{ k: 'addTok', what: 'progress', amt: effort, to: self },
		{ k: 'chooseSome', f: { words: ['feature'], harm: 1 }, amt: one, text: 'You may discard 1 harm from a feature (a flora also soothes 2 fatigue).' },
		{ k: 'remTok', what: 'harm', amt: one, to: that },
		{ k: 'soothe', amt: { n: 2 }, when: { c: 'thatIs', f: w('flora') } },
	]),
	'02227A:sun': spend3('You may exhaust this spirit and discard 3 progress from it to take a nature card from your discard.', 'Exhaust it and discard 3 progress: take a nature card from your discard', [{ k: 'discardTo', f: w('nature'), to: 'hand', pick: true }]),
	// The Audacity of the Estians
	'02228A:play': eff('Choose a Ranger to soothe all of their fatigue. Then they place as many cards from their hand on top of their fatigue stack.', [{ k: 'asRanger', steps: [{ k: 'number', max: { myFatigue: true }, all: true, text: '' }, { k: 'soothe', amt: same }, { k: 'restack' }] }]),
	// Flowsteel Lithophone
	'02229A:ab0': eff('Soothe 1 fatigue. If the card you played is a tale, gain 1 energy matching its aspect.', [{ k: 'soothe', amt: one }, { k: 'taleEnergy' }]),
}
