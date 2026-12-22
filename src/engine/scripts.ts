// Card scripts: where the printed text is too unusual for the reader in dsl.ts, a card's
// effect is rewritten here in plain sentences the reader understands, with the same meaning.
// Keys: card id + side + part. Parts: sun, mountain, crest, test0, test0fail, clear, refresh,
// enters, arrival0…  A few effects that need special steps are built in code below.
import { effect, sentence, type Effect, type StepWhen } from './dsl'
import type { Aspect } from '../data/data'
import type { Parsed, Sym, TestDef } from './text'

export const REWRITE: Record<string, string> = {
	// Caustic Mulcher
	'01265A:crest': 'Add 1[harm] to each being attached to this being. Each Ranger with their [ranger] on this being suffers 1 injury.',
	'01265A:test0': 'Exhaust this being. Return your [ranger] to your role.',
	// Circling Irix
	'01268A:crest': 'If this being is within reach and you have 3 or more fatigue, exhaust it. [conditional] Suffer 1 injury.',
	// Shale Scree: failing Scramble resolves its mountain effect
	'01273A:test0fail': 'Move this card within reach. [conditional] It fatigues you. Move each being that is within reach to another area.',
	// Lutrinal Holt
	'01275A:test0': 'Add 1 lure to this card.',
	'01275A:mountain': 'Exhaust this feature. [conditional] Search the path deck and discard for a Romping Lutrinal and put it into play.',
	// Romping Lutrinal
	'01276A:mountain': "If there is an active predator other than a Romping Lutrinal, exhaust it. [conditional] Add [harm] to this being equal to that predator's presence.",
	// Carnivorous Naiad
	'01277A:sun': 'Discard 1 [AWA] energy or move your [ranger] to this feature.',
	// Fresh Blue Kelpweed
	'01278A:test0': 'Add 1[harm] to this feature. Heal 1 injury or remove 2[harm] from a being.',
	// Kleptic Raccoon
	'01282A:sun': 'Discard an equipped gear. [conditional] Add 1 loot to this being. If there are 2 or more loot on this being, shuffle it into the path deck.',
	// Puffercrawler
	'01285A:sun': 'If this being is attached, add 1[harm] to the being it is attached to. If this being is not attached, attach it to a being.',
	'01285A:crest': 'If this being is attached, suffer 1 injury. If this being is not attached, attach it to your role.',
	'01285A:test0fail': 'Attach it to your role.',
	// Rotting Dolewood
	'01287A:mountain': 'Add 1[harm] to this feature.',
	'01287A:clear': 'Discard each flora in play. Each Ranger suffers 2 fatigue.',
	// Dolewood Canopy
	'01288A:test0': 'Move your [ranger] to this feature or return your [ranger] to your role.',
	'01288A:sun': 'Return your [ranger] to your role or move your [ranger] to this feature.',
	// Strong Current / Rapids
	'01292A:sun': 'Move the card along the way with the highest presence within reach.',
	'01294A:mountain': 'Move the card along the way with the highest presence within reach.',
	'01294A:crest': 'If this feature is within reach, discard 2[progress] from this feature or suffer 1 injury.',
	// Overgrown Portage
	'01293A:test0': 'Move your [ranger] to this feature. Move a card within reach along the way.',
	// Fraying Rope Bridge
	'01300A:clear': 'Remove all [progress] from the location.',
	// Talus Cave
	'01301A:sun': 'If there is a Nycta Bats in play, add 1 bat to it.',
	// Intrepid Marmot
	'01303A:test0': 'Exhaust this being. Add 1[progress] to this being for every 2 effort. Add 2[progress] to a feature for every 2 effort.',
	// Fetid Bog
	'01304A:mountain': 'Exhaust your role or it fatigues you.',
	'01304A:refresh': 'Discard each facedown card attached to this feature.',
	// Overgrown Ruins / Reactor
	'01306A:clear': 'Draw 1 path card.',
	'01307A:clear': 'Draw 1 path card.',
	'01307A:crest': 'If your [ranger] is on a water feature, suffer 1 injury.',
	// Hungry Scrof
	'01311A:crest': 'If there is an active food, exhaust this being. [conditional] Suffer 1 injury.',
	// Mourning Root
	'01312A:test0': 'Add 1[harm] to this feature. Suffer 1 fatigue. Choose a Ranger. That Ranger soothes 3 fatigue.',
	// Quisi Vos, Rascal
	'01316A:sun': 'Remove 1[progress] from a path card.',
	// Ranger Cache
	'01319A:test0': 'Move your [ranger] to this feature.',
	'01319A:test0fail': 'Move your [ranger] to this feature.',
	// Arcology Sinkhole
	'01320A:mountain': 'Remove 1[progress] from a feature or it fatigues you.',
	'01320A:clear': '[guide] 78',
	// Ol' Bloody Clicker
	'01328A:sun': 'Add 3[harm] to the active feature with the lowest presence.',
	// Cerberusian Cyclone
	'01329A:test0': 'Remove 1 strength from this card for every 2 effort. If there are no strength on this card, discard this.',
	'01329A:mountain': 'Move this feature.',
	'01329A:crest': 'Move a card.',
	// Dancer's Round
	'01331A:clear': 'Remove all [progress] from each human.',
	// Reclaimer Seeker / Polyp / Grub
	'01332A:mountain': 'Add 1 mucus to the location. If there are 3 or more mucus on the location, search the General set for a Reclaimer Polyp and put it into play.',
	'01333A:clear': 'Search the General set for 2 Reclaimer Grub and put them into play.',
	'01334A:sun': 'Add 1 growth to this card. If there are 3 or more growth on this card, discard this. If there are 3 or more growth on this card, search the General set for a Reclaimer Seeker and put it into play.',
	// Ball Lightning
	'01337A:clear': 'If this feature is within reach of a Ranger, that Ranger suffers 2 injuries.',
	// Ar Tel / Seilo Griss / Jaris
	'01347A:test0': 'Exhaust this being. If there is a water card in play, soothe 2 fatigue.',
	'01355A:test0': 'Add 1[progress] to this being for every 2 effort.',
	'01365A:sun': 'If there is an exhausted predator, ready it.',
	// Weather
	'01373A:mountain': 'If this test added [progress], add 1[progress] to the card that received it.',
	'01374B:refresh': 'Add 2 rain to this card. If there are 4 or more rain on this card, move all prey along the way. If there are 4 or more rain on this card, each ranger exhausts their role. If there are 4 or more rain on this card, flip this card.',
	'01375A:sun': 'Add 2 wind to this card.',
	'01375A:arrival0': 'Search the General set for a Cerberusian Cyclone and shuffle it into the path deck.',
	// Ancestor's Grove
	'01384A:sun': '',
	// Locations
	'01388A:test0': 'Move your [ranger] to this location.',
	'01398A:test0': 'Move your [ranger] to this location.',
	'01392B:arrival0': 'Draw 1 path card.',
	'01392B:arrival1': 'Draw 1 path card.',
	'01395A:crest': 'Scout 1 challenge card.',
	'01404A:crest': 'Remove 1 strut from the location. If there are no strut on the location, each ranger suffers 1 injury.',
	'01405A:mountain': 'Add 1 toxin to the location.',
	'01407A:mountain': 'Remove 1[progress] from a path card.',
	'01409A:test0': 'Remove 1 water from the location for every 1 effort.',
	'01410A:mountain': '',
	'01410B:arrival0': 'Draw 1 path card.',
	'01410B:arrival1': 'Draw 1 path card.',

	// Hydrolens Goggles
	'01040A:test0': 'Scout path cards equal to your effort. Draw 1 path card.',
	// Dolewood Canoe
	'01213A:test0': 'Move your [ranger] to this feature or return your [ranger] to your role.',
	// Orlin Thumper
	'01071A:test0': 'Add 1[harm] to a being. Exhaust it.',

	// ---------------- Stewards of the Valley (Ranger cards)
	// Grell's Secret Map
	'03002A:ab0': 'Add 1 hunch to this card. Add 1[progress] to the location.',
	// Personal Travelogue ("an equal number": the fatigue suffered)
	'03020A:ab0': 'Add stories equal to your effort to this card.',
	'03020A:test0': 'If there are 4 or more stories on this card, shuffle up to 2 cards from your fatigue stack into your deck. Discard all stories from this card.',
	// Nut rolled Honey Loaf
	'03021A:ab0': "If it is a Ranger's turn, add 2[progress] to that being. If it is not a Ranger's turn, add 1[progress] to that being.",
	// Power Cell Recycler
	'03025A:ab0': 'Remove 2 tokens from one of your equipped tech to add 1 token to a tech.',
	// Remote Sentinels
	'03026A:ab0': 'Move a being, treating it as if it does not have ambush. If it is within reach, add 1[progress] to it.',
	// Anchorite of Stone
	'03032A:ab0': 'Add 1 token to a conduit or ready a conduit.',
	// Visions of the Floating Tower ("an equal number": tokens discarded)
	'03036A:ab0': 'Soothe fatigue equal to your effort.',
	// Spirit of the Silverfin
	'03055A:ab0': 'Discard 3[progress] from this spirit to prevent that fatigue or injury.',
	// Heart Harmonizer
	'03053A:ab1': 'Spend 2[progress] from a spirit within reach to prevent it.',
	// Wonders of the Valley ("equal to the number of fatigue suffered plus 1")
	'03059A:ab0': 'Add [progress] to the attached card equal to your effort. Add 1[progress] to the attached card.',
	// The Buck and the Wolhund
	'03060A:play': 'Add 1[harm] to a prey. Exhaust a predator. Add 3[harm] to it.',
	// Book of Great Deeds: Recount
	'03063A:test0': 'Shuffle the top card of your fatigue stack into your deck. Add 2[progress] to each human within reach.',

	// ---------------------------------------------------------------- Legacy of the Ancestors
	// Enveloping Silence / Reverberating Echo
	'03249B:test0': 'Discard tokens equal to your effort from this card. If there are no echoes on this card, flip this card.',
	// Glitterain / Shimmering Runoff
	'03250B:sun': 'Move a feature or being. Discard tokens equal to its presence from this card (minimum 1). If there are no runoff on this card, flip this card.',
	// The Chimney: Arrival Setup (and the entry for the card it brings out)
	'03251A:arrival0': 'If you traveled to this location from Spire, search the path deck for The Spiral Stairway and put it into play. If you traveled to this location from Spire, read [guide] 121. If you did not travel to this location from Spire, search the path deck for The Plinth and put it into play. If you did not travel to this location from Spire, read [guide] 120.',
	'03251B:arrival0': 'If you traveled to this location from Spire, search the path deck for The Spiral Stairway and put it into play. If you traveled to this location from Spire, read [guide] 121. If you did not travel to this location from Spire, search the path deck for The Plinth and put it into play. If you did not travel to this location from Spire, read [guide] 120.',
	// Severed Artery / Branching Artery
	'03252A:sun': 'If within reach is not illuminated ⏩ Discard 1[progress] from an active feature.',
	'03252B:sun': 'If within reach is not illuminated ⏩ Discard 1[progress] from an active feature.',
	'03253A:sun': 'If along the way is not illuminated ⏩ If the location has fewer than 2[progress], suffer 1 fatigue. If the location has 2 or more [progress], discard 2[progress] from the location.',
	'03253B:sun': 'If along the way is not illuminated ⏩ If the location has fewer than 2[progress], suffer 1 fatigue. If the location has 2 or more [progress], discard 2[progress] from the location.',
	// Terminal Artery
	'03254A:refresh': 'Shuffle 1 random set aside card from the Artery set into the path deck.',
	'03254B:refresh': 'Shuffle 1 random set aside card from the Artery set into the path deck.',
	// Mycelial Conclave
	'03255A:sun': 'Discard 1[harm] from an active flora or discard 1[progress] from an active flora.',
	'03255B:sun': 'Discard 1[harm] from an active flora or discard 1[progress] from an active flora.',
	// Cerulean Curtain
	'03262A:mountain': 'Exhaust a card within reach. Exhaust your role or suffer 1 fatigue.',
	'03262B:mountain': 'Exhaust a card within reach. Exhaust your role or suffer 1 fatigue.',
	// Orlin's Vault
	'03263A:test0': 'Add 1 token to one of your equipped tech for every 2 effort.',
	'03263B:test0': 'Add 1 token to one of your equipped tech for every 2 effort.',
	// Scuttler Network
	'03264A:mountain': 'If within reach is not illuminated and there is no active Juvenile Spindlescuttler ⏩ Search the Cave System set for a Juvenile Spindlescuttler and put it into play.',
	'03264B:mountain': 'If within reach is not illuminated and there is no active Juvenile Spindlescuttler ⏩ Search the Cave System set for a Juvenile Spindlescuttler and put it into play.',
	// Silent Dormitories
	'03266A:sun': 'Either discard 2[progress] from a feature to soothe 1 fatigue, or suffer 1 fatigue to add 2[progress] to a feature.',
	'03266B:sun': 'Either discard 2[progress] from a feature to soothe 1 fatigue, or suffer 1 fatigue to add 2[progress] to a feature.',
	// The Rootway
	'03269A:refresh': 'If there is no ready flora, search the path deck and discard for the next flora and put it into play.',
	'03269B:refresh': 'If there is no ready flora, search the path deck and discard for the next flora and put it into play.',
	// Talpid's Squeeze
	'03270A:mountain': 'If there are 1 or more debris on the location ⏩ Discard all [progress] from an active feature. If 2 or more [progress] were discarded, discard 1 debris from the location.',
	'03270B:mountain': 'If there are 1 or more debris on the location ⏩ Discard all [progress] from an active feature. If 2 or more [progress] were discarded, discard 1 debris from the location.',
	// Capacitive Leech
	'03272A:mountain': "If there is an active predator, exhaust it ⏩ Add 2[harm] to it. Add [harm] to this being equal to that predator's presence.",
	// Humming Circuits / Sparking Circuits: Redirect
	'03274A:test0': 'Discard tokens up to your effort from this feature. Add an equal number of tokens to a machine or tech.',
	'03280A:test0': 'Discard tokens up to your effort from this feature. Add an equal number of tokens to a machine or tech.',
	// Incendiary Lilies
	'03279A:test0': 'Add 1[harm] to this feature. Heal 1 injury or discard 2[harm] from a being.',
	// Ivory Flowers
	'03293A:test0': 'Add 1[progress] to this feature. Exhaust each flora within reach.',
	// The Spiral Stairway (the lower difficulty when illuminated is in the engine)
	'03306A:test0': 'Move your [ranger] to this feature.',
	// Vagus Capacitor
	'03329A:test0': 'Move your [ranger] to this feature. Add tokens equal to your effort to this feature.',
	// Crimson Guardian
	'03340A:sun': 'If this being has 1 or more [harm] ⏩ Discard all [harm] from it. Discard 1 power from it.',
	'03347A:sun': 'If this being has 1 or more [harm] ⏩ Discard all [harm] from it. Discard 1 power from it.',
	// Unstable Ziggurat: Redirect
	'03354A:test1': 'Add tokens equal to your effort to this structure.',
}

