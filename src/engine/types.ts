import type { Aspect } from '../data/data'
import type { Effect, Step } from './dsl'
import type { Sym } from './text'
import type { Do } from './guide'

/** Where a card in play sits. */
export type Zone = 'surroundings' | 'along' | 'reach' | 'player' | 'attached'

export type Mark = 'spore' | 'adapter' | 'guidance' | 'voice' | 'sabotage' | 'inquiry' | 'interrogation' | 'supply' | 'letter' | 'mirth' | 'line'

/** A card in play. */
export interface Inst {
	uid: number
	id: string
	side: 'A' | 'B'
	exhausted: boolean
	progress: number
	harm: number
	/** Named card tokens (charges, clouds, rain…), all counted as one number. */
	tokens: number
	zone: Zone
	/** For 'reach' and 'player': which Ranger. */
	owner: number | null
	attachedTo: number | null
	faceDown?: boolean
	/** Came into play facedown (The Philosopher's Garden, Desert of Endless Night): nobody has seen it yet. */
	unseen?: boolean
	/** True Colors: the top card of a Ranger deck (`deckOf`), facedown within reach as a shimmer. */
	shimmer?: boolean
	/** Ranger card: whose deck it goes back to. */
	deckOf?: number
	/** 'effigy': a being attached to Terra Lodge, with nothing left of its card but its presence. */
	kind: 'path' | 'ranger' | 'location' | 'weather' | 'mission' | 'role' | 'effigy'
	/** A path moment that stays (placed in the surroundings) instead of being discarded. */
	kept?: boolean
	/** Clearing: its Clear effects are resolving; it's discarded after them if it still has enough tokens. */
	clearing?: 'progress' | 'harm' | 'ranger'
	/** Biscuits given to this human, or sneaked onto this role. */
	biscuits?: number
	/** Heart of the Swamp: when it's done clearing it's set aside, not discarded. */
	aside?: boolean
	/** Beyond the Mist drew a crest: when it's done clearing it goes back into the path deck. */
	fogBack?: boolean
	/** Facedown on the location until the Rangers travel, then it enters play (`to`: only if they go there). */
	waiting?: { to?: string; draws?: boolean }
	/** Vine tokens (Trail of Vines) and trail tokens (Search) on a path card; mucus on the location. */
	vines?: number
	trails?: number
	/** Pollen on a flora (Wild Growth); the weather's own pollen is its `tokens`. */
	pollen?: number
	mucus?: number
	/** Other mission tokens on a card: spores, adapters, guidance, the voice. */
	marks?: Partial<Record<Mark, number>>
	/** Missions: the location or path card it's about, the day it was received, bubbles checked on the tracker. */
	subject?: string
	since?: number
	boxes?: number
	/** Which ones, where each bubble has a name (a location, a person, a component). */
	checked?: string[]
	/** Collapse! / Buried Survey Team: the location marked UNEXPLORED on the tracker. */
	place?: string
	/** Missions: its objective was met and the entry given. */
	told?: boolean
	/** Cards set aside with it: Lure's prey, One Thousand Legs' camouflage, Spore Specimens' tested cards. */
	prey?: string[]
	/** The Fall of Spire: groups led to safety. */
	saved?: string[]
	/** Gardener / Wanderer Spirit: when this card is cleared by progress and discarded, its progress moves to that spirit. */
	heir?: number
	/** The Heart, Prototype: the challenge cards attached to it (numbers in CHALLENGE), oldest first. */
	beats?: number[]
	/** A mission the game added by itself (not through the menu): finishDay writes it on the tracker. */
	gained?: boolean
	/** Infusion Canteen: the aspect chosen when it was played. */
	aspect?: Aspect
}

export interface Ranger {
	name: string
	role: string
	roleUid: number
	aspectCard: string
	aspects: Record<Aspect, number>
	deck: string[]
	hand: string[]
	discard: string[]
	fatigue: string[]
	energy: Record<Aspect, number>
	injuries: number
	rested: boolean
	/** uid of the card the Ranger token is on; null = on the role card. */
	token: number | null
	/** Card list the deck was built from (for the campaign). */
	deckList: string[]
	/** Stewards of the Valley: spiritspeaking (Spirit Speaker tests replace the common tests until the role readies). */
	spiritspeak?: boolean
	/** Descendant of the Guide: one Spirit Speaker test may be performed. */
	spiritOnce?: boolean
}

