// Legacy of the Ancestors missions, the Heart and the Prototype with their organs and emotions, and the General cards they bring along.
// Same idea as missions.ts: effects are steps here, `{k:'mission', act}` steps are carried out by missionStep() in engine.ts, and what
// a mission watches for (cards entering play, clearing, travel, the end of the day) is in missionsOnEnter / OnClear / OnArrive… there.
// Only entry numbers here, never the guide's text.
import type { Aspect } from '../data/data'
import type { Cond, Effect, MissionAct, StepWhen } from './dsl'

const eff = (text: string, steps: StepWhen[], cond?: Cond) => (): Effect => ({ text, ...(cond ? { cond } : {}), pre: [], steps: structuredClone(steps), auto: true })
const act = (text: string, a: MissionAct, cond?: Cond) => eff(text, [{ k: 'mission', act: a }], cond)
const self = { r: 'self' } as const
/** "… unless you discard 1 X energy" / "Either discard 1 X energy or …" */
export const unless = (aspect: Aspect, la: string, bad: StepWhen[], when?: Cond): StepWhen[] => {
	const both = (c: Cond): Cond => (when ? { c: 'and', all: [when, c] } : c)
	return [
		{ k: 'either', la: `Discard 1 ${aspect} energy`, lb: la, a: [{ k: 'energy', n: 1, aspect, gain: false }], b: bad, when: both({ c: 'energy', aspect }) },
		...bad.map((s): StepWhen => ({ ...s, when: both({ c: 'not', x: { c: 'energy', aspect } }) })),
	]
}

export const LOA_CARDS = {
	chimney: '03251',
	drenching: '03259',
	orlin: '03263',
	scuttler: '03264',
	cistern: '03265',
	rootway: '03269',
	ziggurats: '01398',
	market: '01386',
	knoll: '01395',
	silaro: '03309',
	quisi: '03311',
	harlan: '03312',
	kal: '03330',
	scuttlebus: '03314',
	nal: '01344',
	rubble: '03345',
	guardian: '03347',
	cloud: '03352',
	ziggurat: '03354',
	kobo: '01317',
	cage: '03258',
	verdant: '03257',
	heart: '03355',
	prototype: '03356',
	regulator: '03327',
	injector: '03328',
	capacitor: '03329',
	verdessian: '03326',
	leech: '03272',
	circuits: '03280',
} as const
const C = LOA_CARDS
/** Buried Survey Team: who has to be dug out. */
export const TEAM: string[] = [C.kal, C.quisi, C.harlan]
/** The Estian spirits' path cards, and their reward versions. */
export const ESTIANS: Record<string, string> = { '03316': '02227', '03337': '02211', '03322': '02219' }
/** Kobo's Swap Meet: the core rewards that can be on offer. */
export const SWAPPABLES = ['01211', '01223', '01213', '01212', '01229', '01206', '01201', '01227', '01218', '01228', '01204', '01208', '01219', '01210']
/** The Heart's Confusion, Anger, Sorrow and Fear. */
export const EMOTIONS = ['03348', '03349', '03350', '03351']
/** Crimson Guardian of the Arcology set: gone for good once the heart is saved. */
export const ARCOLOGY_GUARDIAN = '03340'
/** Rattling the Cage: the entry read this many days after receiving it. */
export const RATTLING: Record<number, string> = { 3: '196.1', 6: '196.2', 9: '196.3', 11: '196.4', 12: '196.5', 13: '196.6' }

/** '' = done by the engine where it happens. */
export const LOA_MISSION_REWRITE: Record<string, string> = {
	'03361B:startOfDay': '',
	'03377A:startOfDay': '',
	// the icons are for the card drawn after clearing a Shifting Rubble
	'03364A:sun': '',
	'03364A:mountain': '',
	'03364A:crest': '',
	'03364B:sun': '',
	'03364B:mountain': '',
	'03364B:crest': '',
}