/** Challenge effects built from steps (keyed id+side:icon). */
const BUILT_SYM: Record<string, () => Effect> = {
	// Caustic Mulcher: "If there is another active being, exhaust it and attach it to this biomeld. If not, move your [ranger] to this biomeld."
	'01265A:sun': () => ({
		text: 'If there is another active being, exhaust it and attach it to this biomeld. If not, move your [ranger] to this biomeld.',
		pre: [],
		steps: [
			{ k: 'rangerToken', to: { r: 'self' }, when: { c: 'exists', f: { words: ['being'], active: true, notSelf: true }, negate: true, bind: false } },
			{ k: 'exhaust', to: { r: 'choose', f: { words: ['being'], active: true, notSelf: true } } },
			{ k: 'attach', what: { r: 'that' }, to: { r: 'self' } },
		],
		auto: true,
	}),
	// Enveloping Silence: "Each Ranger may discard 1 energy to stay quiet. If a Ranger does not, add echoes equal to your effort (min. 1) and flip this card."
	'03249A:sun': () => ({
		text: 'Each Ranger may discard 1 energy to stay quiet. If a Ranger does not, add echoes equal to your effort (min. 1) and flip this card.',
		pre: [],
		steps: [
			{
				k: 'either',
				a: [{ k: 'discardEnergy', n: 1, who: 'each' }],
				b: [
					{ k: 'addTok', what: 'tokens', amt: { atLeast: 1, of: { effort: true } }, to: { r: 'self' } },
					{ k: 'flip', to: { r: 'self' } },
				],
				la: 'Every Ranger discards 1 energy to stay quiet',
				lb: 'Not everyone stays quiet: add echoes equal to your effort (at least 1) and flip the weather',
			},
		],
		auto: true,
	}),
	// Shifting Rubble: "If this feature isn't attached, it collapses. ⏩ Attach this feature to the path card with the highest presence. If you can't, suffer 1 injury."
	'03345A:mountain': () => ({
		text: "If this feature isn't attached, it collapses: attach it to the path card with the highest presence (if you can't, suffer 1 injury).",
		cond: { c: 'selfAttached', negate: true },
		pre: [],
		steps: [
			{ k: 'attach', what: { r: 'self' }, to: { r: 'highest', f: { path: true, notSelf: true } }, when: { c: 'exists', f: { path: true, notSelf: true }, bind: false } },
			{ k: 'injury', amt: { n: 1 }, when: { c: 'exists', f: { path: true, notSelf: true }, negate: true, bind: false } },
		],
		auto: true,
	}),
}

