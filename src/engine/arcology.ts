// Legacy of the Ancestors: card parts reworded, or built step by step, so the engine can run them (same meaning).
// Keyed like scripts.ts: `id+side:part`.
import type { Effect, StepWhen } from './dsl'

export const LOA_REWRITE: Record<string, string> = {
	// The Chimney
	'03251A:ab0': '',
	// Mycelial Conclave
	'03255A:sun': 'Either discard 1[harm] from an active flora, or discard 1[progress] from an active flora.',
	// Drenching Chamber, Carbonforged Maze, Inverted Forest: the engine does these during the test
	'03259A:ab0': '',
	'03267A:ab0': '',
	'03268A:ab0': '',
	// Cerulean Curtain
	'03262A:mountain': 'Exhaust a card within reach. Either exhaust your role, or suffer 1 fatigue.',
	// Silent Dormitories
	'03266A:sun': 'Either discard 2[progress] from a feature to soothe 1 fatigue, or suffer 1 fatigue to add 2[progress] to a feature.',
	// The Rootway
	'03269A:refresh': 'If there is no ready flora, search the path deck and discard for the next flora and put it into play.',
	// Talpid's Squeeze
	'03270A:mountain': 'If there are 1 or more debris on this location ⏩ Discard all [progress] from an active feature. If at least 2[progress] was discarded, discard 1 debris from this location.',
	'03270A:test0': 'Discard 1 debris from this location for every 2 effort.',
	// Overgrown Vestiges
	'03275A:mountain': 'If this feature is illuminated, add 1[progress] to this feature.',
	// Kinetic Transfer Pods (the travel panel offers its second path)
	'03276A:ab0': '',
	// Spindlescuttlers
	'03283A:sun': 'Add 3[harm] to the active feature with the highest presence. If that feature is a flora, add 2[progress] to this being.',
	// Glowing Mushroom
	'03299A:test0': 'Add 1[progress] to a flora. Move it.',
	'03300A:test0': 'Exhaust a flora for every 2 effort. Add 1[harm] to a flora.',
	// The Plinth, Pitch Black Passage: doubled when the progress is added
	'03305A:ab0': '',
	'03335A:ab0': '',
	// The Spiral Stairway
	'03306A:test0': 'Move your [ranger] to this feature.',
	// Quisi Vos, Rapscallion
	'03311A:sun': 'Either discard 1[progress] from this being, or discard 1 unique token from a machine, tech, or gear.',
	// New Growth
	'03321A:test0': 'Gain [FOC] energy equal to your effort. Add an equal number of [progress] to this flora.',
	// The Grovetender
	'03323A:test0': '[guide] 136.2. Add 2[progress] to the attached flora.',
	'03323A:test1': 'Attach this machine to a flora. Ready it.',
	// Vagus Capacitor
	'03329A:test0': 'Move your [ranger] to this feature. Add power to it equal to your effort.',
	// The Slumbering Foreman
	'03331A:mountain': 'Powered [3]: If there is an active feature ⏩ Either discard 1 power from this being, or add 1[harm] to this being.',
	// Elevated Passage (the travel panel offers the way up)
	'03341A:ab0': '',
	// The Heart's Anger
	'03349A:crest': 'If this emotion is attached to The Heart ⏩ Each Ranger suffers 2 fatigue.',
}