/** An effect being carried out (card text the engine runs step by step). */
export interface Job {
	title: string
	eff: Effect
	src: number | null
	ranger: number
	effort: number
	/** The card the test interacted with. */
	target: number | null
	/** Cards bound by the condition ("that predator", "it"). */
	that: number[] | null
	stage: 'cond' | 'pre' | 'steps'
	i: number
	/** Answers to choices, by "stage:index". */
	picks: Record<string, number[]>
	/** Answer to an "ask" condition. */
	asked?: boolean
	/** Fully internal job (end of test, new round…). */
	sys?: 'finishTest' | 'newRound' | 'endTurn' | 'momentDone' | 'drawPath' | 'moments' | 'readyAll' | 'clearDone'
	/** A challenge effect: skipped if its card was cleared or exhausted earlier in the test. */
	chal?: boolean
	/** finishTest of a path moment's test: no turn ends. */
	noTurn?: boolean
	/** finishTest of a test during another Ranger's moment (Go Forth, Fearless Ranger): nobody's turn is used. */
	bold?: boolean
	/** Answer to a choice with more than two options. */
	option?: number
	challenge?: number
	/** finishTest: the card whose own test it was (Transdimensional Rift). */
	testOf?: number | null
	/** An instruction before ⏩ couldn't be done. */
	failed?: boolean
	/** Amount used by the last "add" step ("an equal amount"). */
	lastAmt?: number
	/** Number of this challenge effect, so it is cancelled / counted only once. */
	cid?: number
	/** The card that was just played ("After you play a moment or attachment"). */
	played?: string
	/** The Tale of Two Rivers: Ranger `r` scouts and draws from their fatigue stack during this effect; `by` played it. */
	rivers?: { r: number; by: number; via?: 'recall' | number }[]
	/** Answer kept while another question is asked in the middle of the effect. */
	was?: boolean
}
export interface LastTest {
	name: string
	ranger: number
	effort: number
	base: number
	mod: number
	diff: number
	success: boolean
	challenge: number
	symbol: Sym
}

export type Prompt =
	| { kind: 'mulligan'; ranger: number }
	| {
			kind: 'test'
			ranger: number
			src: number | null
			test: number | string
			target: number | null
			aspect: Aspect
			approach: string
			name: string
			diff: number
			fatigued: number
			/** A path moment's test (index into its momentTests): not a turn, can't be cancelled. */
			mt?: number
			/** The test printed on a moment played from hand (Sky Whip). */
			card?: string
			/** Dace: every path card is dodged, and failing it injures you. */
			again?: boolean
			/** Remi Byrd: effort committed from the test before. */
			boost?: number
			/** Go Forth, Fearless Ranger: who played it, and the difficulty before it was doubled. */
			bold?: { by: number; n: number }
			/** Group test: every Ranger may commit energy and icons. */
			group?: boolean
	  }
	| { kind: 'choose'; title: string; text: string; options: number[]; min: number; max: number; key: string; ranger: number; /** All is Clay: the choice must leave each area its number of path cards. */ even?: boolean }
	/** Pick a card in a Ranger's hand (or discard pile), or from a list of cards. */
	| { kind: 'pickHand'; title: string; text: string; ranger: number; key: string; from: 'hand' | 'discard' | 'list'; cards?: string[]; options: number[]; optional: boolean }
	| { kind: 'ask'; title: string; text: string; ranger: number; yes?: string; no?: string; /** More than two choices (A / B / C). */ options?: string[]; /** The challenge card just revealed (Throng of Life, Probability Compass): its picture is shown. */ reveal?: number; /** Card shown on each option. */ cards?: (string | null)[]; /** Challenge card shown on each option (numbers in CHALLENGE). */ faces?: (number | null)[] }
	| { kind: 'manual'; title: string; text: string; ranger: number }
	| { kind: 'aspect'; title: string; text: string; ranger: number; options: Aspect[]; key: string }
	| { kind: 'guide'; entry: string; why: string; /** Pack of the card that sent you (which guide). */ pack?: string; /** That card (91–93: which part to read). */ of?: string; /** The Ranger who brought it into play. */ by?: number; /** Challenge cards drawn to choose the line to read (DRAWS in guide.ts). */ drawn?: number[] }
	| { kind: 'scout'; ranger: number; deck: 'path' | 'ranger' | /** The Tale of Two Rivers */ 'fatigue' | `side:${string}`; cards: string[]; drawAfter?: number }
	| { kind: 'equip'; ranger: number }
	| { kind: 'travel' }
	| { kind: 'dayOver'; reason: string }

