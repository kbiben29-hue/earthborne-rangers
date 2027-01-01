// Shadow of the Storm: card parts built step by step, so the engine can run them (same meaning).
// Keyed like spire.ts: `id+side:part`. Done in engine.ts: Sentinel Peak's Response (addTokens()), Arbor Mists' fogs (putPathInPlay()),
// The Undergrove's difficulty (easier()), the Storm Regulator's power (presence(), testExtras(), flip()), the Transdimensional Rift's
// challenge cards (sysJob(), startTest()), Shimmering Eaves' draws (drawPathCard()), Remi's Treehouse (sufferFatigue(), startTest(), startTravelPhase()),
// Terra Lodge's effigies (effigies(), raiseEffigies(), goTo()), the Prismatic Elk's Response (commit()), the Extraspatial Veil (flip(), guardChallenge()).
import type { Cond, Effect, Filter, StepWhen } from './dsl'

export const LODGE = '04075'
/** The beings that can become effigies, each with the mission it's the subject of (entry 235.1). */
export const EFFIGIES: { id: string; mission: string; subject?: boolean }[] = [
	{ id: '01327', mission: '01428', subject: true }, // Quiet
	{ id: '01326', mission: '01428', subject: true }, // Umbra
	{ id: '01328', mission: '01428', subject: true }, // Ol' Bloody Clicker
	{ id: '03314', mission: '03374' }, // Wild Scuttlebus: One Thousand Legs
	{ id: '04019', mission: '04035' }, // Deadfall: Tracking Destruction
	{ id: '04098', mission: '04109' }, // Prismatic Elk: True Colors
]
export const PEAK = '04078'
export const DEEP_FOG = '04087'
export const STORM_REGULATOR = '04095'
export const SUMMIT = '04100'
export const OTHERWOODS = '04076'
export const RIFT = '04092'
export const EAVES = '04094'
export const TREEHOUSE = '04101'
export const ELK = '04098'
export const VEIL = '04115'
export const NEW_LINE = 'FIRED A NEW LINE'

/** To the Summit / On the Line: the mission, and the feature its tests belong to. */
export const ON_THE_LINE = '04105'
export const STANCHION = '01274'

/** Beyond the Mist, and the locations printed on it: The Undergrove, Arbor Mists, Nimbus Facility. */
export const MIST = '04106'
export const MIST_AT = ['04080', '04079', '04081']

/** Ghost of a Chance / Silence the Storm, and the Nimbus Spirit on the path. */
export const GHOST = '04107'
export const NIMBUS_SPIRIT = '04097'
/** The Other Side / Crossing Over, and the feature it's about. */
export const OTHER_SIDE = '04108'
export const TENEBRAE = '01315'
/** True Colors / Battle of Wills. */
export const TRUE_COLORS = '04109'
/** The traits both sides of the storm's machinery watch for. */
export const STORM_TRAITS = ['snow', 'funnel', 'mist', 'electricity']

/** Storm Brewing: where the weather is localized, by days since the mission was received. */
export const BREWING = '04104'
export const SNOW = '04103'
const BREWING_AT: [days: number, places: string[]][] = [
	[0, [PEAK, '04080', '04079', '04081']], // Sentinel Peak, The Undergrove, Arbor Mists, Nimbus Facility
	[2, ['04077', LODGE, OTHERWOODS]], // Crystal Basin, Terra Lodge, The Otherwoods
	[4, ['01380', '01379']], // Atrox Mountain, Northern Outpost
	[6, ['01378', '01381', '01382', '01377']], // Lone Tree Station, Golden Shore, Mount Nim, White Sky
]
export const stormReaches = (loc: string, days: number) => BREWING_AT.some(([from, places]) => days >= from && places.includes(loc))

const built = (text: string, steps: StepWhen[], cond?: Cond, pre: StepWhen[] = []): (() => Effect) => () => ({ text, cond, pre, steps, auto: true })
const self = { r: 'self' } as const
const w = (...words: string[]): Filter => ({ words })
const off = (n: number): StepWhen => ({ k: 'remTok', what: 'tokens', amt: { n }, to: self })
const fogs = w('deep fog')
const tenebrae = w('the tenebrae')
const onIt: Cond = { c: 'tokenOnSelf', you: true }
/** Beyond the Mist's Response, run from the Deep Fog that is clearing (checkClears(), clearDone()). */
export const CLEARED_FOG: Effect = {
	text: 'Draw a challenge card. [sun]: scout 2 path cards. [mountain]: move your [ranger] to another Deep Fog in play. [crest]: shuffle this Deep Fog into the path deck instead of discarding it.',
	pre: [],
	steps: [{ k: 'byChallenge', sun: [{ k: 'scoutPath', amt: { n: 2 } }], mountain: [{ k: 'rangerToken', to: { r: 'choose', f: { ...fogs, notSelf: true } } }], crest: [{ k: 'fogBack' }] }],
	auto: true,
}
const power = (min: number): Cond => ({ c: 'selfTok', what: 'tokens', min })

