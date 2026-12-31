// Spire in Bloom: card parts built step by step, so the engine can run them (same meaning).
// Keyed like scripts.ts: `id+side:part`. Brookside's, Olyv's and Wild Growth's Responses are in spireResponds() in engine.ts,
// Parental Bond's there and in addTokens(),
// pollen gathering in gatherPollen(), standing rules in keywords(), presence(), barred() and travelWays().
import type { Cond, Effect, Filter, StepWhen } from './dsl'

export const DOCKS = '04001'
/** Where the boats at Silverfin Docks go: Spire Crossing, White Sky, Stoneweaver Bridge. */
export const BOATS_TO = ['04002', '01377', '01387']
export const CROSSING = '04002'
export const BROOKSIDE = '04003'
export const WILD_GROWTH = '04005'
export const CROWD = '04006'
export const CORVIDS = '04011'
export const SCULPTURE = '04016'
export const OLYV = '04018'
export const GROUNDS = '04014'
export const DEADFALL = '04019'
export const BOND = '04020'
export const SHARD = '04201'
export const CLOAK = '04203'
/** Entry 211: whose young you meet, by the terrain you're on. */
export const FAMILIES: Record<string, { parent: string; young: string }> = {
	woods: { parent: '01262', young: '04021' },
	old_growth: { parent: '01281', young: '04022' },
	mountain_pass: { parent: '01269', young: '04023' },
	grassland: { parent: '01311', young: '04024' },
	lakeshore: { parent: '01276', young: '04025' },
	river: { parent: '01289', young: '04026' },
	ravine: { parent: '01295', young: '04028' },
	swamp: { parent: '01302', young: '04027' },
}
export const BACKALLEY = '04029'
export const RAEMON = '04015'
/** Flower Collection: Sunberry Bramble, Tryptafolium, Hanging Cherry Moss. */
export const FLOWERS = ['01266', '01297', '01286']

/** Lost Letter: what is on the tracker once it's found / opened, and the entries a search can lead to. */
export const LETTER_FOUND = "FOUND BO'S LETTER"
export const SEAL_BROKEN = 'BROKE THE SEAL'
export const LETTER_ENTRIES = ['1.202', '1.208', '1.212', '1.215', '1.217', '1.221', '1.223']

const built = (text: string, steps: StepWhen[], cond?: Cond, pre: StepWhen[] = []): (() => Effect) => () => ({ text, cond, pre, steps, auto: true })
const self = { r: 'self' } as const
const that = { r: 'that' } as const
const w = (...words: string[]): Filter => ({ words })
const off = (what: 'progress' | 'harm' | 'tokens', n: number, to: typeof self | typeof that): StepWhen => ({ k: 'remTok', what, amt: { n }, to })
/** "You may exhaust your role. If you do not, …" (an exhausted role can't be exhausted). */
const roleOr = (la: string, lb: string, b: StepWhen): StepWhen[] => [
	{ k: 'either', a: [{ k: 'exhaustRole' }], b: [b], la, lb, when: { c: 'roleReady' } },
]
const roleElse = (lb: string, hurt: StepWhen): StepWhen[] => [{ ...hurt, when: { c: 'not', x: { c: 'roleReady' } } }, ...roleOr('Exhaust your role', lb, hurt)]
/** "another active human with [progress] on them" */
const chatty: Cond = { c: 'exists', f: { ...w('human'), active: true, notSelf: true, hasProg: true }, bind: true }

const crossingArrival = built('Search the path deck for the next human and put them into play. If there are no humans, search for the next being instead.', [
	{ k: 'searchPath', f: w('human'), then: 'play' },
	{ k: 'searchPath', f: w('being'), then: 'play', when: { c: 'not', x: { c: 'thatIs', f: {} } } },
])
const crossingSun = built('If there is more than one active human, discard 1[progress] from each active human.', [{ k: 'remTok', what: 'progress', amt: { n: 1 }, to: { r: 'each', f: { ...w('human'), active: true } } }], {
	c: 'exists',
	f: { ...w('human'), active: true },
	atLeast: 2,
	bind: false,
})

/** Done by the engine itself (see the top of this file). */
const byEngine = built('', [])
const inBloom = (hasProg: boolean, harm: boolean): Cond => ({
	c: 'and',
	all: [hasProg ? { c: 'thatIs', f: { hasProg: true } } : { c: 'not', x: { c: 'thatIs', f: { hasProg: true } } }, harm ? { c: 'thatIs', f: { harm: 1 } } : { c: 'not', x: { c: 'thatIs', f: { harm: 1 } } }],
})