const sootheByEnergy = (a: Aspect): Effect => ({ text: `Choose a Ranger. That Ranger soothes fatigue equal to the number of [${a}] in their energy pool.`, pre: [], steps: [{ k: 'soothe', amt: { energy: a }, who: 'choose' }], auto: true })
/** Effects built from steps, where even a rewrite can't say it. */
const BUILT: Record<string, () => Effect> = {
	// Lambance Rig: "Choose a path card. That card gains illumination until the end of the turn."
	'02201A:ab0': () => ({ text: 'Choose a path card. That card gains illumination until the end of the turn.', pre: [], steps: [{ k: 'glowUntil', to: { r: 'choose', f: { path: true } } }], auto: true }),
	// Portable Generator: "The attached feature gains illumination until the end of the turn. Then, if it's a machine, add 1 unique token to it."
	'02210A:ab0': () => ({
		text: "The attached feature gains illumination until the end of the turn. Then, if it's a machine, add 1 token to it.",
		pre: [],
		steps: [
			{ k: 'glowUntil', to: { r: 'host' } },
			{ k: 'addTok', what: 'tokens', amt: { n: 1 }, to: { r: 'host' }, when: { c: 'hostIs', f: { words: ['machine'] } } },
		],
		auto: true,
	}),
	// The Full Understory: "Scout X path cards. X is equal to twice the number of flora in play. If there are no flora in play, search the path deck for the next flora and put it into play."
	'03013A:play': () => ({
		text: 'Scout twice the number of flora in play; if there are none, find the next flora in the path deck.',
		pre: [],
		steps: [
			{ k: 'searchPath', f: { words: ['flora'] }, then: 'play', when: { c: 'exists', f: { words: ['flora'] }, negate: true, bind: false } },
			{ k: 'scoutPath', amt: { count: { words: ['flora'] }, mult: 2 } },
		],
		auto: true,
	}),
	// Piercing Whistle
	'03009A:play': () => ({
		text: 'Search your deck for a being and add it to your hand. You may discard another being from your hand to play it for free.',
		pre: [],
		steps: [
			{ k: 'searchDeck', f: { words: ['being'] } },
			{ k: 'either', a: [{ k: 'handToFatigue', to: 'discard' }, { k: 'playFound', discount: 99, skipLast: 1 }], b: [], la: 'Discard another being from your hand to play it for free', lb: 'Keep it in hand' },
		],
		auto: true,
	}),
	// Gregarious Inventor (the Ranger who exhausts it searches)
	'03022A:ab0': () => ({ text: 'Search your deck for a gear and play it (paying its cost).', pre: [], steps: [{ k: 'searchDeck', f: { words: ['gear'] } }, { k: 'playFound', discount: 0 }], auto: true }),
	// Call Upon the Spirits
	'03041A:play': () => ({
		text: 'Search your deck for a spirit and add it to your hand. If spiritspeaking, you may play it for 1 less; otherwise you may exhaust your role to spiritspeak.',
		pre: [],
		steps: [
			{ k: 'searchDeck', f: { words: ['spirit'] } },
			{ k: 'either', a: [{ k: 'playFound', discount: 1 }], b: [], la: 'Play that spirit now (1 less)', lb: 'Keep it in hand', when: { c: 'spiritspeaking' } },
			{ k: 'either', a: [{ k: 'spiritspeak' }], b: [], la: 'Exhaust your role to spiritspeak', lb: 'Not now', when: { c: 'spiritspeaking', negate: true } },
		],
		auto: true,
	}),
	// The Tireless Artisan: "they soothe 2 fatigue. If that Ranger has 5 or more fatigue, they soothe 4 fatigue instead."
	'03065A:ab0': () => ({
		text: 'They soothe 2 fatigue (4 if they have 5 or more fatigue).',
		pre: [],
		steps: [
			{ k: 'soothe', amt: { n: 2 }, when: { c: 'not', x: { c: 'youFatigue', min: 5 } } },
			{ k: 'soothe', amt: { n: 4 }, when: { c: 'youFatigue', min: 5 } },
		],
		auto: true,
	}),
	// Trail Mix, Philosopher's Honey, Quisi's Favorite Snack
	'01004A:ab0': () => sootheByEnergy('FIT'),
	'01227A:ab0': () => sootheByEnergy('FOC'),
	'01228A:ab0': () => sootheByEnergy('SPI'),
	// One Eye Open
	'01019A:ab0': () => ({ text: 'Exhaust up to one being for each [AWA] in your energy pool.', pre: [], steps: [{ k: 'exhaustUpTo', aspect: 'AWA' }], auto: true }),
	// Loose-Leaf Tea Kit
	'01034A:ab1': () => ({ text: 'Choose a Ranger. That Ranger gains 1 energy of any type.', pre: [], steps: [{ k: 'energy', n: 1, gain: true, who: 'choose' }], auto: true }),
	// Field Journal
	'01046A:ab0': () => ({ text: 'Add entries equal to the number of [FOC] in your energy pool.', pre: [], steps: [{ k: 'addTok', what: 'tokens', amt: { energy: 'FOC' }, to: { r: 'self' } }], auto: true }),
	// Infusion Canteen
	'01059A:ab0': () => ({ text: 'Gain 1 energy matching the chosen aspect.', pre: [], steps: [{ k: 'energy', n: 1, gain: true, chosen: true }], auto: true }),
	// Guardian
	'01065A:ab0': () => ({ text: "Reduce a being's presence to 0 until the end of the turn.", pre: [], steps: [{ k: 'zeroPresence', to: { r: 'choose', f: { words: ['being'] } } }], auto: true }),
	// Pokodo the Ferret
	'01077A:ab0': () => ({
		text: 'Discard 1[progress] from this being to add 1 token to an aid card and 2[progress] to another being.',
		pre: [{ k: 'remTok', what: 'progress', amt: { n: 1 }, to: { r: 'self' } }],
		steps: [
			{ k: 'addTok', what: 'tokens', amt: { n: 1 }, to: { r: 'choose', f: { trait: 'aid', tokened: true } } },
			{ k: 'addTok', what: 'progress', amt: { n: 2 }, to: { r: 'choose', f: { words: ['being'], notSelf: true } } },
		],
		auto: true,
	}),
	// A Dear Friend
	'01078A:ab0': () => ({ text: 'Move the [progress] from it to any number of other beings, divided as you choose.', pre: [], steps: [{ k: 'spread' }], auto: true }),
	// Prodigy of the Floating Tower
	'01080A:ab0': () => ({ text: 'Choose a manifestation in your discard and add it to your hand.', pre: [], steps: [{ k: 'discardTo', f: { words: ['manifestation'] }, to: 'hand', pick: true }], auto: true }),
	// The conduits: "Exhaust (use X tokens): …"
	'01083A:ab1': () => ({ text: 'Scout X path cards.', pre: [{ k: 'useX' }], steps: [{ k: 'scoutPath', amt: { same: true } }], auto: true }),
	'01086A:ab1': () => ({ text: 'Add X[progress] to a trail.', pre: [{ k: 'useX' }], steps: [{ k: 'addTok', what: 'progress', amt: { same: true }, to: { r: 'choose', f: { words: ['trail'], loc: true } } }], auto: true }),
	'01089A:ab1': () => ({ text: 'Scout X Ranger cards.', pre: [{ k: 'useX' }], steps: [{ k: 'scoutRanger', amt: { same: true } }], auto: true }),
	'01092A:ab1': () => ({ text: 'Add X[progress] to a being.', pre: [{ k: 'useX' }], steps: [{ k: 'addTok', what: 'progress', amt: { same: true }, to: { r: 'choose', f: { words: ['being'] } } }], auto: true }),
	// Kinetic Glass Sculpture
	'01206A:ab0': () => ({ text: 'Exhaust and move a being.', pre: [], steps: [{ k: 'exhaust', to: { r: 'choose', f: { words: ['being'] } } }, { k: 'move', to: { r: 'that' } }], auto: true }),
	// Biosign Sensor
	'01222A:ab0': () => ({ text: 'Scout path cards equal to the number of beings in play.', pre: [], steps: [{ k: 'scoutPath', amt: { count: { words: ['being'] }, mult: 1 } }], auto: true }),
	// Functional Replica
	'01013A:ab0': () => ({ text: "Choose a Ranger's equipped gear and resolve its effect.", pre: [], steps: [{ k: 'replicate' }], auto: true }),
	// Moment of Desperation (a weapon: it can't affect a friendly being)
	'01015A:play': () => ({
		text: 'Discard one of your equipped gear to add [harm] to a being equal to the number of tokens on it.',
		pre: [{ k: 'discardGear' }],
		steps: [{ k: 'addTok', what: 'harm', amt: { same: true }, to: { r: 'choose', f: { words: ['being'], notFriendly: true } } }],
		auto: true,
	}),
	// Nature's Abundance
	'01035A:play': () => ({
		text: 'Each Ranger may add 1[harm] to a flora to soothe 1 fatigue and gain 1 energy of any type.',
		pre: [],
		steps: [
			{
				k: 'eachRanger',
				steps: [
					{
						k: 'either',
						a: [
							{ k: 'addTok', what: 'harm', amt: { n: 1 }, to: { r: 'choose', f: { words: ['flora'], room: true } } },
							{ k: 'soothe', amt: { n: 1 } },
							{ k: 'energy', n: 1, gain: true },
						],
						b: [],
						la: 'Add 1 harm to a flora: soothe 1 fatigue and gain 1 energy',
						lb: 'No thanks',
						when: { c: 'exists', f: { words: ['flora'], room: true }, bind: false },
					},
				],
			},
		],
		auto: true,
	}),
	// Afforded by Nature (a weapon)
	'01044A:play': () => ({
		text: 'Discard any number of [progress] from a trail to add an equal number of [harm] to a being.',
		pre: [{ k: 'takeAny', what: 'progress', f: { words: ['trail'], prog: 1, loc: true } }],
		steps: [{ k: 'addTok', what: 'harm', amt: { same: true }, to: { r: 'choose', f: { words: ['being'], notFriendly: true } } }],
		auto: true,
	}),
	// ---------------- core cards, third batch
	// Paths We've Roamed Before
	'01002A:play': () => ({ text: "Choose up to 4 moments or attributes from any Rangers' discards and place them on top of their fatigue stacks.", pre: [], steps: [{ k: 'stackDiscards', n: 4, types: ['Moment', 'Attribute'], not: '01002' }], auto: true }),
	// Meditation Pillow
	'01009A:test0': () => ({ text: 'Shuffle cards from your fatigue stack into your Ranger deck equal to your effort.', pre: [], steps: [{ k: 'fatigueToDeck', n: 0, effort: true }], auto: true }),
	// The Right Tool
	'01010A:play': () => ({ text: 'A Ranger may discard one of their equipped gear to search their deck for a gear and equip it for free.', pre: [], steps: [{ k: 'asRanger', need: 'gear', steps: [{ k: 'swapGear' }] }], auto: true }),
	// The Mother of Invention
	'01014A:play': () => ({ text: "Choose an attachment in a Ranger's discard. That Ranger may play it as if it were in their hand.", pre: [], steps: [{ k: 'asRanger', need: 'attachment', steps: [{ k: 'playAttachment' }] }], auto: true }),
	// A Gentle Nudge
	'01021A:play': () => ({
		text: 'Each Ranger may move a being within reach of them and add 1[progress] to it.',
		pre: [],
		steps: [{ k: 'eachRanger', steps: [{ k: 'move', to: { r: 'choose', f: { words: ['being'], myReach: true }, opt: true } }, { k: 'addTok', what: 'progress', amt: { n: 1 }, to: { r: 'that' } }] }],
		auto: true,
	}),
	// A Deeper Understanding
	'01024A:play': () => ({ text: 'Move [progress] from a being to other cards in play, up to 1 on each.', pre: [{ k: 'spreadOne' }], steps: [], auto: true }),
	// Healing Touch
	'01025A:play': () => ({
		text: 'Choose one: discard 1[harm] from a being to add 3[progress] to it, or heal 1 injury from a Ranger.',
		pre: [],
		steps: [
			{
				k: 'either',
				a: [{ k: 'remTok', what: 'harm', amt: { n: 1 }, to: { r: 'choose', f: { words: ['being'], harm: 1 } } }, { k: 'addTok', what: 'progress', amt: { n: 3 }, to: { r: 'that' } }],
				b: [{ k: 'heal', amt: { n: 1 }, who: 'choose' }],
				la: 'Discard 1[harm] from a being to add 3[progress] to it',
				lb: 'Heal 1 injury from a Ranger',
				aIf: { c: 'exists', f: { words: ['being'], harm: 1 }, bind: false },
				bIf: { c: 'injured' },
			},
		],
		auto: true,
	}),
	// Carbonforged Trowel: Tend
	'01032A:test0': () => ({
		text: 'Add or remove [harm] from a flora equal to your effort.',
		pre: [],
		steps: [{ k: 'either', a: [{ k: 'addTok', what: 'harm', amt: { effort: true }, to: { r: 'target' } }], b: [{ k: 'remTok', what: 'harm', amt: { effort: true }, to: { r: 'target' } }], la: 'Add [harm]', lb: 'Remove [harm]', bIf: { c: 'targetIs', f: { harm: 1 } } }],
		auto: true,
	}),
	// Share in the Valley's Secrets
	'01041A:play': () => ({ text: 'Exhaust each obstacle. Suffer fatigue equal to the number of obstacles exhausted this way.', pre: [], steps: [{ k: 'exhaust', to: { r: 'each', f: { words: ['obstacle'], ready: true } } }, { k: 'fatigue', amt: { same: true } }], auto: true }),
	// Cradled by the Earth
	'01050A:play': () => ({ text: 'Soothe fatigue equal to the [progress] on a trail, divided between all Rangers.', pre: [], steps: [{ k: 'divideSoothe' }], auto: true }),
	// Orlin Thumper, failed: "discard 1[progress] from that being; if you cannot, it fatigues you instead"
	'01071A:test0fail': () => ({
		text: 'Discard 1[progress] from that being; if you cannot, it fatigues you instead.',
		pre: [],
		steps: [
			{ k: 'fatiguesYou', from: { r: 'target' }, when: { c: 'not', x: { c: 'targetIs', f: { prog: 1 } } } },
			{ k: 'remTok', what: 'progress', amt: { n: 1 }, to: { r: 'target' }, when: { c: 'targetIs', f: { prog: 1 } } },
		],
		auto: true,
	}),
	// Ancestral Teachings
	'01076A:play': () => ({
		text: 'Exhaust a being. Add [progress] to it equal to the number of exhausted beings within reach.',
		pre: [],
		steps: [{ k: 'exhaust', to: { r: 'choose', f: { words: ['being'], ready: true } } }, { k: 'addTok', what: 'progress', amt: { count: { words: ['being'], exhausted: true, myReach: true }, mult: 1 }, to: { r: 'that' } }],
		auto: true,
	}),
	// Sil's Sketchbook
	'01204A:ab0': () => ({ text: 'Exhaust a path card with presence X.', pre: [{ k: 'usePresence' }], steps: [{ k: 'exhaust', to: { r: 'that' } }], auto: true }),
	'01204A:test0': () => ({ text: "Add sketches to this book equal to that card's presence.", pre: [], steps: [{ k: 'addTok', what: 'tokens', amt: { presence: 'that' }, to: { r: 'self' } }], auto: true }),
	// Ar Tel's Vaulting Rod
	'01211A:ab0': () => ({ text: 'Exhaust an obstacle.', pre: [], steps: [{ k: 'exhaust', to: { r: 'choose', f: { words: ['obstacle'], ready: true } } }], auto: true }),
	'01211A:test0': () => ({ text: 'Add 2[progress] to a water card and soothe 2 fatigue.', pre: [], steps: [{ k: 'addTok', what: 'progress', amt: { n: 2 }, to: { r: 'target' } }, { k: 'soothe', amt: { n: 2 } }], auto: true }),
	// The Kasende Technique (a weapon)
	'01214A:play': () => ({
		text: 'Add 5[harm] to a being. Suffer fatigue equal to the [harm] on it in excess of its harm threshold.',
		pre: [],
		steps: [{ k: 'addTok', what: 'harm', amt: { n: 5 }, to: { r: 'choose', f: { words: ['being'], notFriendly: true } } }, { k: 'fatigue', amt: { overHarm: true } }],
		auto: true,
	}),
	// Tala's Perseverance
	'01216A:play': () => ({ text: "Add 3[progress] to a trail (5 if it's a mountain or obstacle).", pre: [], steps: [{ k: 'addTok', what: 'progress', amt: { n: 3, more: 2, f: { words: ['mountain', 'obstacle'], loc: true } }, to: { r: 'choose', f: { words: ['trail'], loc: true } } }], auto: true }),
	// Umbra's Shadow
	'01217A:play': () => ({
		text: 'You may move each being. Then resolve a challenge effect on a being of your choice, even if it is exhausted.',
		pre: [],
		steps: [{ k: 'move', to: { r: 'choose', f: { words: ['being'] }, n: 99, opt: true } }, { k: 'resolveChal' }],
		auto: true,
	}),
	// Silaro's Insight
	'01220A:play': () => ({
		text: "Scout 1 path card, 1 challenge card, and 1 Ranger card from each Ranger's deck.",
		pre: [],
		steps: [{ k: 'scoutPath', amt: { n: 1 } }, { k: 'scoutChallenge', amt: { n: 1 } }, { k: 'eachRanger', steps: [{ k: 'scoutRanger', amt: { n: 1 } }] }],
		auto: true,
	}),
	// Clarity of the Headwaters
	'01224A:play': () => ({ text: 'Search your Ranger deck for any number of cards and place them on top of your fatigue stack in the order of your choice.', pre: [], steps: [{ k: 'deckToFatigue' }], auto: true }),
	// Nal's Understanding
	'01225A:play': () => ({
		text: "Add 5[progress] to a being. If it hasn't cleared, resolve each of its challenge effects in an order of your choice.",
		pre: [],
		steps: [{ k: 'addTok', what: 'progress', amt: { n: 5 }, to: { r: 'choose', f: { words: ['being'] } } }, { k: 'resolveChal', all: true, when: { c: 'thatNotCleared' } }],
		auto: true,
	}),
	// Hy Pimpot's Secret Recipe (X = the harm added; soothing comes first here only so X is still at hand)
	'01226A:play': () => ({
		text: 'Add 1[harm] to each flora, that much [progress] to each being, and each Ranger soothes that much fatigue.',
		pre: [],
		steps: [{ k: 'addTok', what: 'harm', amt: { n: 1 }, to: { r: 'each', f: { words: ['flora'] } } }, { k: 'soothe', amt: { same: true }, who: 'each' }, { k: 'addTok', what: 'progress', amt: { same: true }, to: { r: 'each', f: { words: ['being'] } } }],
		auto: true,
	}),
	// Connectedness of All Things
	'01230A:play': () => ({ text: 'Each Ranger soothes all fatigue.', pre: [], steps: [{ k: 'soothe', amt: { n: 999 }, who: 'each' }], auto: true }),
	// One With Nature
	'01069A:play': () => ({ text: 'Reduce the presence of each card in play to 0 until the end of the next turn.', pre: [], steps: [{ k: 'allFlat' }], auto: true }),
	// Shape the Earth
	'01085A:play': () => ({
		text: 'Add 1[progress] to each feature and location. Then you may move any number of [progress] between them.',
		pre: [],
		steps: [{ k: 'addTok', what: 'progress', amt: { n: 1 }, to: { r: 'each', f: { words: ['feature', 'location'], loc: true } } }, { k: 'redistribute', f: { words: ['feature', 'location'], loc: true } }],
		auto: true,
	}),
	// Seen Through Cycles
	'01091A:play': () => ({
		text: 'Shuffle a being into the path deck. Then search the path deck and discard for a being and put it into play.',
		pre: [],
		steps: [{ k: 'shuffleIn', to: { r: 'choose', f: { words: ['being'], path: true } } }, { k: 'pickPath', f: { words: ['being'] } }],
		auto: true,
	}),
	// Light As a Feather
	'01205A:play': () => ({ text: 'Shuffle any number of path cards within reach into the path deck, then draw 1 path card.', pre: [], steps: [{ k: 'shuffleIn', to: { r: 'choose', f: { path: true, myReach: true }, n: 99, opt: true } }, { k: 'drawPath', amt: { n: 1 } }], auto: true }),
	// Touch of the Verdessa
	'01215A:play': () => ({
		text: "Add 1[harm] to a flora to add 4[harm] or 4[progress] to a path card (6 if it's a biomeld).",
		pre: [{ k: 'addTok', what: 'harm', amt: { n: 1 }, to: { r: 'choose', f: { words: ['flora'] } } }],
		steps: [
			{
				k: 'either',
				a: [{ k: 'addTok', what: 'progress', amt: { n: 4, more: 2, f: { words: ['biomeld'] } }, to: { r: 'choose', f: { path: true } } }],
				b: [{ k: 'addTok', what: 'harm', amt: { n: 4, more: 2, f: { words: ['biomeld'] } }, to: { r: 'choose', f: { path: true } } }],
				la: 'Add 4[progress] to a path card (6 to a biomeld)',
				lb: 'Add 4[harm] to a path card (6 to a biomeld)',
			},
		],
		auto: true,
	}),
	// Lingering Injury
	'01240A:test0': () => ({ text: 'Return this card to your collection.', pre: [], steps: [{ k: 'toCollection' }], auto: true }),
	// Hy Pimpot, Chef
	'01345A:test0': () => ({
		text: 'Attach a flora facedown to Hy. If there are 3 flora attached to Hy: [guide] 47.4',
		pre: [],
		steps: [{ k: 'attach', what: { r: 'choose', f: { words: ['flora'], path: true } }, to: { r: 'self' }, faceDown: true }, { k: 'guide', entry: '47.4', when: { c: 'faceDownOnSelf', min: 3 } }],
		auto: true,
	}),
	// Dolewood Lute
	'03068A:ab0': () => ({ text: 'Choose a Ranger. That Ranger soothes 1 fatigue (2 if a tale is attached to their role).', pre: [], steps: [{ k: 'soothe', amt: { n: 1, tale: 1 }, who: 'choose' }], auto: true }),
}