/** An expansion location is the same on both sides. */
const both = (id: string, parts: Record<string, () => Effect>) =>
	Object.fromEntries(['A', 'B'].flatMap((s) => Object.entries(parts).map(([k, e]) => [`${id}${s}:${k}`, e])))

const storms: Filter = { ...w('snow feature', 'funnel feature', 'mist feature', 'electricity feature'), ready: true }
const stormy: Cond = { c: 'exists', f: storms, bind: false }
const calmIt: StepWhen = { k: 'exhaust', to: { r: 'choose', f: storms } }

const predators: Filter = { words: ['predator'], active: true }
/** Prismatic Elk's Response, unless the Elk has left play meanwhile. */
export const elkResponse = (): Effect => ({
	text: 'Either move this being or it fatigues you.',
	pre: [],
	steps: [{ k: 'either', a: [{ k: 'move', to: self }], b: [{ k: 'fatiguesYou', from: self }], la: 'Move it', lb: 'It fatigues you', when: { c: 'exists', f: w('prismatic elk'), bind: false } }],
	auto: true,
})
/** Nimbus Spirit, on the path and as a reward. */
const calmer = built(
	'You may exhaust this spirit and discard 3[progress] from him to add 1 token to or discard 1 token from the weather.',
	[
		{
			k: 'pickOne',
			text: 'You may exhaust Nimbus Spirit and discard 3 progress from him:',
			from: ([['Add 1 token', 'addTok'], ['Discard 1 token', 'remTok']] as const).map(([la, k]) => ({
				la,
				on: 'weather' as const,
				steps: [{ k: 'exhaust', to: self }, { k: 'remTok', what: 'progress', amt: { n: 3 }, to: self }, { k, what: 'tokens', amt: { n: 1 }, to: { r: 'weather' } }] as StepWhen[],
			})).concat({ la: 'Not now', steps: [] } as never),
		},
	],
	{ c: 'selfTok', what: 'progress', min: 3 },
)

