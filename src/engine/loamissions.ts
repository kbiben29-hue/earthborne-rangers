// Legacy of the Ancestors missions: what they do while a day is played (tables; the engine carries them out next to the
// core missions: missionsOnEnter / OnClear / OnLeave, missionGoals, legacyStep() in engine.ts).
// The missions about the Heart and the Prototype (03367, 03369A, 03370, 03371) are in heart.ts. Kobo's Swap Meet is still by hand.
// Only entry numbers here, never the guide's text.
import type { Effect, StepWhen } from './dsl'

const eff = (text: string, ...steps: StepWhen[]) => (): Effect => ({ text, pre: [], steps, auto: true })
const self = { r: 'self' } as const

export const DRENCHING = '03259'
export const ORLIN = '03263'
export const SCUTTLER = '03264'
export const ZIGGURATS = '01398'
export const CISTERN = '03265'
export const ROOTWAY = '03269'
export const KNOLL = '01395'
export const RUBBLE = '03345'
export const GUARDIAN = '03347'
export const CLOUD = '03352'
export const ZIGGURAT = '03354'
export const SCUTTLEBUS = '03314'
export const ROOTS = '03294'
export const MAW = '03291'
export const LOCKED = '03344'
export const SINKHOLE = '01320'
/** Buried Survey Team: Kal Iver, Quisi Vos, Harlan Vos. */
export const TEAM = ['03330', '03311', '03312']
/** Survey the Depths; one of them ends up UNEXPLORED. */
export const DEPTHS = [DRENCHING, ORLIN, SCUTTLER]
/** The Estian spirits of the Spirit Council, and their reward cards. */
export const ESTIANS: Record<string, string> = { '03316': '02227', '03337': '02211', '03322': '02219' }