/** What a test needs besides its effect: the card it interacts with, or a card that must be in play. */
const TEST_EXTRA: Record<string, Partial<TestDef>> = {
	// Carbonforged Trowel: Tend
	'01032A:test0': { target: { words: ['flora'] } },
	// Wrist-mounted Darter: the dodge is done when the test starts (`dodgesAll` in the engine)
	'01058A:test0': { always: undefined },
	// Sil's Sketchbook: Sketch
	'01204A:test0': { target: { path: true } },
	// Ar Tel's Vaulting Rod: Fish
	'01211A:test0': { target: { words: ['water'], loc: true }, needs: { f: { words: ['water'], loc: true }, why: 'There is no water card in play.' } },
	// Hy Pimpot: Harvest
	'01345A:test0': { needs: { f: { words: ['flora'], path: true }, why: 'There is no flora in play to harvest.' } },
}

/** "Draw 1 challenge card and do the following based on its icon" arrivals. */
const BY_CHALLENGE: Record<string, Record<Sym, string>> = {
	'01383B': { sun: 'Scout 2 path cards, then draw 1 path card.', mountain: 'Draw 1 path card.', crest: 'Scout 3 path cards, then draw 2 path cards.' },
	'01395B': { sun: 'Scout 2 path cards, then draw 1 path card.', mountain: 'Draw 1 path card.', crest: 'Scout 3 path cards, then draw 2 path cards.' },
}

