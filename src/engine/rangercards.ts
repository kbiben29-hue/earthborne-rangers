// Core box Ranger cards (and rewards) whose text needs more than a sentence rewrite: what each one
// does, as steps the engine runs. Keys: card id + "A:" + part (play, ab0, test0, test0fail), like
// REWRITE in scripts.ts. Cards that act during a test, a challenge effect or fatigue are in engine.ts:
// testExtras() (committing), guardChallenge() / guardHarm() (cancelling), offerRelief() (fatigue).
import type { Cond, Effect, Filter, Step, StepWhen } from './dsl'

const eff = (text: string, ...steps: StepWhen[]): (() => Effect) => () => ({ text, pre: [], steps: structuredClone(steps), auto: true })
const w = (...words: string[]): Filter => ({ words })
const same = { same: true as const }
const that = { r: 'that' as const }
const self = { r: 'self' as const }
const one = { n: 1 }
/** Show No Fear; The Better Part of Valor */
export const POWERLESS: Filter = { words: ['being'], maxPresence: 0 }
export const NEAR_ANYONE: Filter = { words: ['being'], zone: 'reach' }
const worm: Cond = { c: 'exists', f: { words: ['hydraworm'], notSelf: true, sameArea: true }, bind: false }
const trade = (type: 'Moment' | 'Gear') => eff(`Trade a ${type.toLowerCase()} from your hand for a starting ${type.toLowerCase()} you meet the requirement of.`, { k: 'swapCard', type, from: 'hand', to: 'hand' })
/** "Exhaust (use X …)": how many tokens to use. */
const useX: Step = { k: 'spendX' }

/** "You may either exhaust this spirit or discard n[progress] from it. If you do, …" (skipped when there is nothing to do it to). */
const spiritMay = (n: number, target: Filter, minLeft: number, does: string, ...steps: StepWhen[]): StepWhen => {
	const there: Cond = { c: 'exists', f: target, bind: false }
	const no = 'No thanks'
	const exhaust: Step = { k: 'exhaust', to: self }
	const pay: Step = { k: 'remTok', what: 'progress', amt: { n }, to: self }
	const left: Cond = { c: 'selfTok', what: 'progress', min: n + minLeft }
	const la = `Exhaust this spirit: ${does}`
	return {
		k: 'effect',
		eff: {
			text: does,
			cond: minLeft ? { c: 'and', all: [there, { c: 'selfTok', what: 'progress', min: minLeft }] } : there,
			pre: [],
			steps: [
				{ k: 'options', opts: [{ label: la, steps: [exhaust, ...steps] }, { label: `Discard ${n} progress from it: ${does}`, steps: [pay, ...steps] }, { label: no, steps: [] }], when: left },
				{ k: 'either', a: [exhaust, ...steps], b: [], la, lb: no, when: { c: 'not', x: left } },
			],
			auto: true,
		},
	}
}
/** "… move up to 3[progress] from this spirit to a X in the same area." */
const give3 = (f: Filter, name: string): StepWhen[] => [
	{ k: 'chooseSome', f, amt: one, min: 1, text: `Move progress to which ${name}?` },
	{ k: 'number', max: { progressSelf: 3 }, min: 1, text: 'Move how much progress?' },
	{ k: 'moveTok', what: 'progress', from: self, to: that, amt: same },
]
const nearFeature: Filter = { words: ['feature'], sameArea: true }
const nearBeing: Filter = { words: ['being'], notSelf: true, sameArea: true }
const nearLiving: Filter = { ...nearBeing, not: 'spirit' }