export interface Game {
	v: 1
	rng: { seed: number }
	day: number
	rangers: Ranger[]
	/** Packs whose path cards are in use (Core + Spire in Bloom / Shadow of the Storm). */
	packs?: string[]
	/** Extra decks beside the path deck: the Spire deck, the Otherworld deck, the detritus deck… */
	decks?: Record<string, string[]>
	/** Aspiration records made today, by name ("seed", "improvement"…) and Ranger. */
	records?: { ranger: number; what: string; n: number }[]
	inst: Record<number, Inst>
	next: number
	pathDeck: string[]
	pathDiscard: string[]
	challenge: number[]
	challengeDiscard: number[]
	round: number
	phase: 'setup' | 'path' | 'turns' | 'travel' | 'refresh' | 'over'
	lead: number
	/** Ranger who took the last turn this round. */
	lastTurn: number | null
	/** Ranger whose test/play is being resolved. */
	acting: number | null
	location: number
	terrain: string
	/** Legacy of the Ancestors: today's weather on the Valley map and on the arcology maps (swapped when you cross over). */
	skies?: { valley: { id: string; side: 'A' | 'B' }; under: { id: string; side: 'A' | 'B' } }
	/** Shadow of the Storm: the day's own weather, set aside while you are where the weather is localized. */
	daySky?: { id: string; side: 'A' | 'B'; tokens: number }
	/** The location the Rangers last travelled from. */
	from?: string | null
	/** Notable events on the campaign tracker when the day began. */
	events?: string[]
	/** What the game writes on the tracker when the day is recorded: events, entries above the next day, entries crossed off (by their start). */
	tracker?: { events: string[]; next: string[]; cross: string[]; /** Missions replaced by another one: neither completed nor failed. */ swapped?: string[]; /** Rewards gained, and entries above a given day. */ rewards?: string[]; above?: { day: number; entry: string }[]; /** Rewards crossed off (Adaptive Glass Shard). */ lost?: string[]; /** Events crossed off. */ erase?: string[]; /** Weather written under days, by day. */ weather?: Record<number, string> }
	/** Beat Regulator: if the Heart flips this test, only 1 of its challenge cards resolves. */
	steady?: boolean
	/** Which campaign guide comes first: 'LoA' in the Legacy of the Ancestors campaign. */
	story?: string
	/** Passages opened at this location (their locked paths can be taken until the Rangers travel). */
	open?: ('flooded' | 'locked' | 'overgrown')[]
	/** Every area is illuminated until the end of the test (Glitterain). */
	allLit?: boolean
	/** Cards that gained illumination until the end of the turn. */
	lit?: number[]
	weather: number[]
	missions: number[]
	queue: Prompt[]
	log: string[]
	/** Set when a third injury happens: the day ends after this turn. */
	endAfterTurn?: string
	/** What a guide entry has the game do once the new round's path cards are drawn. */
	afterDraw?: Do[]
	/** No path cards in the coming round (Meadow's festival, entry 8.2). */
	noDraw?: boolean
	/** The same, once arrival setup is done (read before the starting hands). */
	afterArrival?: Do[]
	/** Entries written above the next day when this one began. */
	tomorrow?: string[]
	ended?: { reason: string; camp: boolean; /** Where the day ended, if not at the Rangers' location (entry 1.15). */ at?: { id: string; terrain: string }; /** Entries to read before recording the day. */ entries?: { entry: string; why: string; pack?: string }[] }
	/** Entries met while leaving to make camp: read as the day ends. */
	unread?: { entry: string; why: string; pack?: string }[]
	/** Missions completed today. */
	completed?: { id: string; side: 'A' | 'B'; subject?: string; /** added today too */ gained?: boolean }[]
	/** Cards the Rangers can add to their decks at camp (campaign rewards). */
	rewards: string[]
	/** Rangers that suffered a third injury today (each adds a Lingering Injury). */
	lingering: number[]
	/** Effects being carried out, first one runs. */
	jobs: Job[]
	lastTest: LastTest | null
	/** Cards dodged / at presence 0 during the current test. */
	dodge?: number[]
	zeroPresence?: number[]
	/** Cards whose "once per day" effect was used today. */
	onceToday?: string[]
	fatiguedThisTest?: number
	/** Fatigue suffered during the current test, by Ranger. */
	testFatigue?: Record<number, number>
	/** Types of the cards cleared during the current test. */
	testCleared?: string[]
	/** Not friendly for this many more turns, by card (Wanderer Spirit). */
	unfriendly?: Record<number, number>
	/** Call the Scuttlebus was played: travel whatever the progress threshold (2: up to two paths away). */
	bus?: 1 | 2
	/** Card that last got progress during the current test. */
	progressTo?: number | null
	/** Presence 0 for this many more turns, by card (Guardian, One With Nature). */
	calm?: Record<number, number>
	/** Presence lower by this much until the end of the turn, by card (Spirit of the Verdessa). */
	dim?: Record<number, number>
	/** Cards whose challenge effects don't resolve during this test (Spirit of the Silverfin). */
	hush?: number[]
	/** Challenge effects of this test: asked about cancelling, resolved; the icons being resolved; the active cards in order, and the one that resolved last. */
	chal?: { asked: number[]; done: number[]; icons?: Sym[]; order?: number[]; at?: number }
	/** Progress that was on the card cleared last (A Dear Friend). */
	cleared?: number
	/** Cards that left a Ranger's deck for good today, or joined it (`gain`), in order. */
	gone?: { ranger: number; id: string; gain?: boolean }[]
	/** A test is waiting on what to do with its revealed challenge card: what was committed, and the answers so far. */
	reveal?: { it: Extract<Intent, { t: 'commit' }>; picks: number[] }
	/** This Ranger may take a test right away: Dace's second one, or Go Forth, Fearless Ranger's (`bold`: who played it). */
	/** `boost`: effort Remi Byrd adds to it (an ordinary test then: nothing is dodged, failing doesn't injure). */
	bonus?: { ranger: number; bold?: number; boost?: number }
	/** Heart of the Swamp was set aside: the next travel may go to the Marsh of Rebirth. */
	marsh?: boolean
	/** Cards that enter play once this travel is done. */
	waiting?: string[]
	/** Stays exhausted through this refresh. */
	hold?: number
	/** Extra path cards the lead Ranger draws next round. */
	extraPath?: number
	/** Spirit Council: what the vision of Greenbriar Knoll set aside, and the reward spirits lent for it. */
	dream?: { location: Inst; pathDeck: string[]; pathDiscard: string[]; lent: { ranger: number; id: string }[] }
	/** The path moment being resolved (Moments on the Path). */
	moment?: number | null
}