/** Legacy of the Ancestors campaign: cards whose guide entry lets the Rangers leave at once by a way that isn't on the map. */
export const EXIT_NOW: Record<string, { to: string[]; terrain: string; why: string }> = {
	// Arcology Threshold (Spire): entries 58.x — to the Chimney, Ancient Ruins
	'01360': { to: ['03251'], terrain: 'ancient_ruins', why: 'Arcology Threshold' },
	// Arcology Sinkhole (Valley): entries 78.x — to the Drenching Chamber or the Scuttler Network, Cave System
	'01320': { to: ['03259', '03264'], terrain: 'cave_system', why: 'Arcology Sinkhole' },
	// The Spiral Stairway (Chimney): entry 121.x — up to Spire, Ancient Ruins
	'03306': { to: ['01385'], terrain: 'ancient_ruins', why: 'The Spiral Stairway' },
}
export function scriptFor(id: string, side: 'A' | 'B', p: Parsed) {
	const key = id + side
	const get = (part: string) => REWRITE[`${key}:${part}`]
	for (const sym of ['sun', 'mountain', 'crest'] as Sym[]) {
		const t = get(sym)
		if (t !== undefined) {
			if (t) p.challenge[sym] = effect(t)
			else delete p.challenge[sym]
		}
		const b = BUILT_SYM[`${key}:${sym}`]
		if (b) p.challenge[sym] = b()
	}
	p.tests.forEach((t, k) => {
		const s = get(`test${k}`)
		if (s !== undefined) t.success = effect(s)
		const f = get(`test${k}fail`)
		if (f !== undefined) t.fail = effect(f)
		const b = BUILT[`${key}:test${k}`]
		if (b) t.success = b()
		const bf = BUILT[`${key}:test${k}fail`]
		if (bf) t.fail = bf()
		const x = TEST_EXTRA[`${key}:test${k}`]
		if (x) Object.assign(t, x)
	})
	const c = get('clear')
	if (c !== undefined && p.clear[0]) p.clear[0].effect = effect(c)
	const r = get('refresh')
	if (r !== undefined) p.refresh = effect(r)
	const e = get('enters')
	if (e !== undefined) p.enters = effect(e)
	p.arrival.forEach((a, k) => {
		const s = get(`arrival${k}`)
		if (s !== undefined) a.effect = effect(s)
	})
	p.abilities.forEach((a, k) => {
		const t = get(`ab${k}`)
		if (t !== undefined) a.effect = effect(t)
		const b = BUILT[`${key}:ab${k}`]
		if (b) a.effect = b()
	})
	const pl = get('play')
	if (pl !== undefined) p.choice = effect(pl)
	if (BUILT[`${key}:play`]) p.choice = BUILT[`${key}:play`]()
	const bc = BY_CHALLENGE[key]
	if (bc) {
		const steps = (t: string): StepWhen[] => t.split(/,\s*then\s+|\.\s*/).filter(Boolean).flatMap((x) => sentence(x) ?? [])
		const eff: Effect = { text: 'Draw 1 challenge card and act on its icon.', pre: [], steps: [{ k: 'byChallenge', sun: steps(bc.sun), mountain: steps(bc.mountain), crest: steps(bc.crest) }], auto: true }
		// the lead Ranger's arrival line is the first one; the per-icon lines that follow are folded into it
		p.arrival = [{ who: 'lead', effect: eff }]
	}
	const ex = EXIT_NOW[id]
	if (ex && p.clear[0]) p.clear[0].effect = { ...p.clear[0].effect, steps: [...p.clear[0].effect.steps, { k: 'exitNow', ...ex }] }
}