const vault: Cond = { c: 'at', name: "Orlin's Vault" }
const hostReady: Cond = { c: 'hostIs', f: { ready: true } }
const escape = act('If there are fewer than 1 Shifting Rubble per Ranger in play, put another into play.', 'debris')
const cage = eff('The Heart enters play, Expanded side faceup. Then draw a path card.', [{ k: 'mission', act: 'theHeart' }, { k: 'drawPath', amt: { n: 1 } }])
const pulse = (n: number) => act(`Draw and attach 1 challenge card to this organ. If there are ${n} or more, it flips once all sun effects have resolved.`, 'pulse')
const spot = eff('Discard fractures from this mission equal to your effort.', [{ k: 'remTok', what: 'tokens', amt: { effort: true }, to: self }])
const shocked: Cond = { c: 'selfTok', what: 'tokens', min: 1, per: true }
const emotion = (id: string): Record<string, () => Effect> => ({
	[`${id}A:enters`]: act('Attach to The Heart.', 'grip'),
	[`${id}A:test0`]: act('Attach this emotion to a different organ.', 'settle'),
	[`${id}A:sun`]: act('Discard 1 power from the attached organ, or attach this emotion to The Heart.', 'flare'),
})
export const LOA_MISSION_BUILT: Record<string, () => Effect> = {
	// The Cage, the Heart, the Prototype
	'03258A:arrival0': cage,
	'03258B:arrival0': cage,
	'03355A:sun': pulse(3),
	'03355B:sun': pulse(3),
	'03355A:crest': () => ({
		text: 'Move 1 power from one machine to another. Then add 1 harm to this feature. ⏩ Spend 1 AWA or suffer 1 injury.',
		pre: [{ k: 'mission', act: 'movePower' }, { k: 'addTok', what: 'harm', amt: { n: 1 }, to: self }],
		steps: unless('AWA', 'Suffer 1 injury', [{ k: 'injury', amt: { n: 1 }, who: 'you' }]),
		auto: true,
	}),
	'03356A:sun': pulse(2),
	'03356B:sun': pulse(2),
	// Beat Regulator, Nutrient Injector, Vagus Capacitor
	'03327A:test0': act('Discard 1 challenge card attached to The Heart.', 'stimulate'),
	'03327A:sun': act('Powered [1]: If The Heart flips after this test, choose and resolve only 1 of the attached challenge cards when it does.', 'regulate', { c: 'powered', n: 1 }),
	'03328A:crest': act('Powered [1 per Ranger]: Discard 1 harm from The Heart. If you cannot, draw 1 challenge card and attach it to The Heart instead.', 'inject', { c: 'powered', n: 'rangers' }),
	'03329A:crest': eff(
		'If your Ranger token is on this feature, discard 1 power per Ranger from it or suffer 1 injury.',
		[
			{ k: 'either', la: 'Discard 1 power per Ranger from it', lb: 'Suffer 1 injury', a: [{ k: 'mission', act: 'discharge' }], b: [{ k: 'injury', amt: { n: 1 }, who: 'you' }], when: shocked },
			{ k: 'injury', amt: { n: 1 }, who: 'you', when: { c: 'not', x: shocked } },
		],
		{ c: 'tokenOnSelf' },
	),
	// The Heart's emotions
	...emotion('03348'),
	...emotion('03349'),
	...emotion('03350'),
	...emotion('03351'),
	'03350A:crest': act('If this emotion is attached to The Heart, discard 1 power from each card in play.', 'drain', { c: 'attachedTo', name: 'The Heart' }),
	// Overgrown, Jury Rigged
	'03369A:test0': act('Move 1 vine from the Prototype to an active flora.', 'untangle'),
	'03369A:sun': act('If a card within reach has 2 or more vines, suffer 1 fatigue.', 'snagged'),
	'03369B:test0': eff('Read entry 1.123.', [{ k: 'guide', entry: '1.123', why: 'Jury Rigged: you combine the components (the game completes the mission and records that you jury rigged a solution)' }, { k: 'mission', act: 'juryDone' }]),
	// Cardiac Therapy, Clear!, The Cage Crumbles
	'03370A:test0': eff('Read entry 1.126.', [{ k: 'guide', entry: '1.126', why: 'Cardiac Therapy: you revitalize the heart (the game asks what you choose and carries it out)' }, { k: 'mission', act: 'revived' }]),
	'03371A:test0': eff('Read entry 1.127.', [{ k: 'guide', entry: '1.127', why: 'Clear!: you deliver the final shock (the game asks what you choose and carries it out)' }, { k: 'mission', act: 'shocked' }]),
	'03370B:test0': spot,
	'03371B:test0': spot,
	// Kobo's Swap Meet
	'03360B:test0': act('Trade a card from your hand for one on offer that you meet the requirements for. Then a new card is flipped.', 'barter'),
	'03360B:sun': act('If there is no active predator, discard 1 random card on offer and flip a new one.', 'swapOut', { c: 'exists', f: { words: ['predator'], active: true }, negate: true, bind: false }),
	'03360B:mountain': act('Discard 1 random card on offer for each active human, and flip as many new ones.', 'swapOutEach'),
	// Search Below
	'03361A:sun': act('Move 1 trail token from a feature to another feature.', 'moveMark'),
	'03361A:mountain': act('Remove 1 trail token from a feature.', 'dropMark'),
	'03361A:crest': act('Scout 1 path card. If it is a being, put it into play.', 'lurk'),
	// Survey the Depths, Power Up
	'03362A:mountain': act('If this mission is attached to a feature that is not illuminated, suffer 1 fatigue.', 'dark'),
	'03362B:sun': act('Shuffle an Unstable Ziggurat from the path discard into the path deck.', 'zigUp'),
	'03362B:mountain': act('Move 1 power from the location to an Unstable Ziggurat.', 'zigDown'),
	// Unstable Ziggurat
	'03354A:test1': eff('Add power up to your effort to this structure.', [{ k: 'number', max: { effort: true }, min: 0, text: 'Add how much power to it?' }, { k: 'addTok', what: 'tokens', amt: { same: true }, to: self }]),
	'03354A:crest': act('If there is more than 2 power per Ranger on this structure and your Ranger token is on it, discard 1 power per Ranger and suffer 1 injury.', 'surge'),
	// Collapse!, Buried Survey Team
	'03363A:crest': eff('Either discard 1 FOC energy or suffer 1 fatigue.', unless('FOC', 'Suffer 1 fatigue', [{ k: 'fatigue', amt: { n: 1 }, who: 'you' }])),
	'03363B:test0': eff('Scout cards from the rescue deck equal to your effort (Shifting Rubble stays on top), then draw 1 card from it.', [{ k: 'mission', act: 'dig' }, { k: 'mission', act: 'digDraw' }]),
	'03363B:mountain': eff('Shuffle the rescue deck unless you discard 1 AWA energy.', unless('AWA', 'Shuffle the rescue deck', [{ k: 'mission', act: 'aftershock' }])),
	// Spore Specimens, Spore Cloud
	'03365A:test0': act('Move spores up to your effort from this card to the Spore Specimens mission.', 'collect'),
	'03365A:sun': act('If a card has more than 1 spore, distribute those spores to other active path cards as evenly as possible.', 'spread'),
	'03365A:mountain': act('Add 1 spore to each active path card with a spore.', 'bloom'),
	'03365B:test0': act('Attach a Spore Cloud to a non-human being or flora, and move spores equal to your effort from this mission to it.', 'distribute'),
	'03352A:sun': eff('Move the attached card and discard 1 spore from this Spore Cloud.', [{ k: 'move', to: { r: 'host' } }, { k: 'remTok', what: 'tokens', amt: { n: 1 }, to: self }], hostReady),
	'03352A:crest': () => ({
		text: 'If you have 3 or more fatigue, exhaust the attached card. ⏩ Suffer 1 injury and discard 1 spore from this Spore Cloud.',
		cond: { c: 'and', all: [{ c: 'youFatigue', min: 3 }, hostReady] },
		pre: [{ k: 'exhaust', to: { r: 'host' } }],
		steps: [{ k: 'injury', amt: { n: 1 }, who: 'you' }, { k: 'remTok', what: 'tokens', amt: { n: 1 }, to: self }],
		auto: true,
	}),
	// Artificial Adaptation, Assembly Required
	'03366A:test0': eff('Move adapters from this card to Artificial Adaptation equal to your effort. If your effort is 2 or more, a Crimson Guardian enters play.', [
		{ k: 'mission', act: 'extract' },
		{ k: 'searchSet', set: 'General', f: { words: ['crimson guardian'] }, then: 'play', n: 1, when: { c: 'effortAtLeast', n: 2 } },
	]),
	'03366A:mountain': act('If an active machine has both power and adapter tokens, discard 1 of each from it.', 'arc'),
	'03366B:test0': eff('Add 1 progress to this mission. If your effort was 3 or more, also discard 1 error.', [{ k: 'addTok', what: 'progress', amt: { n: 1 }, to: self }, { k: 'remTok', what: 'tokens', amt: { upTo: 1 }, to: self, when: { c: 'effortAtLeast', n: 3 } }]),
	'03366B:mountain': eff("If you are at Orlin's Vault, add 1 error to this card unless you discard 1 AWA energy.", unless('AWA', 'Add 1 error', [{ k: 'mission', act: 'error' }], vault)),
	// Spirit Council
	'03368B:sun': act('Add guidance tokens to Nal equal to the guidance tokens on beings within reach.', 'speak'),
	'03368B:mountain': act('Move a being within reach along the way and double its guidance tokens.', 'leadOn'),
	// Escape!
	'03372A:sun': escape,
	'03372B:sun': escape,
	// One Thousand Legs, Before the Mandibles
	'03374A:crest': act('If you are at an Artery, each Ranger suffers 1 fatigue unless you discard 1 camouflage. With 5 or more presence of camouflage, read entry 1.133 instead.', 'blind', { c: 'at', name: 'Artery' }),
	'03374B:mountain': act('Each Ranger whose token is on the attached being must discard 1 FOC energy or remove their token.', 'hold'),
	// Ghost in the Mycelia
	'03375B:sun': act('You may suffer 1 fatigue to move the voice token to another flora.', 'voiceMove'),
	'03375B:mountain': act('If the flora that has the voice token is ready, exhaust it.', 'voiceDim'),
	'03375B:crest': act('If the flora that has the voice token is exhausted, discard the token and flip this mission.', 'voiceLost'),
	// Reclaimers' Fate
	'03376B:mountain': act('If there is a reclaimer in play, exhaust a flora and add harm to that reclaimer equal to its presence.', 'reclaim'),
}