export const CORE_BUILT: Record<string, () => Effect> = {
	// ---- Stewards of the Valley: spirits (their Responses to Atrox, Irix and Lutrinals are spiritPays() in engine.ts)
	// Sitka Spirit
	'03042A:crest': eff(
		'Discard progress from this spirit to exhaust a being in the same area with that much presence.',
		{ k: 'chooseSome', f: { ...nearBeing, ready: true, minPresence: 1, presenceWithinProgress: true }, amt: one, text: 'You may exhaust a being by discarding progress equal to its presence from this spirit.' },
		{ k: 'remTok', what: 'progress', amt: { presence: 'that' }, to: self },
		{ k: 'exhaust', to: that },
	),
	// Spirit of the Verdessa
	'03043A:ab0': eff(
		"Discard up to 3 progress to lower a path card's presence by that much until the end of the turn.",
		{ k: 'chooseSome', f: { path: true, sameArea: true }, amt: one, min: 1, text: "Lower which path card's presence?" },
		{ k: 'number', max: { progressSelf: 3 }, min: 1, text: 'Discard how much progress?', when: { c: 'thatIs', f: { path: true } } },
		{ k: 'remTok', what: 'progress', amt: same, to: self, when: { c: 'thatIs', f: { path: true } } },
		{ k: 'dim', to: that },
	),
	'03043A:sun': eff('You may discard 2 progress to find the next being or feature in the path deck and add 2 progress to it.', {
		k: 'either',
		a: [{ k: 'remTok', what: 'progress', amt: { n: 2 }, to: self }, { k: 'searchPath', f: w('being', 'feature'), then: 'play' }, { k: 'addTok', what: 'progress', amt: { n: 2 }, to: that }],
		b: [],
		la: 'Discard 2 progress: put the next being or feature into play with 2 progress',
		lb: 'No thanks',
		when: { c: 'selfTok', what: 'progress', min: 2 },
	}),
	// Atrox Spirit, Irix Spirit, Lutrinal Spirit
	'03046A:sun': eff('You may move up to 3 progress to a feature in the same area.', spiritMay(2, nearFeature, 1, 'move up to 3 progress to a feature', ...give3(nearFeature, 'feature'))),
	'03050A:mountain': eff('You may resolve a challenge effect on another being in the same area.', spiritMay(1, nearBeing, 0, 'resolve a challenge effect on another being', { k: 'chooseSome', f: nearBeing, amt: one, min: 1, text: 'Resolve a challenge effect on which being?' }, { k: 'resolveOne' })),
	'03054A:sun': eff('You may move up to 3 progress to a non-spirit being in the same area.', spiritMay(2, nearLiving, 1, 'move up to 3 progress to a being', ...give3(nearLiving, 'being'))),
	// Spirit of the Silverfin (offerPrevention() in engine.ts offers the first one)
	'03055A:ab0': eff('Discard 3[progress] from this spirit to prevent that fatigue or injury.', { k: 'remTok', what: 'progress', amt: { n: 3 }, to: self }),
	'03055A:crest': eff("You may discard 2 progress: a path card's challenge effects don't resolve during this test.", {
		k: 'either',
		a: [{ k: 'remTok', what: 'progress', amt: { n: 2 }, to: self }, { k: 'chooseSome', f: { path: true }, amt: one, min: 1, text: "Which card's challenge effects don't resolve during this test?" }, { k: 'hush', to: that }],
		b: [],
		la: "Discard 2 progress: a path card's challenge effects don't resolve during this test",
		lb: 'No thanks',
		when: { c: 'and', all: [{ c: 'selfTok', what: 'progress', min: 2 }, { c: 'exists', f: { path: true }, bind: false }] },
	}),
	// ---- Traveler
	// Paths We've Roamed Before
	'01002A:play': eff('Put up to 4 moments or attributes from Ranger discards on top of their fatigue stacks.', { k: 'fromPile', pile: 'discards', f: w('moment', 'attribute'), to: 'fatigue', n: 4, optional: true }),
	// Trail Mix, Philosopher's Honey, Quisi's Favorite Snack
	'01004A:ab0': eff('Choose a Ranger. They soothe fatigue equal to their FIT energy.', { k: 'soothe', amt: { energyOf: 'FIT' }, who: 'choose' }),
	'01227A:ab0': eff('Choose a Ranger. They soothe fatigue equal to their FOC energy.', { k: 'soothe', amt: { energyOf: 'FOC' }, who: 'choose' }),
	'01228A:ab0': eff('Choose a Ranger. They soothe fatigue equal to their SPI energy.', { k: 'soothe', amt: { energyOf: 'SPI' }, who: 'choose' }),
	// Reverb Locket / Perfect Recall
	'01005A:ab0': eff('Play the attached moment.', { k: 'playAttached' }),
	'01006A:play': eff('Play a moment from your discard pile (paying its cost with FOC).', { k: 'replay' }),
	// Meditation Pillow
	'01009A:test0': eff('Shuffle cards from your fatigue stack into your deck equal to your effort.', { k: 'fatigueToDeck', n: 0, byEffort: true }),

	// ---- Artisan
	// The Right Tool
	'01010A:play': eff('Choose a Ranger. They may discard an equipped gear to search their deck for a gear and equip it for free.', {
		k: 'asRanger',
		steps: [
			{
				k: 'either',
				a: [{ k: 'discard', to: { r: 'choose', f: { words: ['gear'], mine: true } } }, { k: 'fromPile', pile: 'deck', f: w('gear'), to: 'hand', n: 1 }, { k: 'playFound', discount: 99 }],
				b: [],
				la: 'Discard one of your gear to equip another from your deck for free',
				lb: 'No thanks',
				when: { c: 'exists', f: { words: ['gear'], mine: true }, bind: false },
			},
		],
	}),
	// Pocketed Belt Pouch
	'01011A:test0': eff('Search your deck for a gear and add it to your hand.', { k: 'searchDeck', f: w('gear') }),
	// Functional Replica
	'01013A:ab0': eff("Resolve the effect of a Ranger's equipped gear.", { k: 'replicate' }),
	// The Mother of Invention
	'01014A:play': eff("Play an attachment from a Ranger's discard.", { k: 'invent' }),
	// Moment of Desperation
	'01015A:play': eff('Discard one of your equipped gear to add harm to a being equal to the tokens on it.', { k: 'discard', to: { r: 'choose', f: { words: ['gear'], mine: true } } }, { k: 'addTok', what: 'harm', amt: same, to: { r: 'choose', f: { words: ['being'], notFriendly: true } }, when: { c: 'lastAmt', min: 1 } }),

	// ---- Shepherd
	// One Eye Open
	'01019A:ab0': eff('Exhaust up to one being for each AWA in your energy pool.', { k: 'chooseSome', f: { words: ['being'], ready: true }, amt: { energyOf: 'AWA' } }, { k: 'exhaust', to: that }),
	// A Gentle Nudge
	'01021A:play': eff('Each Ranger may move a being within reach of them and add 1 progress to it.', { k: 'eachRanger', steps: [{ k: 'chooseSome', f: { words: ['being'], myReach: true }, amt: one }, { k: 'move', to: that }, { k: 'addTok', what: 'progress', amt: one, to: that }] }),
	// A Deeper Understanding
	'01024A:play': eff('Move progress from a being to other cards, up to 1 each.', { k: 'spreadOne' }),

	// Healing Touch
	'01025A:play': eff('Discard 1 harm from a being to add 3 progress to it, or heal 1 injury from a Ranger.', {
		k: 'either',
		a: [{ k: 'remTok', what: 'harm', amt: one, to: { r: 'choose', f: { words: ['being'], harm: 1 } } }, { k: 'addTok', what: 'progress', amt: { n: 3 }, to: that, when: { c: 'lastAmt', min: 1 } }],
		b: [{ k: 'asRanger', steps: [{ k: 'heal', amt: one }] }],
		la: 'Discard 1 harm from a being: add 3 progress to it',
		lb: 'Heal 1 injury from a Ranger',
	}),

	// ---- Forager
	// Carbonforged Trowel
	'01032A:test0': eff(
		'Add or remove harm from a flora equal to your effort.',
		{ k: 'either', a: [{ k: 'addTok', what: 'harm', amt: { effort: true }, to: { r: 'choose', f: w('flora') } }], b: [{ k: 'remTok', what: 'harm', amt: { effort: true }, to: { r: 'choose', f: { words: ['flora'], harm: 1 } } }], la: 'Add harm to a flora', lb: 'Remove harm from a flora' },
	),
	// Loose-Leaf Tea Kit
	'01034A:ab1': eff('Choose a Ranger. They gain 1 energy of any type.', { k: 'asRanger', steps: [{ k: 'energy', n: 1, gain: true }] }),
	// Nature's Abundance
	'01035A:play': eff('Each Ranger may add 1 harm to a flora (not beyond its threshold) to soothe 1 fatigue and gain 1 energy.', {
		k: 'eachRanger',
		steps: [
			{
				k: 'either',
				a: [{ k: 'addTok', what: 'harm', amt: one, to: { r: 'choose', f: { words: ['flora'], harmRoom: true } } }, { k: 'soothe', amt: one }, { k: 'energy', n: 1, gain: true }],
				b: [],
				la: 'Add 1 harm to a flora: soothe 1 fatigue and gain 1 energy',
				lb: 'No thanks',
				when: { c: 'exists', f: { words: ['flora'], harmRoom: true }, bind: false },
			},
		],
	}),

	// ---- Explorer
	// Hydrolens Goggles
	'01040A:test0': eff('Scout path cards equal to your effort, then draw 1 path card.', { k: 'scoutPath', amt: { effort: true } }, { k: 'drawPath', amt: one }),
	// Field Journal
	'01046A:ab0': eff('Add entries equal to your FOC energy.', { k: 'addTok', what: 'tokens', amt: { energyOf: 'FOC' }, to: self }),
	// Share in the Valley's Secrets
	'01041A:play': eff('Exhaust each obstacle. Suffer that much fatigue.', { k: 'exhaustAll', f: { kw: 'Obstacle', ready: true } }, { k: 'fatigue', amt: same }),
	// Afforded by Nature
	'01044A:play': eff(
		'Discard progress from a trail to add that much harm to a being.',
		{ k: 'chooseSome', f: { words: ['trail'], hasProg: true }, amt: one, min: 1 },
		{ k: 'number', max: { progressOn: 'that' }, min: 1, text: 'Discard how much progress from it?' },
		{ k: 'remTok', what: 'progress', amt: same, to: that },
		{ k: 'addTok', what: 'harm', amt: same, to: { r: 'choose', f: { words: ['being'], notFriendly: true } } },
	),
	// Cradled by the Earth
	'01050A:play': eff('Choose a trail. Soothe fatigue equal to its progress, divided between the Rangers.', { k: 'chooseSome', f: w('trail'), amt: one, min: 1 }, { k: 'number', max: { progressOn: 'that' }, all: true, text: '' }, { k: 'divide', what: 'soothe' }),

	// ---- Artificer
	// Dayhowler: "Discard this gear from play to exhaust beings equal to the number of charges on this gear."
	'01055A:use': eff('Discard this gear to exhaust beings equal to its charges.', { k: 'chooseSome', f: { words: ['being'], ready: true }, amt: { tokens: 'self' } }, { k: 'exhaust', to: that }, { k: 'discard', to: self }),
	// Infusion Canteen
	'01059A:ab0': eff('Gain 1 energy matching the chosen aspect.', { k: 'energy', n: 1, gain: true, chosen: true }),

	// ---- Conciliator
	// Guardian / One With Nature
	'01065A:ab0': eff("Reduce a being's presence to 0 until the end of the turn.", { k: 'calm', to: { r: 'choose', f: w('being') }, turns: 1 }),
	'01069A:play': eff('Reduce the presence of each card in play to 0 until the end of the next turn.', { k: 'calm', to: { r: 'each', f: {} }, turns: 2 }),
	// Orlin Thumper
	'01071A:test0fail': eff('Discard 1 progress from that being; if you cannot, it fatigues you.', { k: 'remTok', what: 'progress', amt: { upTo: 1 }, to: that }, { k: 'fatiguesYou', from: that, when: { c: 'lastAmt', max: 0 } }),
	// Ancestral Teachings
	'01076A:play': eff('Exhaust a being. Add progress to it equal to the exhausted beings within reach.', { k: 'exhaust', to: { r: 'choose', f: { words: ['being'], ready: true } } }, { k: 'addTok', what: 'progress', amt: { count: { words: ['being'], exhausted: true, myReach: true }, mult: 1 }, to: that }),
	// Pokodo the Ferret
	'01077A:ab0': () => ({
		text: 'Discard 1 progress from Pokodo to add 1 token to an aid card and 2 progress to another being.',
		pre: [{ k: 'remTok', what: 'progress', amt: one, to: self }],
		steps: [
			{ k: 'addTok', what: 'tokens', amt: one, to: { r: 'choose', f: w('aid') } },
			{ k: 'addTok', what: 'progress', amt: { n: 2 }, to: { r: 'choose', f: { words: ['being'], notSelf: true } } },
		],
		auto: true,
	}),
	// A Dear Friend
	'01078A:ab0': eff('Move its progress to other beings, divided as you choose.', { k: 'number', max: { cleared: true }, all: true, text: '' }, { k: 'divide', what: 'progress', f: { words: ['being'] } }),

	// ---- Shaper
	// Prodigy of the Floating Tower
	'01080A:ab0': eff('Add a manifestation from your discard to your hand.', { k: 'discardTo', f: w('manifestation'), to: 'hand', pick: true }),
	// Sky Whip (moments with a test: play() starts it)
	'01082A:test0': eff('Add harm to that being equal to your effort. Then exhaust it.', { k: 'addTok', what: 'harm', amt: { effort: true }, to: { r: 'target' } }, { k: 'exhaust', to: { r: 'target' } }),
	// Stave of the Sun / Rod of the Clouds / Scepter of Harmony
	'01083A:ab1': eff('Use X glints: scout X path cards.', useX, { k: 'scoutPath', amt: same }),
	'01089A:ab1': eff('Use X visions: scout X Ranger cards.', useX, { k: 'scoutRanger', amt: same }),
	'01092A:ab1': eff('Use X songs: add X progress to a being.', useX, { k: 'addTok', what: 'progress', amt: same, to: { r: 'choose', f: w('being') } }),
	// Novice Lens
	'01088A:ab1': eff('Scout 1 challenge card.', { k: 'scoutChallenge', amt: one, when: { c: 'energy', aspect: 'FOC' } }),
	// Shape the Earth
	'01085A:play': eff('Add 1 progress to each feature and location, then you may move progress between them.', { k: 'addTok', what: 'progress', amt: one, to: { r: 'each', f: w('feature') } }, { k: 'addTok', what: 'progress', amt: one, to: { r: 'location' } }, { k: 'redistribute' }),
	// Seen Through Cycles
	'01091A:play': eff('Shuffle a being into the path deck, then find a being and put it into play.', { k: 'shuffleIn', to: { r: 'choose', f: { words: ['being'], path: true } } }, { k: 'fromPile', pile: 'path+discard', f: w('being'), to: 'play', n: 1 }),

	// ---- Stewards of the Valley: gear and features
	// Needle Moss (offerJob() in engine.ts fills in the harm and the area)
	// Power Cell Recycler (ability() in engine.ts checks there is something to pay with)
	'03025A:ab0': eff('Discard 2 tokens from one of your tech to add 1 token to another equipped tech.', { k: 'remTok', what: 'tokens', amt: { n: 2 }, to: { r: 'choose', f: { ...w('tech'), mine: true, hasTok: 2 } } }, { k: 'addTok', what: 'tokens', amt: one, to: { r: 'choose', f: { ...w('tech'), equipped: true, hasTokens: true, notThat: true } } }),
	'03025A:ab1': eff('Discard a tech from your hand to add 2 tokens to an equipped tech.', { k: 'handToFatigue', to: 'discard', f: w('tech') }, { k: 'addTok', what: 'tokens', amt: { n: 2 }, to: { r: 'choose', f: { ...w('tech'), equipped: true, hasTokens: true } } }),
	// Superior Trail
	// Zoological Recorder, Zoological Compendium
	'03011A:ab0': eff('Attach a being from the path discard facedown, named like a being in play and like none attached: add 1 record here and 2 progress to the being in play.', { k: 'collect', twin: true }),
	'03203A:ab0': eff('Attach a non-human being from the path discard to this gear, facedown.', { k: 'collect' }),
	'03203A:test0': eff('Shuffle an attached card into the path deck: add 3 progress to a being that shares a trait with it, and exhaust it.', { k: 'consult' }, { k: 'addTok', what: 'progress', amt: { n: 3 }, to: that }, { k: 'exhaust', to: that }),
	'03202A:clear': eff('For each feature: exhaust and move it, add 3 progress to it, or soothe fatigue equal to its presence.', { k: 'eachFeature' }),
	// Alloy Recycler (removeInst() starts the Response; committing is in testExtras())
	'03007A:ab0': eff('Attach the discarded gear to this gear, facedown.', { k: 'salvage' }),
	'03007A:ab1': eff('Commit a card attached to this gear.'),
	// Carbonforged Drum (commit() starts it when the challenge card is revealed)
	'03048A:ab0': eff('Resolve a challenge effect on an active being this test.', { k: 'drum' }),
	// Transverse Ocarina (offers() and offerJob() count the melodies of the second)
	'03064A:ab0': eff('Ready an attachment or a card with a tale attached to it.', { k: 'ready', to: { r: 'choose', f: { exhausted: true, tale: true } } }),
	// Brightfruit Tree (addTokens() in engine.ts)
	// A Deeper Connection (addTokens() in engine.ts), The Brilliant Gardener (`cardTest`: difficulty and feature), Show No Fear, The Better Part of Valor
	'03012A:ab1': eff('Discard this attachment to prevent that harm.'),
	'03016A:test0': eff('Add 1 progress to the feature and record 1 seed.', { k: 'addTok', what: 'progress', amt: one, to: { r: 'target' } }, { k: 'record', what: 'seed', n: 1 }),
	'03028A:play': eff('Discard a being with 0 presence (a predator goes on top of the path deck).', { k: 'chooseSome', f: POWERLESS, amt: one, min: 1 }, { k: 'topOfPath', to: that, when: { c: 'thatIs', f: w('predator') } }, { k: 'discard', to: that }),
	// All is Clay, Essays on Shepherding (its other line: shepherd() in engine.ts), Gratitude of the Valley
	'03034A:play': eff('Move any number of beings or features; each area keeps its number of path cards.', { k: 'clay' }),
	'03010A:ab1': eff('It does not move.', { k: 'note', text: 'The being does not move.' }),
	'03201A:ab0': eff('2 tokens on a gear, or a free gear, for each Ranger.', { k: 'eachRanger', steps: [{ k: 'gratitude' }] }),
	// The Best Teacher; A Circuitous Route (drawPathCard() and detour() offer it); The Tale of Two Rivers (twoRivers() offers it)
	'03004A:ab0': eff('Choose a Ranger: they name a trait and search their deck and discard for the next moment with it.', { k: 'teach' }),
	'03018A:ab0': eff('Discard the top card of the path deck instead, then suffer fatigue equal to its presence.', { k: 'note', text: 'No path card is drawn.' }),
	'03062A:ab0': eff('They use their fatigue stack instead.', { k: 'note', text: 'The fatigue stack is used instead.' }),
	'03058A:play': eff('Choose a being: it fatigues the Ranger it is within reach of and is shuffled into the path deck. They scout cards equal to its presence, then draw 1.', { k: 'chooseSome', f: NEAR_ANYONE, amt: one, min: 1 }, { k: 'valor' }),
	// Go Forth, Fearless Ranger (startTest() doubles the difficulty, commit() records the feats). Conductor: testExtras(); Influential: commit()
	'03061A:play': eff('Choose a Ranger to perform a test at double difficulty. If they succeed: they soothe 2 fatigue, and you record feats equal to the difficulty before doubling.', { k: 'goForth' }),
	'03204A:ab0': eff('Gain 1 energy of any type.', { k: 'energy', n: 1, gain: true }),

	// ---- Rewards
	// Kordo's Instinct
	'01203A:play': eff('Find a card in the path deck and place it on the top or bottom.', { k: 'fromPile', pile: 'path', f: {}, to: 'topOrBottom', n: 1 }),
	// Sil's Sketchbook
	'01204A:ab0': eff('Use X sketches: exhaust a path card with presence X.', { k: 'chooseSome', f: { path: true, ready: true, presenceWithinTokens: true }, amt: one, min: 1 }, { k: 'remTok', what: 'tokens', amt: { presence: 'that' }, to: self }, { k: 'exhaust', to: that }),
	'01204A:test0': eff('Choose a path card and add sketches equal to its presence.', { k: 'chooseSome', f: { path: true, presenceWithinEffort: true }, amt: one, min: 1 }, { k: 'addTok', what: 'tokens', amt: { presence: 'that' }, to: self }),
	// Light As a Feather
	'01205A:play': eff('Shuffle any number of path cards within reach into the path deck, then draw 1 path card.', { k: 'chooseSome', f: { path: true, myReach: true }, amt: { n: 99 } }, { k: 'shuffleIn', to: that }, { k: 'drawPath', amt: one }),
	// Kinetic Glass Sculpture
	'01206A:ab0': eff('Exhaust and move a being.', { k: 'exhaust', to: { r: 'choose', f: w('being') } }, { k: 'move', to: that }),
	// Quiet: 3 harm to a being, and its presence in harm to Quiet
	'01209A:ab0': eff("Add 3 harm to a being and harm to Quiet equal to that being's presence.", { k: 'addTok', what: 'harm', amt: { n: 3 }, to: { r: 'choose', f: { words: ['being'], notSelf: true } } }, { k: 'addTok', what: 'harm', amt: { presence: 'that' }, to: self }),
	// Ar Tel's Vaulting Rod
	'01211A:ab0': eff('Exhaust an obstacle.', { k: 'exhaust', to: { r: 'choose', f: { kw: 'Obstacle', ready: true } } }),
	'01211A:test0': eff('If there is a water card in play, soothe 2 fatigue and add 2 progress to a water card.', { k: 'soothe', amt: { n: 2 }, when: { c: 'exists', f: w('water'), bind: false } }, { k: 'addTok', what: 'progress', amt: { n: 2 }, to: { r: 'choose', f: w('water') } }),
	// Dolewood Canoe
	'01213A:test0': eff('Move your Ranger token to this vehicle or back to your role.', { k: 'either', a: [{ k: 'rangerToken', to: self }], b: [{ k: 'rangerToken', to: { r: 'roleToken' } }], la: 'Climb aboard (your Ranger token goes on the canoe)', lb: 'Back to your role' }),
	// The Kasende Technique
	'01214A:play': eff(
		'With a weapon equipped: add 5 harm to a being, then suffer the harm beyond its threshold as fatigue.',
		{ k: 'addTok', what: 'harm', amt: { n: 5 }, to: { r: 'choose', f: { words: ['being'], notFriendly: true } }, when: { c: 'exists', f: { words: ['weapon'], mine: true }, bind: false } },
		{ k: 'fatigue', amt: { harmOver: 'that' }, when: { c: 'exists', f: { words: ['weapon'], mine: true }, bind: false } },
	),
	// Touch of the Verdessa
	'01215A:play': eff(
		'Add 1 harm to a flora to add 4 harm or progress to a path card (6 to a biomeld).',
		{ k: 'addTok', what: 'harm', amt: one, to: { r: 'choose', f: w('flora') } },
		{ k: 'chooseSome', f: { path: true }, amt: one, min: 1 },
		{
			k: 'either',
			a: [{ k: 'addTok', what: 'harm', amt: { n: 4 }, to: that }, { k: 'addTok', what: 'harm', amt: { n: 2 }, to: that, when: { c: 'thatIs', f: w('biomeld') } }],
			b: [{ k: 'addTok', what: 'progress', amt: { n: 4 }, to: that }, { k: 'addTok', what: 'progress', amt: { n: 2 }, to: that, when: { c: 'thatIs', f: w('biomeld') } }],
			la: 'Add harm',
			lb: 'Add progress',
		},
	),
	// Tala's Perseverance
	'01216A:play': eff('Add 3 progress to a trail (5 to a mountain or obstacle).', { k: 'chooseSome', f: w('trail'), amt: one, min: 1 }, { k: 'addTok', what: 'progress', amt: { n: 3 }, to: that }, { k: 'addTok', what: 'progress', amt: { n: 2 }, to: that, when: { c: 'or', any: [{ c: 'thatIs', f: w('mountain') }, { c: 'thatIs', f: { kw: 'Obstacle' } }] } }),
	// Umbra's Shadow
	'01217A:play': eff('You may move each being. Then resolve a challenge effect on a being.', { k: 'chooseSome', f: w('being'), amt: { n: 99 } }, { k: 'move', to: that }, { k: 'chooseSome', f: w('being'), amt: one, min: 1 }, { k: 'resolveOne' }),
	// Silaro's Insight
	'01220A:play': eff("Scout 1 path card, 1 challenge card and 1 card of each Ranger's deck.", { k: 'scoutPath', amt: one }, { k: 'scoutChallenge', amt: one }, { k: 'eachRanger', steps: [{ k: 'scoutRanger', amt: one }] }),
	// Biosign Sensor
	'01222A:ab0': eff('Scout path cards equal to the beings in play.', { k: 'scoutPath', amt: { count: w('being'), mult: 1 } }),
	// Clarity of the Headwaters
	'01224A:play': eff('Put any number of cards from your deck on top of your fatigue stack.', { k: 'fromPile', pile: 'deck', f: {}, to: 'fatigue', n: 99, optional: true }),
	// Nal's Understanding
	'01225A:play': eff("Add 5 progress to a being. If it isn't cleared, resolve each of its challenge effects.", { k: 'addTok', what: 'progress', amt: { n: 5 }, to: { r: 'choose', f: w('being') } }, { k: 'effect', eff: { text: '', pre: [], steps: [{ k: 'resolveAll' }], auto: true } }),
	// Hy Pimpot's Secret Recipe
	'01226A:play': eff('Add 1 harm to each flora; that total is progress for each being and fatigue soothed for each Ranger.', { k: 'number', max: { count: w('flora'), mult: 1 }, all: true, text: '' }, { k: 'addTok', what: 'progress', amt: same, to: { r: 'each', f: w('being') } }, { k: 'soothe', amt: same, who: 'each' }, { k: 'addTok', what: 'harm', amt: one, to: { r: 'each', f: w('flora') } }),
	// Connectedness of All Things
	'01230A:play': eff('Each Ranger soothes all fatigue.', { k: 'soothe', amt: { n: 999 }, who: 'each' }),
	// Ranger Badge
	'01231A:ab0': eff('Ready your role.', { k: 'ready', to: { r: 'role' } }),
	// ---- Path cards and locations
	// Hidden Trail: attached to the location once cleared (its way is in travelWays)
	'01047A:clear': eff('Attach this trail to the location.', { k: 'remTok', what: 'progress', amt: { all: true }, to: self }, { k: 'attach', what: self, to: { r: 'location' } }),
	// Scuttler Tunnel
	'01202A:clear': eff('Each Ranger on it suffers 1 injury.', { k: 'injury', amt: one, who: 'onSelf' }),
	// Lutrinal Holt, Kleptic Raccoon
	'01275A:clear': eff('Shuffle a Romping Lutrinal into the path deck for each lure.', { k: 'searchSet', set: 'Lakeshore', f: w('romping lutrinal'), then: 'shuffle', perToken: true }),
	'01282A:clear': eff('Return a gear from your discard to your hand.', { k: 'discardTo', f: w('gear'), to: 'hand', pick: true }),
	// Cloudhive Swarm
	'01284A:crest': () => ({ text: 'If its bees are at least your FIT, exhaust this swarm. ⏩ Suffer 1 injury.', cond: { c: 'presenceAspect', aspect: 'FIT' }, pre: [{ k: 'exhaust', to: self }], steps: [{ k: 'injury', amt: one, who: 'you' }], auto: true }),
	// Hydraworm, The Roiling: with another Hydraworm in the same area, it moves
	'01302A:mountain': () => ({ text: 'If there is another Hydraworm in the same area, move this being.', cond: worm, pre: [], steps: [{ k: 'move', to: self }], auto: true }),
	'01369A:mountain': () => ({ text: 'If there is a Hydraworm in the same area, move this being.', cond: worm, pre: [], steps: [{ k: 'move', to: self }], auto: true }),
	// Overgrown Ruins / Reactor
	'01306A:clear1': eff('Draw a path card. If it is a Hydraworm, it fatigues you.', { k: 'drawIf', name: 'Hydraworm' }),
	'01307A:clear': eff('Draw a path card. If it is a Hydraworm, it fatigues you.', { k: 'drawIf', name: 'Hydraworm' }),
	// Heart of the Swamp
	'01308A:clear': eff('Set this card aside. When you next travel, you may travel to the Marsh of Rebirth.', { k: 'setAside' }),
	// Bloodbeckoned Velox
	'01309A:mountain': () => ({ text: 'If there is no active prey and The Whispering Fields is in play, attach this being facedown to it.', cond: { c: 'and', all: [{ c: 'exists', f: { words: ['prey'], active: true }, negate: true, bind: false }, { c: 'exists', f: w('the whispering fields'), bind: true }] }, pre: [], steps: [{ k: 'attach', what: self, to: that, faceDown: true }], auto: true }),
	// The Whispering Fields
	'01314A:test0': eff('Look at random facedown cards equal to your effort and put 1 into play, ignoring its ambush.', { k: 'sense' }),
	'01314A:sun': eff('Put a random attached facedown card into play. If it has ambush, suffer 1 injury instead of the fatigue.', { k: 'rustle' }),
	// Ranger Cache
	'01319A:test0': eff(
		'Move your Ranger token to this feature. Then you may search your deck for a gear and equip it.',
		{ k: 'rangerToken', to: self },
		{ k: 'either', a: [{ k: 'searchDeck', f: w('gear') }, { k: 'playFound', discount: 99 }], b: [], la: 'Search your deck for a gear and equip it', lb: 'No thanks' },
	),
	'01319A:test0fail': eff(
		'Move your Ranger token to this feature. You may add 1 token to one of your equipped gear.',
		{ k: 'rangerToken', to: self },
		{ k: 'either', a: [{ k: 'addTok', what: 'tokens', amt: one, to: { r: 'choose', f: { words: ['gear'], mine: true } } }], b: [], la: 'Add 1 token to one of your gear', lb: 'No thanks', when: { c: 'exists', f: { words: ['gear'], mine: true }, bind: false } },
	),
	'01319A:clear': eff('Each Ranger shuffles 2 cards from their discard into their deck.', { k: 'eachRanger', steps: [{ k: 'recycle', n: 2 }] }),
	// Dancer's Round
	'01331A:sun': eff('Each Ranger on a human changes partners.', { k: 'eachRanger', steps: [{ k: 'dance' }] }),
	'01331A:clear': eff('Remove all Ranger tokens and progress from humans.', { k: 'clearTokens', f: w('human') }, { k: 'remTok', what: 'progress', amt: { all: true }, to: { r: 'each', f: w('human') } }),
	// Flood (its tokens stand for the flood tokens on the attached card), Flood Damage
	'01335A:enters': eff('Attach it to the feature or being with the highest presence, and move that card along the way.', { k: 'flood' }),
	'01335A:sun': eff('Add a flood token.', { k: 'addTok', what: 'tokens', amt: one, to: self }),
	'01336A:test0': eff('Discard 1 damage.', { k: 'remTok', what: 'tokens', amt: { upTo: 1 }, to: self }),
	// Hy Pimpot: Harvest (the soup needs 3 flora)
	'01345A:test0': eff('Attach a flora facedown to Hy. With 3 flora, he makes his stew.', { k: 'attach', what: { r: 'choose', f: w('flora') }, to: self, faceDown: true }, { k: 'guide', entry: '47.4', when: { c: 'facedown', min: 3 } }),
	// The elders, The Carbon Forge, Grower's Assemblage, Kobo's Market: trade a card for good
	'01349A:test0': trade('Moment'),
	'01353A:test0': trade('Moment'),
	'01362A:test0': trade('Moment'),
	'01364A:test0': trade('Moment'),
	'01372A:test0': trade('Moment'),
	'01358A:test0': eff('Trade a gear from your hand or discard for a starting gear and put it into play.', { k: 'swapCard', type: 'Gear', from: 'hand+discard', to: 'play' }),
	'01367A:test0': trade('Gear'),
	'01386A:test0': trade('Gear'),
	// The Green Guardian
	'01351A:sun': eff('Exhaust the active feature with the lowest presence.', { k: 'guardian', act: 'exhaust' }),
	'01351A:crest': eff('Discard the exhausted feature with the lowest presence. Each Ranger on it suffers 1 injury.', { k: 'guardian', act: 'discard' }),
	// Evergreen Hall / The Hearty Brew
	'01356A:test0': eff('Attach any 1 card from the Valley set facedown to the location. It enters play after you travel.', { k: 'waitCard', from: 'The Valley' }),
	'01359A:test0': eff('Attach any 1 card from the Valley set facedown to the location. It enters play after you travel.', { k: 'waitCard', from: 'The Valley' }),
	// Dace
	'01361A:test0': eff('Take another test after this one, dodging all path cards.', { k: 'again' }),
	'01361A:test0fail': eff('Suffer 1 injury.', { k: 'injury', amt: one }),
	// The Waterspinner
	'01370A:test0': eff('Move its charges onto an equipped tech, as tokens.', { k: 'remTok', what: 'tokens', amt: { all: true }, to: self }, { k: 'addTok', what: 'tokens', amt: same, to: { r: 'choose', f: w('tech') }, when: { c: 'lastAmt', min: 1 } }),
	// Mount Nim
	'01382A:test0': eff('Attach a card from a nearby pivotal location\u2019s set facedown to this location. It enters play if you travel there.', { k: 'waitCard', from: 'nearby' }),
	'01382B:arrival0': eff('Draw 2 path cards, put 1 into play and discard the other.', { k: 'drawChoose', n: 2 }),
	'01382B:arrival1': eff('Draw 2 path cards, put 1 into play and discard the other.', { k: 'drawChoose', n: 2 }),
	// The Philosopher's Garden (its facedown cards: veiled() in engine.ts)
	'01389A:refresh': eff('Flip 1 path card facedown. It keeps any attachments.', { k: 'veil' }),
	'01389B:arrival0': eff('Draw 1 path card. It comes into play facedown along the way.', { k: 'drawPath', amt: one, faceDown: true }),
	// Stoneweaver Bridge, Headwaters Station
	'01387A:refresh': eff('You may choose a path card to remain exhausted.', { k: 'holdExhausted' }),
	'01396A:test0': eff('Heal all of your injuries and soothe all of your fatigue.', { k: 'heal', amt: { n: 9 } }, { k: 'soothe', amt: { n: 999 } }, { k: 'guide', entry: '23.1', when: { c: 'effortAtLeast', n: 8 } }),
	// Biscuit Basket
	'01417B:test0': eff('Give a biscuit to a human without one, and add 4 progress to them.', { k: 'biscuit', to: 'human' }),
	'01417B:test1': eff('Soothe 3 fatigue and move 1 biscuit to your role.', { k: 'soothe', amt: { n: 3 } }, { k: 'biscuit', to: 'role' }),
	// The Hornbranch / Tollin Lang
	'01357A:test0': eff('Add 1 progress to this card and exhaust beings equal to your effort.', { k: 'addTok', what: 'progress', amt: one, to: self }, { k: 'chooseSome', f: { words: ['being'], ready: true }, amt: { effort: true } }, { k: 'exhaust', to: that }),
	'01363A:test0': eff('Exhaust a being for every 2 effort.', { k: 'chooseSome', f: { words: ['being'], ready: true }, amt: { effort: true, per: 2 } }, { k: 'exhaust', to: that }),
	// Lingering Injury
	'01240A:test0': eff('Return this card to your collection.', { k: 'leaveDeck' }),
}

/** Response moments that are offered on the test screen (or as something happens): not playable at any other time. */
export const AT_ITS_MOMENT = new Set(['01019', '01029', '01039', '01048', '01049', '01064', '01070', '01074', '01084', '01087', '01221', '02220', '03004', '03018', '03062', '03201'])
/** What an attachment may go on, from its first lines ("Attach to a Ranger's equipped tech"). */
export function attachesTo(text: string): Filter {
	const m = text.match(/Attach to (?:an?|any|one of your|your)(?: Ranger[’']s)?(?: equipped)? (location or feature|path card|[\w]+)/i)
	const what = m?.[1].toLowerCase()
	if (!what || what === 'card' || what === 'role') return {}
	if (what === 'path card') return { path: true }
	if (what === 'location or feature') return { words: ['location', 'feature'] }
	return { words: [what] }
}