export type Intent =
	| { t: 'keep'; ranger: number; mulligan?: number[]; setup?: string }
	| { t: 'test'; ranger: number; src: number | null; test: number | string; target?: number | null; useRole?: boolean }
	| {
			t: 'commit'
			energy: number
			discards: number[]
			extra: number
			diff?: number
			dodgeRole?: boolean
			buffers?: number
			boosts?: number[]
			swap?: boolean
			responses?: number[]
			/** Keys of TestOptions.extras to use. */
			extras?: string[]
			versatile?: number[]
			/** Group tests: what the other Rangers commit. */
			others?: { ranger: number; energy: number; discards: number[] }[]
	  }
	| { t: 'cancelTest' }
	| { t: 'choose'; uids: number[] }
	| { t: 'pickHand'; index: number | null }
	| { t: 'answer'; yes: boolean; pick?: number }
	| { t: 'manualDone' }
	| { t: 'aspect'; a: Aspect }
	| { t: 'guideRead' }
	| { t: 'scouted'; top: string[]; bottom: string[] }
	| { t: 'play'; ranger: number; hand: number; target?: number | null; x?: number; useRole?: boolean }
	| { t: 'ability'; ranger: number; uid: number; line: number; useRole?: boolean }
	| { t: 'rest'; ranger: number }
	| { t: 'travel'; to: string; camp: boolean; /** which path, when several lead there */ path?: string }
	| { t: 'stay' }
	| { t: 'endDay'; reason: string }
	| { t: 'manual'; op: ManualOp }

export type ManualOp =
	| { op: 'tokens'; uid: number; what: 'progress' | 'harm' | 'tokens'; delta: number }
	| { op: 'exhaust'; uid: number }
	| { op: 'move'; uid: number; zone: 'along' | 'reach' | 'surroundings' | 'player'; owner?: number }
	| { op: 'discard'; uid: number }
	| { op: 'flip'; uid: number }
	| { op: 'attach'; uid: number; to: number; faceDown?: boolean }
	| { op: 'toHand'; uid: number }
	| { op: 'shuffleIn'; uid: number }
	| { op: 'rangerToken'; ranger: number; to: number | null }
	| { op: 'fatigue' | 'soothe' | 'injure' | 'heal' | 'drawRanger' | 'drawPath'; ranger: number; n: number }
	| { op: 'scoutPath'; ranger: number; n: number }
	| { op: 'scoutRanger'; ranger: number; n: number }
	| { op: 'energy'; ranger: number; aspect: Aspect; delta: number }
	| { op: 'discardHand'; ranger: number; index: number }
	| { op: 'search'; from: 'pathDeck' | 'pathDiscard' | 'collection' | 'rangerDeck' | 'rangerDiscard'; id: string; ranger: number; place: 'play' | 'hand' | 'shuffle' | 'discard' | 'top' | 'along' | 'reach' }
	| { op: 'mission'; id: string; side?: 'A' | 'B'; subject?: string }
	| { op: 'removeMission'; uid: number }
	| { op: 'weather'; id: string }
	| { op: 'ready'; uid: number }
	| { op: 'note'; text: string }

export type { Step }