/** Card parts as steps (same keys as REWRITE). */
export const LEGACY_BUILT: Record<string, () => Effect> = {
	// Search Below
	'03361A:sun': eff('Move 1 trail token from a feature to another feature.', { k: 'mission', act: 'moveMark' }),
	'03361A:mountain': eff('Discard 1 trail token from a feature.', { k: 'mission', act: 'dropMark' }),
	'03361A:crest': eff('Scout 1 path card. If it is a being, put it into play.', { k: 'mission', act: 'lurk' }),
	// Survey the Depths
	'03362A:mountain': () => ({
		text: 'If this mission is attached to a feature that is not illuminated, suffer 1 fatigue.',
		cond: { c: 'and', all: [{ c: 'selfAttached' }, { c: 'lit', who: 'self', negate: true }] },
		pre: [],
		steps: [{ k: 'fatigue', amt: { n: 1 }, who: 'you' }],
		auto: true,
	}),
	// Power Up
	'03362B:sun': eff('Shuffle an Unstable Ziggurat from the path discard into the path deck.', { k: 'mission', act: 'rebuild' }),
	'03362B:mountain': eff('Move 1 power from the location to an Unstable Ziggurat.', { k: 'mission', act: 'surge' }),
	// Unstable Ziggurat (Redirect only with your token on it: offPerch() in engine.ts)
	'03354A:test1': eff('Add power up to your effort to this structure.', { k: 'addTok', what: 'tokens', amt: { effort: true }, to: self }),
	'03354A:crest': eff('If there is more than 2 power per Ranger here and your token is on it, discard 1 power per Ranger. ⏩ Suffer 1 injury.', { k: 'mission', act: 'overload' }),
	// Collapse! (the fatigue first: once the last FOC is spent, there is none left)
	'03363A:crest': eff(
		'Either discard 1 FOC energy or suffer 1 fatigue.',
		{ k: 'fatigue', amt: { n: 1 }, who: 'you', when: { c: 'not', x: { c: 'energy', aspect: 'FOC' } } },
		{ k: 'either', la: 'Discard 1 FOC energy', lb: 'Suffer 1 fatigue', a: [{ k: 'discardEnergy', aspect: 'FOC', n: 1, who: 'you' }], b: [{ k: 'fatigue', amt: { n: 1 }, who: 'you' }], when: { c: 'energy', aspect: 'FOC' } },
	),
	// Buried Survey Team
	'03363B:test0': eff('Scout cards from the rescue deck equal to your effort (Shifting Rubble goes on top), then draw 1 card from it.', { k: 'mission', act: 'dig' }, { k: 'mission', act: 'unearth' }),
	'03363B:mountain': eff('Shuffle the rescue deck unless you discard 1 AWA energy.', { k: 'mission', act: 'aftershock' }),
	// Spore Specimens
	'03365A:test0': eff('Move spores up to your effort from this card to the mission.', { k: 'mission', act: 'collect' }),
	'03365A:sun': eff('If a card has more than 1 spore, distribute them to the other active path cards as evenly as possible.', { k: 'mission', act: 'spread' }),
	'03365A:mountain': eff('Add 1 spore to each active path card with a spore.', { k: 'mission', act: 'bloom' }),
	'03365B:test0': eff('Attach a Spore Cloud to a non-human being or a flora, and move spores equal to your effort to it.', { k: 'mission', act: 'cloud' }),
	// Artificial Adaptation / Assembly Required
	'03366A:test0': eff('Move adapters equal to your effort to the mission. If your effort is 2 or more, a Crimson Guardian enters play.', { k: 'mission', act: 'collect' }, { k: 'mission', act: 'alarm', when: { c: 'effortAtLeast', n: 2 } }),
	'03366A:mountain': eff('If an active machine has both power and adapters, discard 1 of each from it.', { k: 'mission', act: 'arc' }),
	'03366B:test0': eff('Add 1 progress to this mission. If your effort was 3 or more, also discard 1 error.', { k: 'addTok', what: 'progress', amt: { n: 1 }, to: self }, { k: 'remTok', what: 'tokens', amt: { n: 1 }, to: self, when: { c: 'effortAtLeast', n: 3 } }),
	'03366B:mountain': eff('At Orlin’s Vault, add 1 error to this card unless you discard 1 AWA energy.', { k: 'mission', act: 'slip' }),
	// Spirit Council
	'03368B:sun': eff('Add guidance to Nal equal to the guidance on beings within reach.', { k: 'mission', act: 'counsel' }),
	'03368B:mountain': eff('If there is a being within reach, move it along the way and double its guidance.', { k: 'mission', act: 'lead' }),
	// Jury Rigged
	'03369B:test0': eff('Read entry 1.123.', { k: 'guide', entry: '1.123', pack: 'LoA', why: 'Jury Rigged: the device works (the game completes the mission and writes it on the tracker)' }, { k: 'mission', act: 'rigged' }),
	// One Thousand Legs / Before the Mandibles
	'03374A:crest': eff('At an Artery: with 5 or more presence of camouflage, the scuttlebus comes. Otherwise each Ranger suffers 1 fatigue unless you discard 1 camouflage.', { k: 'mission', act: 'lieInWait' }),
	'03374B:test0': eff('Move your Ranger token to the scuttlebus.', { k: 'rangerToken', to: { r: 'target' } }),
	'03374B:mountain': eff('Each Ranger whose token is on the scuttlebus discards 1 FOC energy or takes their token off.', { k: 'mission', act: 'holdOn' }),
	// Ghost in the Mycelia
	'03375B:sun': eff('You may suffer 1 fatigue to move the voice token to another flora.', { k: 'mission', act: 'chase' }),
	'03375B:mountain': eff('If the flora with the voice token is ready, exhaust it.', { k: 'mission', act: 'fade' }),
	'03375B:crest': eff('If the flora with the voice token is exhausted, the voice is lost and this mission flips.', { k: 'mission', act: 'lose' }),
	// Reclaimers' Fate
	'03376B:mountain': eff('If there is a reclaimer in play, exhaust a flora. ⏩ Add harm to that reclaimer equal to that flora’s presence.', { k: 'mission', act: 'strangle' }),
}
for (const side of ['A', 'B']) {
	LEGACY_BUILT[`03372${side}:sun`] = eff('If there are fewer Shifting Rubble in play than Rangers, 1 more enters play.', { k: 'mission', act: 'debris' })
}
/** Lines that only work at another moment (Breathe Easier's icons: after a Shifting Rubble clears). */
export const LEGACY_REWRITE: Record<string, string> = Object.fromEntries(['A', 'B'].flatMap((s) => ['sun', 'mountain', 'crest'].map((y) => [`03364${s}:${y}`, ''])))
/** The Spore Cloud's effects take the place of the attached card's own. */
export const CLOUD_EFFECTS: Partial<Record<'sun' | 'mountain' | 'crest', Effect>> = {
	sun: eff('Move this card and discard 1 spore from the attached Spore Cloud.', { k: 'move', to: self }, { k: 'mission', act: 'puff' })(),
	crest: eff('If you have 3 or more fatigue, exhaust this card. ⏩ Suffer 1 injury and discard 1 spore from the attached Spore Cloud.', { k: 'mission', act: 'choke' })(),
}

/** What the tokens on a mission (or on a card because of it) are called, where the card itself doesn't say. */
export const MISSION_TOKENS: Record<string, string> = { '03361A': 'trail', '03362A': 'survey', '03364A': 'cube', '03364B': 'cube', '03365A': 'spore', '03365B': 'spore', '03366A': 'adapter', '03366B': 'error', '03354A': 'power', '01398A': 'power', '03370B': 'fracture', '03371B': 'fracture', '04033B': 'pollen', '04032B': 'seal', '04031B': 'time' }

/** Rattling the Cage: the entry to read at the start of the day, by days since it was received. */
export const RATTLING: Record<number, string> = { 3: '196.1', 6: '196.2', 9: '196.3', 11: '196.4', 12: '196.5', 13: '196.6' }

/** The other side of these isn't written on the campaign tracker: the next day starts on side A again, with the same bubbles (Lost Letter then flips by itself; Supply Run and Tracking Destruction have to be done again). */
export const SAME_LINE = ['01428', '03368', '03374', '03375', '03376', '04031', '04032', '04034', '04035']