/**
 * Path moments (Moments on the Path / in the Valley) reworded so the engine can run them (same meaning).
 * Keyed by card id; [per_ranger] values are filled in for the number of Rangers. Lines the engine
 * still can't run are shown to the players to do by hand.
 */
export const MOMENT_TEXT: Record<string, string> = {
	// The Valley's Splendor ("a Ranger may soothe 1 fatigue" per progress: the Ranger who drew it soothes them)
	'03381': '<b>RANGERS CHOOSE:</b>\n<c>A) Enjoy the view from the overlook.</c> Discard 2[per_ranger] [progress] from the location. Soothe an equal amount of fatigue.\n<c>B) Press forward.</c> Add [per_ranger][progress] to the location. Each Ranger exhausts their role or suffers 2 fatigue.',
	// Wind and Wear
	'03382': '<b>YOU CHOOSE:</b>\n<c>A) Pause to perform some maintenance.</c>\n<b>[FOC] + [reason]: Repair [2]</b> add 1 token to one of your equipped tech for every 2 effort. If you fail, discard a gear from your hand or discard one of your equipped gear.\n<c>B) It\'ll be fine.</c> Discard a gear from your hand or discard 3 tokens from one of your equipped gear.',
	// A Cold Wind
	'03383': 'If the weather is not inclement, each Ranger soothes 1 fatigue.\nIf the weather is inclement, add 2 tokens to the weather, then resolve the following:\n<b>RANGERS CHOOSE:</b>\n<c>A) Build a fire.</c> Search the General set for Campfire Remains and put it into play.\n<c>B) Continue undaunted.</c> Each Ranger suffers 2 fatigue.',
	// Lightning Strike!
	'03384': 'Add 3[harm] to the path card with the highest presence.\nAdd 1[harm] to each other card in its area. If it was within reach of a Ranger, that Ranger suffers 1 injury.\nIf the weather is not inclement, continue reading:\nPerform a <b>group test</b>:\n<b>[FOC] + [exploration]: Chart [2[per_ranger]]</b> discard [per_ranger] tokens from the weather. If you fail, return the current weather to the collection and put Electric Fog into play.',
	// A Pack Without an Owner ("succeed by 3[per_ranger] or more" = effort of 5[per_ranger] or more)
	'03385': '<b>RANGERS CHOOSE:</b>\n<c>A) Search for the owner of the pack.</c> Perform a <b>group test</b>:\n<b>[AWA] + [exploration]: Locate [2[per_ranger]]</b> If the group\'s effort is 5[per_ranger] or more, put a random human from the Valley set into play. If the group\'s effort is less than 5[per_ranger], search the Valley set for a human and shuffle it into the path deck.\n<c>B) No need to bother them.</c> Search the path deck for the next human and discard them.',
	// Rumbling Beneath Your Feet
	'03387': 'Draw a challenge card and resolve the corresponding effect:\n[sun] Search the Valley set for the Arcology Sinkhole and put it into play.\n[mountain] Move each feature along the way within reach, treating them as having Ambush.\n[crest] Search the Swamp set for a Hydraworm and shuffle it into the path deck.',
	// A Little Lost
	'03388': '<b>If you see this card while scouting:</b> You may discard it to scout 2 additional cards.\n<b>RANGERS CHOOSE:</b>\n<c>A) Backtrack.</c> Shuffle the path discard into the path deck. If [per_ranger] or fewer cards were added to the path deck this way, each Ranger suffers 1 fatigue.\n<c>B) Continue on your present course.</c> Attach this moment to the location. Increase its presence by 1.',
	// Sounds from Below
	'03394': 'Draw a challenge card and resolve the corresponding effect. You may draw additional challenge cards until you choose to stop.\n[sun] Add 1[harm] to each feature.\n[mountain] Exhaust a being.\n[crest] Discard 1 [AWA] energy or suffer 1 injury.',
	// Ranger Report
	'03395': 'Perform a <b>group test</b>:\n<b>[FOC] + [exploration]: Locate [2[per_ranger]]</b> add [per_ranger] tokens to the weather or discard [per_ranger] tokens from the weather. If you fail, search the path deck for the next human and discard them.',
	// Washed Out!
	'03396': 'If you are using River terrain, search the path deck and discard for the next water feature and put it into play.\nIf you are not using River terrain, then resolve the following:\n<b>RANGERS CHOOSE:</b>\n<c>A) Ford the River.</c> Randomly add [per_ranger] cards from the River set to the top of the path deck.\n<c>B) Move to higher ground.</c> Attach this moment to a feature. Increase its [progress] threshold by 2[per_ranger].',
	// A Chance Encounter
	'04042': 'Put a random human from the Valley set into play. Then, draw a challenge card and resolve the corresponding effect:\n[sun] Add 1[progress] to them.\n[mountain] Exhaust them. Exhaust another human.\n[crest] Add 1[harm] to them.',
	// Tempting Melody ("among the Rangers": the Ranger who drew it soothes them)
	'04044': '<b>RANGERS CHOOSE:</b>\n<c>A) Stay awhile and listen.</c> Each Ranger suffers 1 fatigue. Then, perform a <b>group test</b>:\n<b>[SPI] + [connection]: Listen [1[per_ranger]]</b> soothe fatigue equal to your effort.\n<c>B) We\'ll meet again.</c> Discard all [progress] from each human within reach. Move each human within reach along the way.',
	// Ominous Skies
	'04045': 'If the weather is neither inclement nor hot, flip the weather.\n<b>RANGERS CHOOSE:</b>\n<c>A) Take shelter.</c> Discard [per_ranger][progress] from the location. Add an equal amount of [progress] to a human.\n<c>B) Press forward.</c> Add [per_ranger][progress] to the location. Resolve each challenge effect on the weather in an order of your choice.',
	// Breath of the Verdessa
	'04046': 'If the weather is Wild Growth or Pollen Clouds, add 2 tokens to the weather.\nIf the weather is not Wild Growth or Pollen Clouds, return the weather to the collection and put Wild Growth into play with 2 pollen on it.',
	// Going in Circles (the empty-discard line first, so the other can't empty it before it's checked)
	'04049': 'If the path discard has no cards, shuffle this card into the top 4 cards of the path deck.\nIf the path discard has 1 or more cards, shuffle the path discard onto the top of the path deck.',
	// Slippery Slope
	'04050': '<b>If you see this card while scouting:</b> You may discard it.\n<b>[FIT] + [reason]: Regain [2]</b> If you fail, suffer 1 injury and move each card within reach to along the way.',
	// Weather Machinery
	'04051': '<b>RANGERS CHOOSE:</b>\n<c>A) Try to fix the device.</c> Perform a <b>group test</b>:\n<b>[FOC] + [reason]: Repair [2[per_ranger]]</b> add 2 tokens to the weather or discard 2 tokens from the weather. Flip the weather or do nothing. If you fail, each Ranger suffers 1 fatigue.\n<c>B) Let it be.</c> Search the Nimbus set for a Deep Fog and put it into play.',
	// Frigid Winds
	'04053': 'If the weather is Blizzard, discard all tokens from the weather.\nIf the weather is Pristine Snow, discard 2 tokens from the weather and flip the weather.\nIf the weather is not cold, return the weather to the collection and put Blizzard into play.',
}
