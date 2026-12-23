// Legacy of the Ancestors missions (the Heart's and the Prototype's are still by hand), and the General cards they bring along.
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
} as const
const C = LOA_CARDS
/** Buried Survey Team: who has to be dug out. */
export const TEAM: string[] = [C.kal, C.quisi, C.harlan]
/** The Estian spirits' path cards, and their reward versions. */
export const ESTIANS: Record<string, string> = { '03316': '02227', '03337': '02211', '03322': '02219' }
/** Kobo's Swap Meet: the core rewards that can be on offer. */
export const SWAPPABLES = ['01211', '01223', '01213', '01212', '01229', '01206', '01201', '01227', '01218', '01228', '01204', '01208', '01219', '01210']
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
export const LOA_MISSION_BUILT: Record<string, () => Effect> = {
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