export const STORM_BUILT: Record<string, () => Effect> = {
	// Terra Lodge (its Response: goTo())
	...both(LODGE, { ab0: built('', []) }),
	// Oz Terra
	'04090A:test0': built("Exhaust an effigy attached to the location. If you do, add [progress] to this being equal to your effort plus the exhausted effigy's presence.", [{ k: 'effigy', act: 'regale' }]),
	// Glade of Effigies
	'04091A:test0': built('Read [guide] 235.1.', [{ k: 'guide', entry: '235.1' }]),
	'04091A:sun': built('You may exhaust an effigy attached to the location. If you do, soothe 1 fatigue.', [{ k: 'effigy', act: 'soothe' }]),
	// Sentinel Peak
	...both(PEAK, {
		refresh: built('Discard 1 oxygen from this location. Then, if there is no oxygen on it, each Ranger suffers 2 fatigue.', [
			off(1),
			{ k: 'fatigue', amt: { n: 2 }, who: 'each', when: { c: 'selfTok', what: 'tokens', max: 0 } },
		]),
		ab0: built(
			'You may search the General set for Snow-Capped Summit and put it into play.',
			[{ k: 'either', a: [{ k: 'searchSet', set: 'General', f: w('snow-capped summit'), then: 'play' }], b: [], la: 'Put Snow-Capped Summit into play', lb: 'Not now' }],
			{ c: 'exists', f: w('snow-capped summit'), negate: true, bind: false },
		),
	}),
	// The Otherwoods
	...both(OTHERWOODS, {
		test0: built('Scout cards from the top of the Otherworld deck equal to your effort. Then if your [ranger] is on Shimmering Eaves, you may draw the top card of the Otherworld deck.', [
			{ k: 'scoutSide', deck: 'Otherworld', amt: { effort: true } },
			{ k: 'either', a: [{ k: 'drawSide', deck: 'Otherworld', amt: { n: 1 } }], b: [], la: 'Shimmering Eaves: draw the top card of the Otherworld deck', lb: 'Not now', when: { c: 'youOn', f: w('shimmering eaves'), deck: 'Otherworld' } },
		]),
	}),
	// The Undergrove (its difficulty: easier(); progress for effort: testExtras())
	...both('04080', {
		test0: built('Move your [ranger] to this location.', [{ k: 'rangerToken', to: self }]),
		crest: built('If you failed this test: move your [ranger] from this location to a Deep Fog in play.', [{ k: 'rangerToken', to: { r: 'choose', f: fogs } }], { c: 'and', all: [{ c: 'failedTest' }, onIt] }),
	}),
	// Nimbus Facility
	...both('04081', {
		mountain: built('Add 1 power to this location. Then if there is 4 or more power on it, flip the weather and discard all power from it.', [
			{ k: 'addTok', what: 'tokens', amt: { n: 1 }, to: self },
			{ k: 'flip', to: { r: 'weather' }, when: power(4) },
			{ k: 'remTok', what: 'tokens', amt: { all: true }, to: self, when: power(4) },
		]),
	}),
	// Haze Lilacs
	'04084A:test0': built('Add 1[harm] to this feature, soothe 1 fatigue, and gain 1 energy of any type.', [
		{ k: 'addTok', what: 'harm', amt: { n: 1 }, to: self },
		{ k: 'soothe', amt: { n: 1 } },
		{ k: 'energy', n: 1, gain: true },
	]),
	'04084A:sun': built('If there is [harm] on this feature: move your [ranger] to an active Deep Fog.', [{ k: 'rangerToken', to: { r: 'choose', f: { ...fogs, active: true } } }], { c: 'selfTok', what: 'harm', min: 1 }),
	// Icy Path
	'04086A:crest': built(
		'If your [ranger] is on this feature: return your [ranger] to your role unless you spend 1 FIT.',
		[
			{ k: 'rangerToken', to: { r: 'roleToken' }, when: { c: 'not', x: { c: 'energy', aspect: 'FIT' } } },
			{ k: 'either', a: [{ k: 'discardEnergy', aspect: 'FIT', n: 1 }], b: [{ k: 'rangerToken', to: { r: 'roleToken' } }], la: 'Spend 1 FIT: your Ranger token stays', lb: 'Return it to your role', when: { c: 'energy', aspect: 'FIT' } },
		],
		onIt,
	),
	// Deep Fog
	'04087A:crest': built('If your [ranger] is on this feature, it fatigues you.', [{ k: 'fatiguesYou', from: self }], onIt),
	// Cloud Generator
	'04088A:test0': built('Exhaust this feature and each Deep Fog in play.', [{ k: 'exhaust', to: self }, { k: 'exhaustAll', f: fogs }]),
	// Transdimensional Rift
	'04092A:test0': built('Look at random facedown cards attached to this feature equal to your effort and discard any number of them.', [{ k: 'studyRift' }]),
	'04092A:test1': built('Read [guide] 236.4.', [{ k: 'guide', entry: '236.4' }]),
	'04092A:ab0': built('', []),
	// Shimmering Eaves
	'04094A:ab0': built('', []),
	// Storm Regulator
	'04095A:test0': built('Either discard 1 power from this feature or exhaust a snow, funnel, mist, or electricity feature.', [
		{ k: 'either', a: [off(1)], b: [calmIt], la: 'Discard 1 power from this feature', lb: 'Exhaust a snow, funnel, mist or electricity feature', when: { c: 'and', all: [power(1), stormy] } },
		{ ...calmIt, when: { c: 'not', x: power(1) } },
		{ ...off(1), when: { c: 'not', x: stormy } },
	]),
	'04095A:ab0': built('', []),
	// Observation Deck
	'04096A:test0': built('Once per day, soothe fatigue equal to your effort.', [{ k: 'onceToday', steps: [{ k: 'soothe', amt: { effort: true } }] }]),
	// Snowtrodding Hare
	'04083A:test0': built('Add 1[progress] to this being for every 2 effort. Then you may move your [ranger] to a feature or to your role.', [
		{ k: 'addTok', what: 'progress', amt: { effort: true, mult: 1, per: 2 }, to: self },
		{
			k: 'pickOne',
			text: 'You may move your Ranger token:',
			from: [
				{ la: 'Move it to a feature', steps: [{ k: 'rangerToken', to: { r: 'choose', f: w('feature') } }], when: { c: 'exists', f: w('feature'), bind: false } },
				{ la: 'Move it to your role', on: 'role', steps: [{ k: 'rangerToken', to: { r: 'roleToken' } }] },
				{ la: 'Not now', steps: [] },
			],
		},
	]),
	// Viv Terra
	'04089A:test0': built('Return a card from your hand to your collection to choose a starting spirit that you meet the aspect requirement for and add it to your hand.', [{ k: 'swapCard', type: 'Being', any: true, trait: 'spirit', from: 'hand', to: 'hand' }]),
	'04089A:crest': built(
		"If there are 2 or more active predators, exhaust 1 of them. ⏩ Add [harm] to this being equal to that predator's presence.",
		[{ k: 'addTok', what: 'harm', amt: { presence: 'that' }, to: self }],
		{ c: 'exists', f: predators, atLeast: 2, bind: false },
		[{ k: 'exhaust', to: { r: 'choose', f: predators } }],
	),
	// Nimbus Spirit
	'04097A:sun': calmer,
	'04113A:sun': calmer,
	// Prismatic Elk (its Response: commit())
	'04098A:mountain': built(
		"If there is an active predator, exhaust it. ⏩ Add 3[harm] to that predator and [harm] to this being equal to that predator's presence.",
		[
			{ k: 'addTok', what: 'harm', amt: { n: 3 }, to: { r: 'that' } },
			{ k: 'addTok', what: 'harm', amt: { presence: 'that' }, to: self },
		],
		{ c: 'exists', f: predators, bind: true },
		[{ k: 'exhaust', to: { r: 'that' } }],
	),
	'04098A:crest': built(
		'If this being has any [harm] on it, or if your [ranger] is on it, exhaust it. ⏩ Suffer 1 injury.',
		[{ k: 'injury', amt: { n: 1 }, who: 'you' }],
		{ c: 'or', any: [{ c: 'selfTok', what: 'harm', min: 1 }, onIt] },
		[{ k: 'exhaust', to: self }],
	),
	'04098A:ab0': built('', []),
	// Remi Byrd
	'04099A:test0': built('Perform another test after this one. Commit additional effort to that test equal to your effort on this test.', [{ k: 'cooperate' }]),
	// Climbing Harness
	'04111A:test0': built('Choose an ascent. Then choose options equal to your effort: add 2[progress] to it, exhaust it if it is a feature, or move your [ranger] to it.', [{ k: 'climb' }]),
	// Aspect of the Elk
	'04114A:ab0': built('Ready the attached being or add 2[progress] to it.', [
		{ k: 'either', a: [{ k: 'ready', to: { r: 'host' } }], b: [{ k: 'addTok', what: 'progress', amt: { n: 2 }, to: { r: 'host' } }], la: 'Ready the attached being', lb: 'Add 2[progress] to it' },
	]),
	// Storm Brewing (localWeather() and afterMulligans() in engine.ts)
	'04104A:morning': built('', []),
	'04104B:morning': built('', []),
	// On the Line (its tests belong to Spiderline Stanchion: givesTest(), lineShut(); the first three only open the next one: commit())
	'04105B:test0': built('Spot, the test below it, can be performed.', []),
	'04105B:test1': built('Visualize, the test below it, can be performed.', []),
	'04105B:test2': built('Fire, the test below it, can be performed.', []),
	'04105B:test3': built('Read [guide] 1.228A.', [{ k: 'guide', entry: '1.228A' }]),
	// Ghost of a Chance (its test belongs to Nimbus Spirit: givesTest(), testExtras(); he can't be cleared: clearsBy())
	'04107A:test0': built('Move your [ranger] to this spirit.', [{ k: 'rangerToken', to: { r: 'target' } }]),
	'04107A:mountain': built('If your [ranger] is on Nimbus Spirit, move it to an active Deep Fog.', [{ k: 'rangerToken', to: { r: 'choose', f: { ...fogs, active: true } } }], { c: 'youOn', f: w('nimbus spirit') }),
	// Silence the Storm (its Response: removeInst(); its two objectives: missionGoals())
	'04107B:ab0': built('', []),
	'04107B:sun': built(
		'If there are no active snow, funnel, mist, or electricity features, search the path deck for the next one and put it into play.',
		[{ k: 'searchPath', f: w(...STORM_TRAITS.map((t) => `${t} feature`)), then: 'play' }],
		{ c: 'exists', f: { ...w(...STORM_TRAITS.map((t) => `${t} feature`)), active: true }, negate: true, bind: false },
	),
	'04107B:crest': built(
		'If Storm Regulator has 5 or more power: suffer 1 injury unless you spend 1 AWA.',
		[
			{ k: 'injury', amt: { n: 1 }, who: 'you', when: { c: 'not', x: { c: 'energy', aspect: 'AWA' } } },
			{ k: 'either', a: [{ k: 'discardEnergy', aspect: 'AWA', n: 1 }], b: [{ k: 'injury', amt: { n: 1 }, who: 'you' }], la: 'Spend 1 AWA', lb: 'Suffer 1 injury', when: { c: 'energy', aspect: 'AWA' } },
		],
		{ c: 'exists', f: { ...w('storm regulator'), hasTok: 5 }, bind: false },
	),
	// The Other Side (its test belongs to The Tenebrae: givesTest())
	'04108A:test0': built('Read [guide] 1.236.', [{ k: 'guide', entry: '1.236' }]),
	'04108A:mountain': built('Move The Tenebrae to the area with the most path cards.', [{ k: 'tenebraeTo', area: 'most' }], { c: 'exists', f: tenebrae, bind: false }),
	'04108A:crest': built(
		'If The Tenebrae is active, it fatigues you unless you spend 1 SPI. If it is inactive, suffer 1 fatigue.',
		[
			{
				k: 'either',
				a: [{ k: 'discardEnergy', aspect: 'SPI', n: 1 }],
				b: [{ k: 'fatiguesYou', from: { r: 'that' } }],
				la: 'Spend 1 SPI',
				lb: 'The Tenebrae fatigues you',
				when: { c: 'and', all: [{ c: 'thatIs', f: { active: true } }, { c: 'energy', aspect: 'SPI' }] },
			},
			{ k: 'fatiguesYou', from: { r: 'that' }, when: { c: 'and', all: [{ c: 'thatIs', f: { active: true } }, { c: 'not', x: { c: 'energy', aspect: 'SPI' } }] } },
			{ k: 'fatigue', amt: { n: 1 }, who: 'you', when: { c: 'not', x: { c: 'thatIs', f: { active: true } } } },
		],
		{ c: 'exists', f: tenebrae, bind: true },
	),
	// Crossing Over (The Tenebrae's persistent: keywords())
	'04108B:mountain': built('Move The Tenebrae to the area with Transdimensional Rift.', [{ k: 'tenebraeTo', area: 'rift' }], {
		c: 'and',
		all: [{ c: 'exists', f: tenebrae, bind: false }, { c: 'exists', f: w('transdimensional rift'), bind: false }],
	}),
	'04108B:refresh': built('Look at 3 random challenge cards attached to Transdimensional Rift. If all 3 have the same challenge icon, read [guide] 1.237.', [{ k: 'riftLook' }]),
	// True Colors (its test belongs to each shimmer: givesTest(); what a shimmer is: veiled())
	'04109A:test0': built('Set this shimmer aside.', [{ k: 'shimmer', act: 'aside' }]),
	'04109A:sun': built('If you are at a non-pivotal location, place the top card of your Ranger deck facedown within reach, as a shimmer.', [{ k: 'shimmer', act: 'place' }]),
	'04109A:crest': built('For each shimmer within reach, either draw it into your hand or suffer 1 fatigue.', [{ k: 'shimmer', act: 'catch' }]),
	// Extraspatial Veil
	'04115A:ab0': built('', []),
	'04115A:ab1': built('', []),
	// Snow-Capped Summit
	'04100A:test0': built('Once per day, add 2 tokens to or discard 2 tokens from the weather.', [
		{
			k: 'onceToday',
			steps: [
				{
					k: 'either',
					a: [{ k: 'addTok', what: 'tokens', amt: { n: 2 }, to: { r: 'weather' } }],
					b: [{ k: 'remTok', what: 'tokens', amt: { n: 2 }, to: { r: 'weather' } }],
					la: 'Add 2 tokens to the weather',
					lb: 'Discard 2 tokens from the weather',
				},
			],
		},
	]),
	// Remi's Treehouse
	'04101A:test0': built('Move your [ranger] to, or remove it from, this feature.', [
		{ k: 'effect', eff: { text: '', pre: [], steps: [{ k: 'rangerToken', to: { r: 'roleToken' } }], auto: true }, when: onIt },
		{ k: 'rangerToken', to: self, when: { c: 'not', x: onIt } },
	]),
	'04101A:ab0': built('', []),
	'04100A:clear': built('If all [ranger] are on a Spiderline Stanchion and you FIRED A NEW LINE: [guide] 244.1', [{ k: 'guide', entry: '244.1' }], {
		c: 'and',
		all: [{ c: 'allOn', f: w('spiderline stanchion') }, { c: 'happened', text: NEW_LINE }],
	}),
}
