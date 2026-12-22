// Core box Ranger cards (and rewards) whose text needs more than a sentence rewrite: what each one
// does, as steps the engine runs. Keys: card id + "A:" + part (play, ab0, test0, test0fail), like
// REWRITE in scripts.ts. Cards that act during a test, a challenge effect or fatigue are in engine.ts:
// testExtras() (committing), guardChallenge() / guardHarm() (cancelling), offerRelief() (fatigue).
import type { Effect, Filter, Step, StepWhen } from './dsl'

const eff = (text: string, ...steps: StepWhen[]): (() => Effect) => () => ({ text, pre: [], steps: structuredClone(steps), auto: true })
const w = (...words: string[]): Filter => ({ words })
const same = { same: true as const }
const that = { r: 'that' as const }
const self = { r: 'self' as const }
const one = { n: 1 }
/** "Exhaust (use X …)": how many tokens to use. */
const useX: Step = { k: 'spendX' }

export const CORE_BUILT: Record<string, () => Effect> = {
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
	// ---- Path cards
	// The Hornbranch / Tollin Lang
	'01357A:test0': eff('Add 1 progress to this card and exhaust beings equal to your effort.', { k: 'addTok', what: 'progress', amt: one, to: self }, { k: 'chooseSome', f: { words: ['being'], ready: true }, amt: { effort: true } }, { k: 'exhaust', to: that }),
	'01363A:test0': eff('Exhaust a being for every 2 effort.', { k: 'chooseSome', f: { words: ['being'], ready: true }, amt: { effort: true, per: 2 } }, { k: 'exhaust', to: that }),
	// Lingering Injury
	'01240A:test0': eff('Return this card to your collection.', { k: 'leaveDeck' }),
}

/** Response moments that are offered on the test screen (or as something happens): not playable at any other time. */
export const AT_ITS_MOMENT = new Set(['01019', '01029', '01039', '01048', '01049', '01064', '01070', '01074', '01084', '01221'])
/** What an attachment may go on, from its first lines ("Attach to a Ranger's equipped tech"). */
export function attachesTo(text: string): Filter {
	const m = text.match(/Attach to (?:an?|any|one of your|your)(?: Ranger[’']s)?(?: equipped)? (location or feature|path card|[\w]+)/i)
	const what = m?.[1].toLowerCase()
	if (!what || what === 'card' || what === 'role') return {}
	if (what === 'path card') return { path: true }
	if (what === 'location or feature') return { words: ['location', 'feature'] }
	return { words: [what] }
}