/** The young: a predator that isn't their parent's kind harms them, and their parent protects them. */
const young = (n: string, kin: string): Record<string, () => Effect> => ({
	[`${n}A:mountain`]: built(
		`If there is an active predator other than a ${kin}, exhaust it. ⏩ Add [harm] equal to its presence to this being.`,
		[{ k: 'addTok', what: 'harm', amt: { presence: 'that' }, to: self }],
		{ c: 'exists', f: { ...w('predator'), active: true, notSelf: true, notNamed: kin }, bind: true },
		[{ k: 'exhaust', to: that }],
	),
	[`${n}A:crest`]: built('If the being with Parental Bond attached is active, exhaust it. ⏩ Suffer 1 injury.', [{ k: 'injury', amt: { n: 1 }, who: 'you' }], { c: 'exists', f: { bonded: true, active: true }, bind: true }, [{ k: 'exhaust', to: that }]),
})

export const SPIRE_BUILT: Record<string, () => Effect> = {
	// Silverfin Docks
	'04001A:ab0': byEngine,
	'04001B:ab0': byEngine,
	// Wild Growth / Pollen Clouds
	'04005A:ab0': byEngine,
	'04005A:ab1': byEngine,
	'04005B:ab0': byEngine,
	'04005A:sun': built(
		'Add 1 pollen to a flora in play. ⏩ Discard 1[progress] or 1[harm] from that flora.',
		[
			{ k: 'either', onThat: true, a: [off('progress', 1, that)], b: [off('harm', 1, that)], la: 'Discard 1 progress from it', lb: 'Discard 1 harm from it', when: inBloom(true, true) },
			{ ...off('progress', 1, that), when: inBloom(true, false) },
			{ ...off('harm', 1, that), when: inBloom(false, true) },
		],
		{ c: 'exists', f: { trait: 'flora' }, bind: true },
		[{ k: 'pollen', to: that }],
	),
	// Spire Crossing
	'04002A:arrival0': crossingArrival,
	'04002B:arrival0': crossingArrival,
	'04002A:sun': crossingSun,
	'04002B:sun': crossingSun,
	// Busy Marketplace
	'04007A:clear': built('Each Ranger whose [ranger] is on this feature may shuffle any number of cards from their hand into their deck, then draw that many cards.', [
		{ k: 'eachRanger', steps: [{ k: 'swapHand', when: { c: 'tokenOn', f: w('busy marketplace') } }] },
	]),
	// Pertinacious Peddlers
	'04009A:mountain': built('If there is another active human with [progress] on them, discard 2[progress] from that human.', [off('progress', 2, that)], chatty),
	// Rambunctious Teens
	'04010A:sun': built('You may exhaust your role. If you do not, this being fatigues you.', roleElse('This being fatigues you', { k: 'fatiguesYou', from: self })),
	// Scrounging Corvids
	'04011A:test0': built('Discard 1 bird from this flock. If your effort is 3 or more, discard 2 birds instead.', [off('tokens', 1, self), { ...off('tokens', 1, self), when: { c: 'effortAtLeast', n: 3 } }]),
	// Local Townsfolk
	'04012A:mountain': built('If there is another active human with [progress] on them, exhaust this being, then discard 2[progress] from both humans.', [off('progress', 2, self), off('progress', 2, that)], chatty, [{ k: 'exhaust', to: self }]),
	// Etra, Master of Revels
	'04013A:mountain': built('If this test added [progress] to another human, add 1 additional [progress].', [{ k: 'addTok', what: 'progress', amt: { n: 1 }, to: { r: 'lastProgress' } }], { c: 'addedTo', f: { ...w('human'), notSelf: true } }),
	// Festival Grounds
	'04014A:test0': built('Discard 1 task from this feature. Then, if there are no tasks remaining: [guide] 205.2', [off('tokens', 1, self), { k: 'guide', entry: '205.2', when: { c: 'selfTok', what: 'tokens', max: 0 } }]),
	'04014A:sun': built('Add 1[progress] to each active human.', [{ k: 'addTok', what: 'progress', amt: { n: 1 }, to: { r: 'each', f: { ...w('human'), active: true } } }]),
	// Raemon, Caravaneer
	'04015A:mountain': built('You may discard 1 supply from Raemon to gain 1 energy of any type.', [
		{ k: 'either', a: [off('tokens', 1, self), { k: 'energy', n: 1, gain: true }], b: [], la: 'Discard 1 supply: gain 1 energy of any type', lb: 'No thanks', when: { c: 'selfTok', what: 'tokens', min: 1 } },
	]),
	// Broken Sculpture (it clears by Ranger tokens only when all of them are on it: clearsBy())
	'04016A:clear': built('If all [ranger] are on this feature: [guide] 207', [{ k: 'guide', entry: '207' }]),
	'04016A:crest': built('If your [ranger] is on this feature, you may exhaust your role. If you do not, suffer 1 injury.', roleElse('Suffer 1 injury', { k: 'injury', amt: { n: 1 }, who: 'you' }), { c: 'tokenOn', f: w('broken sculpture') }),
	// Olyv, Ranger Aspirant
	'04018A:sun': built('You may discard 1 XP from Olyv to add 1[progress] to another path card.', [
		{
			k: 'either',
			a: [off('tokens', 1, self), { k: 'addTok', what: 'progress', amt: { n: 1 }, to: { r: 'choose', f: { path: true, notSelf: true } } }],
			b: [],
			la: 'Discard 1 XP: add 1 progress to another path card',
			lb: 'No thanks',
			when: { c: 'and', all: [{ c: 'selfTok', what: 'tokens', min: 1 }, { c: 'exists', f: { path: true, notSelf: true }, bind: false }] },
		},
	]),
	'04018A:ab0': built('', []),
	// Deadfall
	'04019A:sun': built('You may exhaust your role. If you do not, suffer 1 fatigue.', roleElse('Suffer 1 fatigue', { k: 'fatigue', amt: { n: 1 }, who: 'you' })),
	'04019A:mountain': built(
		'Move this being to an area that has prey. ⏩ Add 1[harm] to each feature in that area.',
		[{ k: 'addTok', what: 'harm', amt: { n: 1 }, to: { r: 'each', f: { ...w('feature'), sameArea: true } }, when: { c: 'thatIs', f: { sameArea: true } } }],
		undefined,
		[{ k: 'stalk', f: w('prey') }],
	),
	// Parental Bond
	'04020A:ab0': byEngine,
	...young('04021', 'Prowling Wolhund'),
	...young('04022', 'Dozing Bearsloth'),
	...young('04023', 'Pouncing Atrox'),
	...young('04024', 'Hungry Scrof'),
	...young('04025', 'Romping Lutrinal'),
	...young('04026', 'Wading Ursus'),
	...young('04027', 'Hydraworm'),
	...young('04028', 'Skittish Opilion'),
	'04021A:sun': built('Ready the being with Parental Bond attached.', [{ k: 'ready', to: { r: 'each', f: { bonded: true, exhausted: true } } }]),
	'04025A:sun': built('Move this being to the same area as the being with Parental Bond attached.', [{ k: 'move', to: self, area: 'sameAsThat', when: { c: 'not', x: { c: 'thatIs', f: { sameArea: true } } } }], { c: 'exists', f: { bonded: true }, bind: true }),
	// The Festivities Begin / Fun and Games (Attend belongs to Festival Grounds: givesTest(); mirth: addTokens(); flipping back: missionsOnRoad())
	'04031A:test0': built('Move your [ranger] to this feature.', [{ k: 'rangerToken', to: { r: 'target' } }]),
	'04031B:ab0': byEngine,
	// Buzzkill (its Response: missionGoals(), missionsOnRoad() and END_OF_DAY; the bees: traitsOf(), threshold(), startTokens(); 215: festive())
	'04030B:ab0': byEngine,
	'04030B:refresh': built('Discard 1 mirth from a card.', [{ k: 'mission', act: 'sober' }]),
	'04030B:mountain': built('Ready a Cloudhive or Cloudhive Swarm.', [{ k: 'ready', to: { r: 'choose', f: { ...w('cloudhive', 'cloudhive swarm'), exhausted: true } } }]),
	// Lost Letter / Letter from Bo (Search belongs to the features with a letter: givesTest(); the Response: injure())
	'04032A:morning': built("If you have FOUND BO'S LETTER, flip this mission and choose a Ranger to equip it.", [{ k: 'mission', act: 'morning' }]),
	'04032A:test0': built('Discard a letter from this feature, add 1[progress] to it, and read one of the seven entries.', [
		{ k: 'mission', act: 'mail' },
		{ k: 'addTok', what: 'progress', amt: { n: 1 }, to: { r: 'target' } },
		{ k: 'mission', act: 'whereNext' },
	]),
	'04032B:ab0': built('Discard 1 seal from this card. [guide] 1.216A', [off('tokens', 1, self), { k: 'guide', entry: '1.216A' }]),
	// Flower Collection / Pollen Collection (the test belongs to the cards with pollen: givesTest())
	'04033A:ab0': byEngine,
	'04033B:test0': built('Move 1 pollen from this card to the Pollen Collection mission. If your effort is 3 or more, move 2 pollen instead.', [{ k: 'mission', act: 'gather' }]),
	'04033B:mountain': built('If Wild Growth is in play, move 1 pollen from a flora to Wild Growth.', [{ k: 'mission', act: 'gust' }]),
	// Return Trip
	'04034B:ab0': byEngine,
	'04034B:ab1': byEngine,
	'04034B:sun': built('Exhaust Raemon. ⏩ Move 1 supply from Raemon to the feature with the fewest supplies.', [{ k: 'mission', act: 'spill' }], { c: 'exists', f: { ...w('raemon, caravaneer'), ready: true }, bind: true }, [{ k: 'exhaust', to: that }]),
	// Tracking Destruction / Stop the Rampage (setting aside: missionsOnClear(); Deadfall's clears and test: subjectClears(), clearsBy(), givesTest())
	'04035A:ab0': built('Discard Deadfall. Then, add 1[harm] to a feature and attach this mission to that feature.', [{ k: 'mission', act: 'trail' }]),
	'04035A:ab1': byEngine,
	'04035A:crest': built('If this mission is attached, unattach it unless a Ranger discards 1 AWA energy.', [{ k: 'mission', act: 'keepAttached' }], { c: 'selfAttached' }),
	'04035B:ab0': byEngine,
	'04035B:ab1': byEngine,
	'04035B:clear1': byEngine,
	'04035B:test0': built('Remove the glass shard: [guide] 1.220', [{ k: 'guide', entry: '1.220' }]),
	'04035B:mountain': built('If Deadfall has 2[per_ranger] or more [harm], resolve her [sun] effect, then her [crest] effect.', [{ k: 'mission', act: 'rampage' }]),
	// Backalley Shortcut
	'04029A:test0': built('Move your [ranger] to, or remove it from, this feature.', [
		{ k: 'either', a: [{ k: 'rangerToken', to: self }], b: [{ k: 'rangerToken', to: { r: 'roleToken' } }], la: 'Move your Ranger token to this feature', lb: 'Return it to your role', when: { c: 'tokenOn', f: w('backalley shortcut') } },
		{ k: 'rangerToken', to: self, when: { c: 'not', x: { c: 'tokenOn', f: w('backalley shortcut') } } },
	]),
	// Adaptive Glass Shard (taking an injury's place: offerPrevention(); its Response: addTokens())
	'04201A:ab0': built('Add 2 [harm] to a feature or being and 1 crack to this gear.', [{ k: 'addTok', what: 'harm', amt: { n: 2 }, to: { r: 'choose', f: { ...w('feature', 'being'), notFriendly: true } } }, { k: 'addTok', what: 'tokens', amt: { n: 1 }, to: self }]),
	'04201A:ab1': built('add 2 cracks to this gear instead.', [{ k: 'addTok', what: 'tokens', amt: { n: 2 }, to: self }]),
	'04201A:ab2': built('Discard a challenge card for each crack on this gear. With 2 or more [crest], it explodes.', [{ k: 'shatter' }]),
	// True Friendship
	'04202A:play': built('If there is a human in play, add 3 [progress] to that human or to the location (a human with Helping Hand: both).', [
		{ k: 'chooseSome', f: w('human', 'location'), amt: { n: 1 }, min: 1, text: 'Add 3 progress to which human, or to the location? (A human with Helping Hand: both.)' },
		{ k: 'addTok', what: 'progress', amt: { n: 3 }, to: that },
		{ k: 'addTok', what: 'progress', amt: { n: 3 }, to: { r: 'location' }, when: { c: 'thatIs', f: { ...w('human'), helped: true } } },
	], { c: 'exists', f: w('human'), bind: false }),
	// Floral Cloak (dodging: testExtras())
	'04203A:ab0': byEngine,
	'04203A:test0': built('Move your [ranger] to a flora.', [{ k: 'rangerToken', to: { r: 'choose', f: { trait: 'flora' } } }]),
	// Growth Serum
	'04204A:ab0': built('Discard 1 [harm] from a flora and either exhaust it or resolve its [mountain] effect.', [
		{ k: 'chooseSome', f: { trait: 'flora' }, amt: { n: 1 }, min: 1, text: 'Discard 1 harm from which flora? Then exhaust it or resolve its mountain effect.' },
		{ k: 'remTok', what: 'harm', amt: { upTo: 1 }, to: that },
		{ k: 'either', onThat: true, la: 'Exhaust it', lb: 'Resolve its mountain effect', a: [{ k: 'exhaust', to: that }], b: [{ k: 'resolveChallenge', sym: 'mountain' }] },
	]),
	// Rousing Speech
	'04205A:play': built('Each Ranger may spend any amount of energy of one aspect to gain that much energy of another aspect.', [{ k: 'eachRanger', steps: [{ k: 'tradeEnergy' }] }]),
}