const built = (text: string, steps: StepWhen[], pre: StepWhen[] = []): (() => Effect) => () => ({ text, pre, steps, auto: true })
export const LOA_BUILT: Record<string, () => Effect> = {
	// Enveloping Silence / Reverberating Echo
	'03249A:sun': built('Each Ranger may discard 1 energy. If a Ranger does not, add echoes equal to your effort (min. 1) and flip this card.', [
		{
			k: 'either',
			la: 'Stay quiet: each Ranger discards 1 energy',
			lb: 'Someone makes a noise: add echoes equal to the effort (at least 1) and flip this card',
			a: [{ k: 'eachRanger', steps: [{ k: 'energy', n: 1, gain: false }] }],
			b: [{ k: 'addTok', what: 'tokens', amt: { effort: true, min: 1 }, to: { r: 'self' } }, { k: 'flip', to: { r: 'self' } }],
		},
	]),
	'03249B:test0': built('Discard echoes equal to your effort. If there are none left, flip this card.', [{ k: 'remTok', what: 'tokens', amt: { effort: true }, to: { r: 'self' } }, { k: 'flipIf', max: 0 }]),
	// Shimmering Runoff
	'03250B:sun': built('Move 1 feature or being and discard runoff equal to its presence (minimum 1). If there is none left, flip this card.', [
		{ k: 'move', to: { r: 'choose', f: { words: ['feature', 'being'] } } },
		{ k: 'remTok', what: 'tokens', amt: { presence: 'that', min: 1 }, to: { r: 'self' } },
		{ k: 'flipIf', max: 0 },
	]),
	// The Chimney (each search asks its own question)
	'03251A:arrival0': built('If you came from Spire, find The Spiral Stairway; otherwise, find The Plinth.', [
		{ k: 'searchPath', f: { words: ['the spiral stairway'] }, then: 'play', when: { c: 'from', name: 'Spire' } },
		{ k: 'searchPath', f: { words: ['the plinth'] }, then: 'play', when: { c: 'from', name: 'Spire', negate: true } },
	]),
	// Terminal Artery
	'03254A:refresh': built('Randomly choose 1 of the remaining cards from the Artery set and shuffle it into the path deck.', [{ k: 'restOfSet', set: 'Artery' }]),
	// Desert of Endless Night (its facedown cards: veiled() and lightUp() in engine.ts)
	'03261A:refresh': built('Flip 1 path card that is not illuminated facedown. It keeps any attachments.', [{ k: 'veil', dark: true }]),
	'03261A:arrival0': built('Draw 1 path card. It comes into play facedown along the way.', [{ k: 'drawPath', amt: { n: 1 }, faceDown: true }]),
	'03261A:arrival1': built('Draw 1 path card. It comes into play facedown along the way.', [{ k: 'drawPath', amt: { n: 1 }, faceDown: true }]),
	// Arboretum of Memory
	'03256A:test0': built('Trade a card from your hand for a starting moment or attachment you meet the requirement of. Your deck changes for good.', [{ k: 'swapCard', type: ['Moment', 'Attachment'], any: true, from: 'hand', to: 'hand' }]),
	// Cryptic Wayfinder
	'03307A:test0': built('Attach any 1 card from the Arcology set facedown to the location. After you travel, the lead Ranger draws it.', [{ k: 'waitCard', from: 'Arcology', draws: true }]),
	// Decrepit Station Platform
	'03313A:test0': built('Attach any 1 card from the Arcology or Artery set facedown to the location. It enters play after you travel.', [{ k: 'waitCard', from: ['Arcology', 'Artery'] }]),
	// Kinetic Transfer Pods
	'03276A:test0': built('Move your [ranger] to this feature, or remove it.', [{ k: 'either', la: 'Move my Ranger token here', lb: 'Take my Ranger token off', a: [{ k: 'rangerToken', to: { r: 'self' } }], b: [{ k: 'rangerToken', to: { r: 'roleToken' } }] }]),
	// Incendiary Lilies
	'03279A:test0': built('Add 1[harm] to this feature and either heal 1 injury from a Ranger or discard 2[harm] from a being.', [
		{ k: 'addTok', what: 'harm', amt: { n: 1 }, to: { r: 'self' } },
		{ k: 'either', la: 'Heal 1 injury from a Ranger', lb: 'Discard 2 harm from a being', a: [{ k: 'heal', amt: { n: 1 }, who: 'choose' }], b: [{ k: 'remTok', what: 'harm', amt: { n: 2 }, to: { r: 'choose', f: { words: ['being'], harm: 1 } } }] },
	]),
	// Vengeful Stalactites
	'03287A:clear': built("Each Ranger with less [AWA] energy than this feature's presence suffers 1 injury.", [{ k: 'eachRanger', steps: [{ k: 'injury', amt: { n: 1 }, when: { c: 'energyLess', aspect: 'AWA' } }] }]),
	// Heaped Detritus
	'03282A:clear': built('Shuffle a Scavenging Sawtooth into the path deck for each power on this feature.', [{ k: 'searchSet', set: 'Flooded Ruins', f: { words: ['scavenging sawtooth'] }, then: 'shuffle', perToken: true }]),
	// Shifting Rubble
	'03345A:mountain': () => ({
		text: "If this feature isn't attached, attach it to the path card with the highest presence. If you can't, suffer 1 injury.",
		cond: { c: 'selfAttached', negate: true },
		pre: [],
		steps: [
			{ k: 'attach', what: { r: 'self' }, to: { r: 'highest', f: { path: true, notSelf: true } }, when: { c: 'exists', f: { path: true, notSelf: true }, bind: false } },
			{ k: 'injury', amt: { n: 1 }, when: { c: 'selfAttached', negate: true } },
		],
		auto: true,
	}),
	// The Grovetender
	'03323A:enters': built('Attach to the flora with the highest presence (find the next flora if there is none). Either way, ready that flora.', [
		{ k: 'searchPath', f: { words: ['flora'] }, then: 'play', alsoDiscard: true, when: { c: 'exists', f: { words: ['flora'] }, negate: true, bind: false } },
		{ k: 'ready', to: { r: 'highest', f: { words: ['flora'] } } },
		{ k: 'attach', what: { r: 'self' }, to: { r: 'highest', f: { words: ['flora'] } } },
	]),
	// Gardener Spirit, Wanderer Spirit: the progress follows once the card they tended is discarded (heir: clearDone() in engine.ts)
	'03316A:test0': built("Add [progress] to a flora equal to your effort. If this clears it, its [progress] moves to this being when it's discarded.", [{ k: 'addTok', what: 'progress', amt: { effort: true }, to: { r: 'choose', f: { words: ['flora'] } } }, { k: 'heir' }]),
	'03337A:test0': built("Add [progress] to a ruin equal to your effort. If this clears it, its [progress] moves to this being when it's discarded.", [{ k: 'addTok', what: 'progress', amt: { effort: true }, to: { r: 'choose', f: { words: ['ruin'] } } }, { k: 'heir' }]),
	'03316A:mountain': built('Move this being to another area with a flora.', [
		{ k: 'chooseSome', f: { words: ['flora'], otherArea: true }, amt: { n: 1 }, min: 1 },
		{ k: 'move', to: { r: 'self' }, area: 'sameAsThat', when: { c: 'thatIs', f: {} } },
	]),
	'03337A:mountain': built('This being loses friendly until the end of the next turn.', [{ k: 'unfriendly', turns: 2 }]),
	// Kal Iver, Proficient Ranger
	'03330A:sun': built('Add 3[progress] to the feature with the most [progress]. If this clears it, add 1 edge to this being.', [
		{ k: 'addTok', what: 'progress', amt: { n: 3 }, to: { r: 'mostProgress', f: { words: ['feature'] } } },
		{ k: 'addTok', what: 'tokens', amt: { n: 1 }, to: { r: 'self' }, when: { c: 'thatClears' } },
	]),
	// Snarling Roots
	'03294A:mountain': built('Move all [progress] and [harm] from this feature to each other flora.', [
		{ k: 'remTok', what: 'progress', amt: { all: true }, to: { r: 'self' } },
		{ k: 'addTok', what: 'progress', amt: { same: true }, to: { r: 'each', f: { words: ['flora'], notSelf: true } } },
		{ k: 'remTok', what: 'harm', amt: { all: true }, to: { r: 'self' } },
		{ k: 'addTok', what: 'harm', amt: { same: true }, to: { r: 'each', f: { words: ['flora'], notSelf: true } } },
	]),
	// The passages
	'03342A:clear': built('The paths locked by a flooded passage are open.', [{ k: 'guide', entry: '156' }, { k: 'openPassage', passage: 'flooded' }]),
	'03343A:clear': built('The paths locked by an overgrown passage are open.', [{ k: 'guide', entry: '157' }, { k: 'openPassage', passage: 'overgrown' }]),
	'03344A:clear': built('The paths locked by a locked passage are open.', [{ k: 'guide', entry: '158' }, { k: 'openPassage', passage: 'locked' }]),
}
