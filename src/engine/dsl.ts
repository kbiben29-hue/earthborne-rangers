// Card text → effects the engine can run by itself.
// A clause is "[condition ⏩] steps". The condition may bind "that X" / "it" / "them";
// steps act on this card, that card, the location, your role, a chosen card or each card.
import type { Aspect } from '../data/data'
import type { Do } from './guide'
import type { Prompt } from './types'

export interface Filter {
	words?: string[] // traits / types / names, any of them ("predator", "prey", "water feature", "sitka doe")
	active?: boolean
	exhausted?: boolean
	ready?: boolean
	zone?: 'reach' | 'along' | 'play' | 'reachAny'
	notSelf?: boolean
	notThat?: boolean
	/** Not the card of this name. */
	notNamed?: string
	harm?: number // has at least n harm
	path?: boolean // path cards only
	attachedToSelf?: boolean
	/** In your own play area (equipped gear). */
	mine?: boolean
	/** Has at least n of its own tokens (power, charges…). */
	hasTok?: number
	/** Within reach of the Ranger whose effect it is. */
	myReach?: boolean
	/** Has this keyword ("obstacle"). */
	kw?: string
	/** Equipped by any Ranger. */
	equipped?: boolean
	/** In this area (areaOf()), when the card whose effect it is has left play. */
	area?: string
	/** Has this trait (never by its name: Floral Cloak isn't flora). */
	trait?: string
	/** Has any progress. */
	hasProg?: boolean
	/** An attachment, or a card with a tale attached to it (Transverse Ocarina). */
	tale?: boolean
	/** 1 more harm stays within its harm threshold. */
	harmRoom?: boolean
	/** Weapons can't affect friendly cards. */
	notFriendly?: boolean
	/** Presence no more than this card's tokens / the test's effort. */
	presenceWithinTokens?: boolean
	presenceWithinEffort?: boolean
	presenceWithinProgress?: boolean
	minPresence?: number
	/** Presence printed on the card (searches). */
	printed?: number
	/** In the same area as the card whose effect it is. */
	sameArea?: boolean
	/** Presence at most n ("beings with 2 or fewer presence"). */
	maxPresence?: number
	/** In the same area as the card just chosen ("that"). */
	nearThat?: boolean
	/** In another area than the card whose effect it is, where cards can stand (within reach, along the way). */
	otherArea?: boolean
	/** Has tokens of its own (power, charges…): "add 1 unique token to a machine". */
	hasTokens?: boolean
	/** Path cards may discard it (Rebreather: "This gear cannot be discarded … by path card effects"). */
	discardable?: boolean
	/** Has Parental Bond attached. */
	bonded?: boolean
	/** Has Helping Hand attached. */
	helped?: boolean
	/** Doesn't have this trait ("a non-human being"). */
	not?: string
}
export type Ref =
	| { r: 'self' }
	| { r: 'that' }
	| { r: 'location' }
	| { r: 'role' }
	| { r: 'target' }
	| { r: 'weather' }
	| { r: 'choose'; f: Filter; n?: number }
	| { r: 'each'; f: Filter }
	| { r: 'highest' | 'lowest'; f: Filter }
	| { r: 'named'; name: string }
	| { r: 'otherRanger' }
	| { r: 'host' }
	| { r: 'lastProgress' }
	/** "the machine with the least power" */
	| { r: 'leastTok'; f: Filter }
	/** "the feature with the most [progress]": it becomes "that" */
	| { r: 'mostProgress'; f: Filter }
	/** One card in play. */
	| { r: 'card'; uid: number }
export type Amount =
	| { n: number }
	| { effort: true; per?: number; mult?: number; min?: number }
	| { presence: 'self' | 'that'; min?: number }
	| { aspect: Aspect }
	| { tokens: 'self' }
	| { all: true }
	| { same: true }
	/** Spirits within reach of the Ranger / along the way, plus n. */
	| { spirits: 'reach' | 'along'; plus: number }
	| { count: Filter; mult: number }
	/** n, plus `bonus` if a tale is attached to that Ranger's role. */
	| { n: number; tale: number }
	/** Energy of that aspect in the Ranger's pool. */
	| { energyOf: Aspect }
	| { progressOn: 'that' }
	/** Harm on it beyond its harm threshold. */
	| { harmOver: 'that' }
	/** Progress that was on the card just cleared. */
	| { cleared: true }
	/** As many as there are, up to n. */
	| { upTo: number }
	/** Total presence of the matching cards. */
	| { sumPresence: Filter }
	/** Cards in your fatigue stack. */
	| { myFatigue: true }
	/** Progress on this card, up to n. */
	| { progressSelf: number }
	/** This many, less the number just chosen. */
	| { less: number }
export type Who = 'you' | 'each' | 'that' | 'onSelf' | 'choose'

type SwapType = 'Moment' | 'Gear' | 'Attachment' | 'Being'
export type Step =
	| { k: 'addTok' | 'remTok'; what: 'progress' | 'harm' | 'tokens'; amt: Amount; to: Ref }
	| { k: 'exhaust' | 'ready' | 'discard' | 'flip' | 'shuffleIn' | 'topOfPath' | 'bottomOfPath' | 'faceDown'; to: Ref }
	| { k: 'move'; to: Ref; area?: 'reach' | 'along' | 'other' | 'sameAsThat'; ranger?: 'other'; noAmbush?: boolean }
	| { k: 'fatigue' | 'injury' | 'soothe' | 'heal' | 'drawRanger' | 'drawPath' | 'scoutPath' | 'scoutRanger' | 'scoutChallenge'; amt: Amount; who?: Who; /** drawPath: it comes into play facedown along the way (The Philosopher's Garden). */ faceDown?: boolean }
	| { k: 'fatiguesYou'; from: Ref }
	| { k: 'rangerToken'; to: Ref | { r: 'roleToken' }; each?: boolean }
	| { k: 'guide'; entry: string; /** which box's guide, if not the card's own */ pack?: string; /** what sent you there (default: the card's name) */ why?: string }
	| { k: 'searchPath'; f: Filter; then: 'discard' | 'play'; alsoDiscard?: boolean }
	| { k: 'searchSet'; set: string; f: Filter; then: 'shuffle' | 'play' | 'attachLocation'; n?: number; random?: boolean; /** one for each token on this card */ perToken?: boolean }
	| { k: 'attach'; what: Ref; to: Ref; faceDown?: boolean }
	| { k: 'exhaustRole'; who?: Who }
	| { k: 'exhaustGear'; n: number }
	| { k: 'discardGear' }
	| { k: 'discardEnergy'; aspect?: Aspect; n: number; who?: Who }
	| { k: 'flipIf'; min?: number; max?: number }
	| { k: 'endDay'; reason: string; /** you count as having camped there */ camp?: { id: string; terrain: string }; /** a night's rest before a mission just given: it hasn't failed */ rest?: boolean }
	| { k: 'manual'; text: string }
	| { k: 'byChallenge'; sun: StepWhen[]; mountain: StepWhen[]; crest: StepWhen[] }
	| { k: 'either'; a: StepWhen[]; b: StepWhen[]; la: string; lb: string; /** What the question says (default: Choose one). */ text?: string; /** Both choices are about the card just chosen: it is shown on them. */ onThat?: boolean }
	/** Moments on the Path: "YOU CHOOSE / RANGERS CHOOSE / EACH RANGER CHOOSES" A) B) C). */
	| { k: 'options'; opts: { label: string; steps: StepWhen[] }[]; each?: boolean }
	/** A path moment's test (Parsed.momentTests[i]); group tests take effort from every Ranger. */
	| { k: 'momentTest'; i: number; group: boolean }
	/** "Draw a challenge card and resolve the corresponding effect" that may repeat ("until you choose to stop"). */
	| { k: 'challengeAgain'; sun: StepWhen[]; mountain: StepWhen[]; crest: StepWhen[] }
	/** The path moment stays (placed in the surroundings / attached) instead of being discarded. */
	| { k: 'keepMoment'; to: 'surroundings' }
	| { k: 'energy'; n: number; aspect?: Aspect; gain: boolean; /** n = the test's effort */ byEffort?: boolean; /** the aspect chosen when this gear was played */ chosen?: boolean }
	/** Legacy of the Ancestors: every area is illuminated until the end of the test. */
	| { k: 'litTest' }
	/** This card gains illumination until the end of the turn. */
	| { k: 'light'; to: Ref }
	/** Leave right now, whatever the location says (the ways down into the arcology and back up): travel or stay. */
	| { k: 'leave'; to: { id: string; path: string }[] }
	/** A passage is cleared: the paths it locks are open until the Rangers travel. */
	| { k: 'openPassage'; passage: 'flooded' | 'locked' | 'overgrown' }
	/** Shuffle one random card of a set that isn't in use into the path deck. */
	| { k: 'restOfSet'; set: string }
	/** Shuffle n random cards from the path discard into the path deck. */
	| { k: 'discardToDeck'; n: number }
	| { k: 'gearToHand' }
	/** Resolve that card's challenge effect. */
	| { k: 'resolveChallenge'; sym: 'sun' | 'mountain' | 'crest' }
	| { k: 'moveTok'; what: 'progress' | 'harm'; from: Ref; to: Ref; n?: number; amt?: Amount }
	| { k: 'fromDiscard'; id: string }
	| { k: 'extraPath'; n: number }
	| { k: 'endRound' }
	| { k: 'spiritspeak' }
	| { k: 'spiritTest' }
	| { k: 'searchDeck'; f: Filter }
	/** Pay for an ability: exhaust the card and/or use its tokens (the rest stops if it can't). */
	| { k: 'payCard'; uid: number; exhaust: boolean; use: number }
	/** Pay for a Response moment from hand and discard it. */
	| { k: 'payMoment'; id: string; ranger?: number; /** played with Perfect Recall / from a Reverb Locket */ via?: 'recall' | number }
	/** Fatigue / injury that can no longer be prevented. */
	| { k: 'hurt'; what: 'fatigue' | 'injury'; n: number; why: string; /** Turned down (Adaptive Glass Shard): what else could prevent it is still offered. */ noShard?: boolean }
	| { k: 'note'; text: string }
	| { k: 'record'; what: string; n: number }
	/** Move a card from your discard (matching words) to the top of your fatigue stack / your hand. */
	| { k: 'discardTo'; f: Filter; to: 'fatigue' | 'hand'; pick?: boolean }
	| { k: 'fatigueToDeck'; n: number; byEffort?: boolean }
	/** Place a card from your hand on top of your fatigue stack (optional), then `back` returns from discard to hand. */
	| { k: 'handToFatigue'; back?: string; to?: 'discard'; f?: Filter; random?: boolean }
	/** Run the steps once for each Ranger (that Ranger is "you"). */
	| { k: 'eachRanger'; steps: StepWhen[] }
	| { k: 'reshufflePath' }
	/** Return the weather to the collection and put another weather card (either side) into play. */
	| { k: 'setWeather'; name: string; tokens?: number }
	/** Resolve each challenge effect on the weather. */
	| { k: 'weatherChallenges' }
	/** Remove every Ranger token from the cards in play. */
	| { k: 'clearTokens'; f?: Filter }
	/** n random cards from a set on top of the path deck. */
	| { k: 'setToTop'; set: string; n: number }
	/** Shuffle the path discard and put it on top of the path deck. */
	| { k: 'discardToTop' }
	/** Shuffle this path moment into the top n cards of the path deck. */
	| { k: 'momentIntoTop'; n: number }
	| { k: 'dropFatigue' }
	/** Run a whole effect (with its condition) right after this one. */
	| { k: 'effect'; eff: Effect }
	/** Decks beside the path deck (Spire, Otherworld, detritus…). */
	| { k: 'drawSide'; deck: string; amt: Amount }
	| { k: 'scoutSide'; deck: string; amt: Amount }
	| { k: 'sideToPath'; deck: string }
	| { k: 'shuffleSide'; deck: string; to: Ref }
	| { k: 'playFound'; discount: number; skipLast?: number }
	// ---- Ranger cards (rangercards.ts)
	/** Choose a number up to max; later steps use it as "same". */
	| { k: 'number'; max: Amount; min?: number; all?: boolean; text: string }
	/** Choose up to that many cards: they become "that". */
	| { k: 'chooseSome'; f: Filter; amt: Amount; min?: number; text?: string }
	/** "Exhaust (use X …)": choose X and use that many of this card's tokens. */
	| { k: 'spendX' }
	/** Superior Trail: for each feature, exhaust and move it, add 3 progress to it, or soothe its presence. */
	| { k: 'eachFeature' }
	/** Hand out the amount just counted, as progress on cards or fatigue soothed. */
	| { k: 'divide'; what: 'progress' | 'soothe'; f?: Filter }
	/** Move progress between features and the location, as often as you like. */
	| { k: 'redistribute' }
	| { k: 'spreadOne' }
	/** Choose a Ranger, who carries out the steps. */
	| { k: 'asRanger'; steps: StepWhen[] }
	/** The Better Part of Valor, with the being just chosen */
	| { k: 'valor' }
	/** All is Clay: move beings and features, each area keeping its number of path cards. */
	| { k: 'clay' }
	/** A move that Essays on Shepherding could have stopped, and didn't. */
	| { k: 'moveNow'; zone: 'along' | 'reach' | 'surroundings' | 'player'; owner: number; noAmbush?: boolean; nextTo?: number }
	/** Gratitude of the Valley, for one Ranger. */
	/** Any amount of energy of one aspect for as much of another, or not. `or`: this much fatigue soothed instead (Etra's basket). */
	| { k: 'tradeEnergy'; or?: number }
	| { k: 'gratitude'; /** No gear equipped: this much fatigue soothed instead (Bo's wares) */ or?: number }
	/** A path card would be drawn: A Circuitous Route is offered first. */
	| { k: 'detour'; why: string; down: boolean }
	/** The Tale of Two Rivers: back to hand with 5 or more fatigue. */
	| { k: 'riversEnd' }
	/** The Best Teacher. */
	| { k: 'teach' }
	| { k: 'exhaustAll'; f: Filter }
	/** Discard the facedown cards attached to this card. */
	| { k: 'dropFacedown' }
	/** Search a pile and pick the card yourself. */
	| { k: 'fromPile'; pile: 'discards' | 'deck' | 'path' | 'path+discard'; f: Filter; to: 'hand' | 'fatigue' | 'play' | 'topOrBottom'; n: number; optional?: boolean }
	/** Perfect Recall, Reverb Locket. */
	| { k: 'replay' }
	| { k: 'playAttached' }
	| { k: 'attachMoment' }
	/** Functional Replica, The Mother of Invention, Infusion Canteen. */
	| { k: 'replicate' }
	| { k: 'invent' }
	| { k: 'pickAspect' }
	/** Presence 0 for this many turns. */
	| { k: 'calm'; to: Ref; turns: number }
	/** Presence lower by the number just counted until the end of the turn (Spirit of the Verdessa). */
	| { k: 'dim'; to: Ref }
	/** Its challenge effects don't resolve for the rest of this test (Spirit of the Silverfin). */
	| { k: 'hush'; to: Ref }
	/** Perform the test printed on a moment. */
	| { k: 'cardTest'; id: string; i: number }
	/** Resolve one / each challenge effect on that card, even if it's exhausted. */
	| { k: 'resolveOne' }
	| { k: 'resolveAll' }
	/** This card goes back to the collection for good. */
	| { k: 'leaveDeck' }
	/** Adaptive Glass Shard: a challenge card discarded per crack; 2 or more crests and it explodes. */
	| { k: 'shatter' }
	// ---- Core path cards and locations (rangercards.ts)
	/** Heart of the Swamp: it's set aside when it clears, and opens a way when you next travel. */
	| { k: 'setAside' }
	/** Attach a card of a set (or of a nearby pivotal location's set) facedown to the location; it enters play after you travel (`draws`: the lead Ranger draws it). */
	| { k: 'waitCard'; from: 'nearby' | string | string[]; draws?: boolean }
	| { k: 'putCard'; id: string; draws?: boolean }
	/** Draw n path cards, put 1 into play (one with ambush if there is one) and discard the rest. */
	| { k: 'drawChoose'; n: number }
	/** Trade a card of your deck (`any`: of any type) for a starting card of these types you meet the requirement of, for good. */
	| { k: 'swapCard'; type: SwapType | SwapType[]; any?: boolean; /** The starting card has this trait. */ trait?: string; from: 'hand' | 'hand+discard'; to: 'hand' | 'play'; /** fatigue soothed if you don't trade */ or?: number }
	/** Take another test after this one, dodging every path card (1 injury if it fails). */
	| { k: 'again' }
	/** The Whispering Fields: put 1 of n random facedown cards into play, without ambush / a random one, whose ambush injures. */
	| { k: 'sense' }
	| { k: 'rustle' }
	/** Draw a path card; if it has this name, it fatigues you. */
	| { k: 'drawIf'; name: string }
	/** Shuffle n cards of your choice from your discard into your deck. */
	| { k: 'recycle'; n: number; upTo?: boolean }
	/** Dancer's Round: change partners. */
	| { k: 'dance' }
	/** Busy Marketplace: shuffle any number of cards from your hand into your deck, then draw that many. */
	| { k: 'swapHand' }
	/** "Once per day, …": what this card does the first time only (`g.onceToday`) */
	| { k: 'onceToday'; steps: StepWhen[] }
	/** Wild Growth: 1 pollen on that flora. */
	| { k: 'pollen'; to: Ref }
	/** Deadfall: move this being to another area with such a card, which becomes "that". */
	| { k: 'stalk'; f: Filter }
	/** Flood: attach to the feature or being with the highest presence that isn't flooded yet. */
	| { k: 'flood' }
	/** The Green Guardian: exhaust / discard the feature with the lowest presence, or pay to affect another. */
	| { k: 'guardian'; act: 'exhaust' | 'discard' }
	/** Stoneweaver Bridge: a path card stays exhausted this refresh. */
	| { k: 'holdExhausted' }
	/** The Philosopher's Garden: turn 1 path card facedown (`dark`, Desert of Endless Night: one that isn't illuminated) / turn this one faceup again. */
	| { k: 'veil'; dark?: boolean }
	| { k: 'unveil' }
	/** Biscuit Basket: equip it / move a biscuit to a human or your role. */
	| { k: 'equipMission' }
	| { k: 'biscuit'; to: 'human' | 'role' }
	// ---- Legacy of the Ancestors (arcology.ts, legacyrewards.ts)
	/** "If this clears that flora, when you discard it, move all [progress] from it to this being." */
	| { k: 'heir' }
	/** This card loses friendly for this many turns, this one included. */
	| { k: 'unfriendly'; turns: number }
	/** The Shapeshifter: attach a non-human being from the path discard facedown / shuffle it into the path deck for its effect. */
	| { k: 'takeShape' }
	| { k: 'dropShape' }
	/** Zoological Recorder / Compendium: attach a being from the path discard facedown (`twin`: one named like a being in play, which gets progress). */
	| { k: 'collect'; twin?: boolean }
	/** Zoological Compendium: shuffle an attached card into the path deck to choose a being that shares a trait with it (then `that`). */
	| { k: 'consult' }
	/** Alloy Recycler: attach the gear just discarded (in Ranger `from`'s discard) facedown. */
	| { k: 'salvage'; id?: string; from?: number }
	/** Carbonforged Drum: resolve one more challenge effect of an active being this test. */
	| { k: 'drum' }
	/** Influential: the player picks which challenge effects of the tested being (`target`) resolve; `done`: those already picked. */
	| { k: 'sway'; done: string[] }
	/** Go Forth, Fearless Ranger: a Ranger may take a test now, at double difficulty. */
	| { k: 'goForth' }
	/** Gus the Mole: the top path card's presence as progress on a card in play of its type. */
	| { k: 'topCard' }
	/** The fatigue you suffered this test goes to the bottom of your deck. */
	| { k: 'testFatigueUnder' }
	/** Place as many cards as just counted from your hand on top of your fatigue stack. */
	| { k: 'restack' }
	/** 1 energy matching the card just played, if it's a tale. */
	| { k: 'taleEnergy' }
	/** Call the Scuttlebus: go on to the travel decision; 1 = whatever the location's threshold, 2 = up to two paths away as well. */
	| { k: 'decideTravel'; bus: 0 | 1 | 2 }
	/** Remi's Treehouse: nobody spends the night there, so the travel phase goes on. */
	| { k: 'travelOn' }
	/** Transdimensional Rift: look at as many of its facedown challenge cards as your effort, and discard any of them. */
	| { k: 'studyRift' }
	/** The Other Side / Crossing Over: The Tenebrae goes to the area with the most path cards, or to Transdimensional Rift's. */
	| { k: 'tenebraeTo'; area: 'most' | 'rift' }
	/** Crossing Over: look at 3 random challenge cards on the Rift; 3 of the same icon = entry 1.237. */
	| { k: 'riftLook' }
	/** True Colors: the top card of your Ranger deck becomes a shimmer / the tested one is set aside / draw each one within reach, or 1 fatigue for it. */
	| { k: 'shimmer'; act: 'place' | 'aside' | 'catch' }
	/** Beyond the Mist: the Deep Fog being cleared is shuffled into the path deck instead of discarded. */
	| { k: 'fogBack' }
	/** Terra Lodge: exhaust an effigy. 'regale' = progress here equal to your effort and its presence; 'soothe' = you may, for 1 fatigue. */
	| { k: 'effigy'; act: 'regale' | 'soothe' }
	/** Remi Byrd: another test after this one, with this test's effort added. */
	| { k: 'cooperate' }
	/** Climbing Harness: choose an ascent, then as many of its options as your effort (one may be chosen again). */
	| { k: 'climb' }
	/** One of several choices, each a card to tap (`on`: the weather's or your role's; default: the card asking). Those whose `when` isn't true aren't offered. */
	| { k: 'pickOne'; text: string; from: { la: string; steps: StepWhen[]; on?: 'weather' | 'role'; when?: Cond }[] }
	/** Terra Lodge's Response is done: on with the travel it interrupted. */
	| { k: 'goOn'; to: string; path: string }
	/** What core missions do (missions.ts); carried out by missionStep() in engine.ts. */
	| { k: 'mission'; act: MissionAct }
	/** Something a campaign guide entry has you do (guide.ts) / what was waiting behind that entry comes back. */
	| { k: 'guideDo'; d: Do }
	| { k: 'queueBack'; queue: Prompt[] }

export type MissionAct =
	| 'mucus' | 'quisi' | 'keepAttached' | 'scoutReclaimers' | 'lureReclaimers' | 'moveMark' | 'addMark' | 'dropMark' | 'nip' | 'commune' | 'strain'
	| 'track' | 'deluge' | 'sweep' | 'collapse' | 'poach' | 'provoke' | 'prowl' | 'bring' | 'bringAttach' | 'carry' | 'help' | 'storm'
	// Spire in Bloom (spire.ts)
	| 'gather' | 'gust' | 'spill' | 'sober' | 'mail' | 'whereNext' | 'morning' | 'trail' | 'rampage'
	// Legacy of the Ancestors (loamissions.ts); legacyStep() in engine.ts
	| 'lurk' | 'rebuild' | 'surge' | 'unexplored' | 'dig' | 'unearth' | 'aftershock' | 'reunion' | 'collect' | 'spread' | 'bloom' | 'cloud' | 'puff' | 'choke' | 'alarm' | 'arc' | 'slip'
	| 'overload' | 'counsel' | 'lead' | 'dream' | 'wake' | 'notYet' | 'lieInWait' | 'holdOn' | 'voice' | 'chase' | 'fade' | 'lose' | 'strangle' | 'debris'
	// the heart chapter (heart.ts); heartStep() in engine.ts
	| 'heart' | 'beat' | 'expand' | 'pulse' | 'crumble' | 'steady' | 'stimulate' | 'conduct' | 'feed' | 'shock' | 'settle' | 'shift' | 'ache' | 'drain'
	| 'pull' | 'tangle' | 'wither' | 'overgrow' | 'rigged' | 'discover' | 'confront' | 'verdict' | 'kill' | 'campNow'

/** A step with an optional condition ("If X, Y" in the middle of an effect). */
export type StepWhen = Step & { when?: Cond }

export type Cond =
	| { c: 'exists'; f: Filter; negate?: boolean; atLeast?: number; bind: boolean }
	| { c: 'selfZone'; zone: 'reach' | 'along'; negate?: boolean }
	| { c: 'selfTok'; what: 'harm' | 'progress' | 'tokens'; min?: number; max?: number; odd?: boolean; /** min is per Ranger */ per?: boolean }
	| { c: 'youFatigue'; min: number }
	| { c: 'injured' }
	| { c: 'tokenOnSelf'; negate?: boolean; /** Your own token, not just any Ranger's. */ you?: boolean }
	/** Every Ranger's token is on such a card. */
	| { c: 'allOn'; f: Filter }
	/** Your own token is on such a card, and that deck beside the path deck has cards left. */
	| { c: 'youOn'; f: Filter; deck?: string }
	/** Written on the campaign tracker. */
	| { c: 'happened'; text: string }
	| { c: 'selfAttached'; negate?: boolean }
	| { c: 'and'; all: Cond[] }
	| { c: 'or'; any: Cond[] }
	| { c: 'ask'; text: string }
	| { c: 'fatiguedTest' }
	| { c: 'addedProgress' }
	/** The card this test last added progress to matches. */
	| { c: 'addedTo'; f: Filter }
	| { c: 'roleReady' }
	| { c: 'locTok'; min?: number; max?: number }
	| { c: 'location'; name: string }
	| { c: 'targetIs'; f: Filter }
	| { c: 'tokenOn'; f: Filter }
	| { c: 'thatZone'; zone: 'reach' | 'along' }
	| { c: 'turns'; negate?: boolean }
	| { c: 'spiritspeaking'; negate?: boolean }
	| { c: 'not'; x: Cond }
	| { c: 'failedTest' }
	/** "the weather is (not) inclement / hot / cold", "the weather is Blizzard (or Pristine Snow)". */
	| { c: 'weather'; trait?: string; names?: string[]; negate?: boolean }
	/** Effort of the test this effect comes from: at least n (or below n). */
	| { c: 'effortAtLeast'; n: number; below?: boolean }
	/** The number the last step counted (cards shuffled in, tokens discarded…) is at most max. */
	| { c: 'lastAmt'; max?: number; min?: number }
	| { c: 'terrain'; name: string; negate?: boolean }
	| { c: 'pathDiscard'; min?: number; max?: number }
	/** Legacy of the Ancestors: is this card / that card / the location / an area illuminated? */
	| { c: 'lit'; who: 'self' | 'that' | 'location' | 'reach' | 'along'; negate?: boolean }
	/** "Powered [n]:" */
	| { c: 'powered'; n: number | 'rangers' }
	| { c: 'from'; name: string; negate?: boolean }
	| { c: 'thatIs'; f: Filter }
	| { c: 'selfHas'; f: Filter }
	| { c: 'attachedTo'; name: string }
	/** At least 1 of this energy. */
	| { c: 'energy'; aspect: Aspect }
	/** Less of this energy than this card's presence. */
	| { c: 'energyLess'; aspect: Aspect }
	/** More Ranger tokens on this card than power. */
	| { c: 'crowded' }
	/** At least that many facedown cards attached to this card. */
	| { c: 'facedown'; min: number }
	/** This card's presence is at least your aspect. */
	| { c: 'presenceAspect'; aspect: Aspect }
	/** That card has enough progress to clear. */
	| { c: 'thatClears' }
	/** The card this one is attached to. */
	| { c: 'hostIs'; f: Filter }
	/** The test cleared a card of this type. */
	| { c: 'testCleared'; type: 'Being' | 'Feature' }
	/** More tokens on this card than the presence of the card it's attached to. */
	| { c: 'overHost' }

export interface Effect {
	/** Text as printed (flavor removed), for the log and the card viewer. */
	text: string
	cond?: Cond
	/** Steps before ⏩: if they can't be done, the rest doesn't happen. */
	pre: StepWhen[]
	steps: StepWhen[]
	/** True when nothing in it needs the player to do it by hand. */
	auto: boolean
}

// ------------------------------------------------------------------ helpers

const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }
const num = (s: string) => (/^\d+$/.test(s) ? Number(s) : (NUM[s.toLowerCase()] ?? 1))
const N = '(\\d+|a|an|one|two|three|four|five)'

const TYPO: [RegExp, string][] = [
	[/\bther\b/g, 'there'],
	[/\bthi\b/g, 'this'],
	[/\bmvoe\b/g, 'move'],
	[/\bpredato\b/g, 'predator'],
	[/\bbeinng\b/g, 'being'],
	[/\bprorgess\b/g, 'progress'],
	[/\bfaigues\b/g, 'fatigues'],
	[/\bif fatigues\b/g, 'it fatigues'],
	[/\bintop\b/g, 'into'],
	[/\bparth\b/g, 'path'],
	[/\bplat\b/g, 'play'],
	[/\bist\b/g, 'its'],
	[/\bfro\b/g, 'for'],
	[/\bsearche\b/g, 'search'],
	[/\byout\b/g, 'your'],
	[/\bcaards\b/g, 'cards'],
	[/\]to\b/g, '] to'],
]
export function normalize(s: string): string {
	let t = s
		.replace(/<f>[\s\S]*?<\/f>/g, ' ')
		.replace(/<\/?[a-z]+>/gi, '')
		.replace(/\[conditional\]|\[right_arrow\]/g, ' ⏩ ')
		.replace(/\s+/g, ' ')
		.trim()
	for (const [re, to] of TYPO) t = t.replace(re, to)
	return t
}

/** "predator", "an active predator", "prey or predator", "water feature" → filter words. */
function words(phrase: string): string[] {
	return phrase
		.toLowerCase()
		.replace(/\b(an?|the|other|another|active|ready|exhausted|in play|card|than this)\b/g, ' ')
		.split(/\s+or\s+|\s+and\s+|,\s*/)
		.map((w) => w.trim().replace(/s$/, ''))
		.filter(Boolean)
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)
const singular = (w: string) => w.replace(/(ies)$/, 'y').replace(/s$/, '')

function amountOf(s: string): Amount | null {
	let m: RegExpMatchArray | null
	if ((m = s.match(new RegExp(`${N}\\s*\\[?(?:progress|harm)\\]?[^.]*?for every (\\d+|)\\s*effort`, 'i')))) return { effort: true, mult: num(m[1]), per: m[2] ? Number(m[2]) : 1 }
	if ((m = s.match(/for every (\d+) effort/i))) return { effort: true, per: Number(m[1]), mult: 1 }
	if (/equal to your effort|equal to the effort/i.test(s)) return { effort: true }
	if (/equal to (?:that|the) [\w' ]+?'s presence|equal to their presence|equal to its presence|equal to that card's presence/i.test(s)) return { presence: 'that' }
	if (/equal to this \w+'s presence/i.test(s)) return { presence: 'self' }
	if ((m = s.match(/equal to your \[(AWA|FIT|FOC|SPI)\] aspect/i))) return { aspect: m[1].toUpperCase() as Aspect }
	if (/\ball\b/i.test(s)) return { all: true }
	if ((m = s.match(new RegExp(`\\b${N}\\b`, 'i')))) return { n: num(m[1]) }
	return null
}

/** A phrase that swallowed more of the sentence than a card description ("flora to add 3[progress] to a trail"): not a card. */
const overreach = (s: string) =>
	/[[\]\d⏩.]|\b(?:to|from|for|equal|with|then|that|in)\b|\bof them\b|\battached (?:to|\w+$)|(?:\band|\bor|^)\s+(?:add|attach|discard|exhaust|move|suffer|soothe|gain|draw|read|flip|place|put|record|remove)\b/i.test(s)
/** Who/what a phrase points at. */
function refOf(p: string): Ref | null {
	const near = p.match(/^((?:an?|another|each) .+?) in the same area(?: as this \w+)?$/i)
	if (near) {
		const n = refOf(near[1])
		if (n && 'f' in n) n.f.sameArea = true
		return n
	}
	const ref = refOf0(p)
	const f = ref && 'f' in ref ? ref.f : null
	return f?.words?.some((w) => overreach(w)) || (f && overreach(p.replace(/ with the (?:highest|lowest|higher|lower) presence$/i, '').replace(/^each \w+ attached to this \w+$/i, '').replace(/ (?:of your choice|in play|in this area|within reach|along the way)$/i, ''))) ? null : ref
}
function refOf0(p: string): Ref | null {
	const s = p.toLowerCase().trim().replace(/[.,]$/, '').replace(/^any one /, 'a ')
	if (/^the path card with the highest presence$/.test(s)) return { r: 'highest', f: { path: true, notSelf: true } }
	if (/^(this|this \w+|this card|itself)$/.test(s)) return { r: 'self' }
	if (/^(it|them|they|him|her|that \w+( \w+)?|the \w+)$/.test(s) && !/^the location$|^the weather$/.test(s)) return { r: 'that' }
	if (/^(the location|this location)$/.test(s)) return { r: 'location' }
	if (/^the weather$/.test(s)) return { r: 'weather' }
	if (/^your role$/.test(s)) return { r: 'role' }
	let m: RegExpMatchArray | null
	if ((m = s.match(/^each (\w+) attached to this \w+$/))) return { r: 'each', f: { words: [singular(m[1])], attachedToSelf: true } }
	if ((m = s.match(/^each (other )?(.+?)( in play| in this area| within reach| along the way)?$/))) {
		const f: Filter = { words: words(m[2]) }
		if (m[1]) f.notSelf = true
		if (m[3] === ' within reach') f.zone = 'reach'
		if (m[3] === ' along the way') f.zone = 'along'
		if (/^(card|cards|path card)$/.test(m[2])) delete f.words
		return { r: 'each', f }
	}
	if ((m = s.match(/^(?:a|an|one|another) (active |exhausted |ready )?(.+?)( of your choice| in play| along the way| within reach)?$/))) {
		const f: Filter = { words: words(m[2]) }
		if (m[3] === ' along the way') f.zone = 'along'
		if (m[3] === ' within reach') f.zone = 'reach'
		if (m[1]?.trim() === 'active') f.active = true
		if (m[1]?.trim() === 'exhausted') f.exhausted = true
		if (m[1]?.trim() === 'ready') f.ready = true
		if (/another/.test(s)) f.notSelf = true
		if (/^(card|path card)$/.test(m[2])) {
			delete f.words
			if (/path/.test(m[2])) f.path = true
		}
		return { r: 'choose', f }
	}
	if (/^another ranger$/.test(s)) return { r: 'otherRanger' }
	if (/^the card that received it$/.test(s)) return { r: 'lastProgress' }
	if (/^the (being|card|feature) (it|this \w+) is attached to$/.test(s) || /^the attached (\w+)$/.test(s)) return { r: 'host' }
	if ((m = s.match(/^the (active |exhausted )?(\w+)( along the way| within reach)? with the (highest|lowest|lower|higher) presence$/))) {
		const f: Filter = { words: words(m[2]) }
		if (m[1]?.trim() === 'active') f.active = true
		if (m[1]?.trim() === 'exhausted') f.exhausted = true
		if (m[3]) f.zone = /reach/.test(m[3]) ? 'reach' : 'along'
		if (m[2] === 'card') delete f.words
		return { r: /high/.test(m[4]) ? 'highest' : 'lowest', f }
	}
	if ((m = s.match(/^the (active |exhausted )?(\w+) with the (highest|lowest|lower|higher) presence$/))) {
		const f: Filter = { words: words(m[2]) }
		if (m[1]?.trim() === 'active') f.active = true
		if (m[1]?.trim() === 'exhausted') f.exhausted = true
		return { r: /high/.test(m[3]) ? 'highest' : 'lowest', f }
	}
	if ((m = p.trim().match(/^([A-Z][\w'’]+(?: [A-Z][\w'’]+)*)$/))) return { r: 'named', name: m[1] }
	return null
}

// ------------------------------------------------------------------ sentences

/** One instruction → steps (null when not understood). */
export function sentence(raw: string): Step[] | null {
	const st = sentence0(raw)
	return st?.some((x) => (x.k === 'searchPath' || x.k === 'searchSet') && x.f.words?.some((w) => overreach(w))) ? null : st
}
function sentence0(raw: string): Step[] | null {
	const may = /^(?:then,?\s*)?you may\s/i.test(raw.trim())
	let s = raw.trim().replace(/^then,?\s*/i, '').replace(/^you may\s+/i, '').replace(/[.,]$/, '').trim()
	if (!s) return []
	if (/^(x is|do not resolve|\(this alteration)/i.test(s)) return []
	let m: RegExpMatchArray | null
	// Moments on the Path phrasing
	if ((m = s.match(/^return the (?:current )?weather to the collection and (?:put|replace it with) ([\w' ]+?)(?: into play)?(?: in the surroundings)?(?: with (\d+) \w+ on it)?$/i))) return [{ k: 'setWeather', name: m[1].trim(), tokens: m[2] ? Number(m[2]) : undefined }]
	if (/^resolve each challenge effect on the weather(?: in an order of your choice)?$/i.test(s)) return [{ k: 'weatherChallenges' }]
	if (/^remove all \[ranger\] from (?:the )?cards in play$/i.test(s)) return [{ k: 'clearTokens' }]
	if ((m = s.match(/^(?:randomly add|shuffle) (\d+) (?:random )?cards from the ([\w' ]+?) set (?:to the top of|and place them on top of|on top of) the path deck$/i))) return [{ k: 'setToTop', set: m[2], n: Number(m[1]) }]
	if (/^shuffle the path discard (?:and place it )?(?:onto|on) (?:the )?top of the path deck$/i.test(s)) return [{ k: 'discardToTop' }]
	if ((m = s.match(/^shuffle this (?:card|moment) into the top (\d+) cards of the path deck(?: instead)?$/i))) return [{ k: 'momentIntoTop', n: Number(m[1]) }]
	if ((m = s.match(/^soothe fatigue equal to the total presence of all (\w+?)s? in play$/i))) return [{ k: 'soothe', amt: { sumPresence: { words: [m[1].toLowerCase()] } } }]
	if ((m = s.match(/^search the path deck for the next card with a presence of (\d+) and discard it$/i))) return [{ k: 'searchPath', f: { printed: Number(m[1]) }, then: 'discard' }]
	if ((m = s.match(/^search the path deck(?: and discard)? for the next (.+?) and discard (?:it|them)$/i))) return [{ k: 'searchPath', f: { words: words(m[1]) }, then: 'discard', alsoDiscard: false }]
	if ((m = s.match(/^put a random (.+?) from the ([\w' ]+?) set into play$/i))) return [{ k: 'searchSet', set: m[2], f: { words: words(m[1]) }, then: 'play', n: 1, random: true }]
	if ((m = s.match(/^scout (\d+) path cards? for every (\d+) effort$/i))) return [{ k: 'scoutPath', amt: { effort: true, per: Number(m[2]), mult: Number(m[1]) } }]
	if (/^(?:do nothing|nothing happens)$/i.test(s)) return [{ k: 'note', text: 'Nothing happens.' }]
	if (/^discard each facedown card attached to this \w+$/i.test(s)) return [{ k: 'dropFacedown' }]
	if (/^shuffle the path discard into the path deck$/i.test(s)) return [{ k: 'reshufflePath' }]
	if ((m = s.match(new RegExp(`^discard (all|${N}) tokens? from the weather$`, 'i')))) return [{ k: 'remTok', what: 'tokens', amt: m[1].toLowerCase() === 'all' ? { all: true } : { n: num(m[1]) }, to: { r: 'weather' } }]
	if (/^discard (?:one of your equipped gear|an? (?:equipped )?gear (?:from|in) your play area)$/i.test(s)) return [{ k: 'discard', to: { r: 'choose', f: { words: ['gear'], mine: true } } }]
	if ((m = s.match(new RegExp(`^add ${N}\\s*\\[(harm|progress)\\] to the (path card|being|feature) with the highest presence$`, 'i')))) return [{ k: 'addTok', what: m[2].toLowerCase() as 'harm', amt: { n: num(m[1]) }, to: { r: 'highest', f: { words: [m[3].toLowerCase()] } } }]
	if ((m = s.match(/^move (?:each|all) (\w+?)s? along the way (?:to )?within reach(?:, treating them as having ambush)?$/i))) return [{ k: 'move', to: { r: 'each', f: { words: [m[1].toLowerCase()], zone: 'along' } }, area: 'reach' }]
	if ((m = s.match(new RegExp(`^add ${N} (?:unique )?tokens? to one of your equipped (\\w+) for every (\\d+) effort$`, 'i')))) return [{ k: 'addTok', what: 'tokens', amt: { effort: true, per: Number(m[3]), mult: num(m[1]) }, to: { r: 'choose', f: { words: [m[2].toLowerCase()], mine: true } } }]
	if (/^increase its (?:presence|\[progress\] threshold) by \d+$/i.test(s)) return [{ k: 'note', text: 'It stays attached and changes that card while it does.' }]
	if ((m = s.match(/^each ranger (.+ or .+)$/i))) {
		const st = sentence(m[1].replace(/\b(soothe|suffer|draw|discard|gain|exhaust|add)(e?s)\b/gi, '$1').replace(/\btheir\b/gi, 'your'))
		if (st?.length && !st.some((x) => x.k === 'manual')) return [{ k: 'eachRanger', steps: st }]
	}
	if (/^discard (?:1|a|one) (?:random card|card at random) from your hand$/i.test(s)) return [{ k: 'handToFatigue', to: 'discard', random: true }]
	if ((m = s.match(/^discard an? (gear|card|attribute|moment) from your hand$/i))) return [{ k: 'handToFatigue', to: 'discard', ...(m[1].toLowerCase() === 'card' ? {} : { f: { words: [m[1].toLowerCase()] } }) }]
	if (/^(?:discard your fatigue stack|each ranger discards their fatigue stack)$/i.test(s)) return /^each/i.test(s) ? [{ k: 'eachRanger', steps: [{ k: 'dropFatigue' }] }] : [{ k: 'dropFatigue' }]
	if (/^move (?:all|each) cards? within reach (?:to )?along the way$/i.test(s)) return [{ k: 'move', to: { r: 'each', f: { zone: 'reach' } }, area: 'along' }]
	if ((m = s.match(/^move (?:all|each) (beings?|features?|cards?) with (\d+) or (?:fewer|less) presence (?:to )?along the way$/i))) return [{ k: 'move', to: { r: 'each', f: { words: [singular(m[1].toLowerCase())], maxPresence: Number(m[2]) } }, area: 'along' }]
	if ((m = s.match(/^gain (\d+) \[(AWA|FIT|FOC|SPI)\](?: energy)? or (?:\d+ )?\[(AWA|FIT|FOC|SPI)\](?: energy)?$/i)))
		return [{ k: 'either', a: [{ k: 'energy', n: Number(m[1]), aspect: m[2].toUpperCase() as Aspect, gain: true }], b: [{ k: 'energy', n: Number(m[1]), aspect: m[3].toUpperCase() as Aspect, gain: true }], la: `Gain ${m[1]} ${m[2]}`, lb: `Gain ${m[1]} ${m[3]}` }]
	if ((m = s.match(new RegExp(`^add ${N}\\s*\\[progress\\] to the location or (?:to )?an? (\\w+) (along the way|within reach)$`, 'i')))) {
		const n = num(m[1])
		return [{ k: 'either', a: [{ k: 'addTok', what: 'progress', amt: { n }, to: { r: 'location' } }], b: [{ k: 'addTok', what: 'progress', amt: { n }, to: { r: 'choose', f: { words: [m[2].toLowerCase()], zone: /along/i.test(m[3]) ? 'along' : 'reach' } } }], la: `Add ${n} progress to the location`, lb: `Add ${n} progress to a ${m[2]} ${m[3]}` }]
	}
	// either: "Discard 2[progress] from this feature or suffer 1 injury"
	if ((m = s.match(/^(?:either )?(.+?) or (.+)$/i))) {
		const a = sentence(m[1])
		const b = sentence(m[2])
		if (a?.length && b?.length) return [{ k: 'either', a, b, la: cap(m[1]), lb: cap(m[2]) }]
	}
	if (/^this is in addition to the test's standard effect$/i.test(s)) return []
	// (Wrist-mounted Darter: a gear's being is picked once the test is over, with nothing in the way counted, so there is nothing left to dodge)
	if (/^dodge all cards between you and that being$/i.test(s)) return []
	// ---- Legacy of the Ancestors: illumination and power
	const machine: Filter = { words: ['machine', 'tech'] }
	if (/^for the remainder of this test, all areas (?:are|count as) illuminated$/i.test(s)) return [{ k: 'litTest' }]
	if (/^that \w+ gains illumination until the end of the turn$/i.test(s)) return [{ k: 'light', to: { r: 'that' } }]
	if ((m = s.match(new RegExp(`^add ${N} power to the machine with the least power$`, 'i')))) return [{ k: 'addTok', what: 'tokens', amt: { n: num(m[1]) }, to: { r: 'leastTok', f: { words: ['machine'] } } }]
	if (/^move 1 power from one machine to another$/i.test(s))
		return [
			{ k: 'remTok', what: 'tokens', amt: { n: 1 }, to: { r: 'choose', f: { words: ['machine'], hasTok: 1 } } },
			{ k: 'addTok', what: 'tokens', amt: { same: true }, to: { r: 'choose', f: { words: ['machine'], notThat: true } } },
		]
	if ((m = s.match(new RegExp(`^(add|discard) ${N} unique tokens? (?:to|from) (an?|another|an equipped|one of your equipped) (machine or tech|machine, tech, or gear|tech|gear)( for every (\\d+) effort)?$`, 'i')))) {
		const add = m[1].toLowerCase() === 'add'
		const f: Filter = { words: words(m[4].replace(/, or /, ' or ')) }
		if (/equipped/i.test(m[3])) f.mine = true
		if (/another/i.test(m[3])) f.notThat = true
		if (!add) f.hasTok = 1
		return [{ k: add ? 'addTok' : 'remTok', what: 'tokens', amt: m[5] ? { effort: true, per: Number(m[6]), mult: num(m[2]) } : { n: num(m[2]) }, to: { r: 'choose', f } }]
	}
	if (/^discard power up to your effort from this \w+ to add an equal number of unique tokens to a machine or tech$/i.test(s))
		return [
			{ k: 'remTok', what: 'tokens', amt: { effort: true }, to: { r: 'self' } },
			{ k: 'addTok', what: 'tokens', amt: { same: true }, to: { r: 'choose', f: { ...machine, notSelf: true } } },
		]
	if (/^add power to it equal to your effort$/i.test(s)) return [{ k: 'addTok', what: 'tokens', amt: { effort: true }, to: { r: 'self' } }]
	if ((m = s.match(/^move (this|this \w+) to that area$/i))) return [{ k: 'move', to: { r: 'self' }, area: 'sameAsThat' }]
	if ((m = s.match(new RegExp(`^add ${N}\\s*\\[(harm|progress)\\] to it and \\[(harm|progress)\\] to this \\w+ equal to (?:that \\w+|its)(?:'s)? presence$`, 'i'))))
		return [
			{ k: 'addTok', what: m[2].toLowerCase() as 'harm', amt: { n: num(m[1]) }, to: { r: 'that' } },
			{ k: 'addTok', what: m[3].toLowerCase() as 'harm', amt: { presence: 'that' }, to: { r: 'self' } },
		]
	if ((m = s.match(new RegExp(`^discard all \\[harm\\] and ${N} power from it$`, 'i'))))
		return [
			{ k: 'remTok', what: 'harm', amt: { all: true }, to: { r: 'self' } },
			{ k: 'remTok', what: 'tokens', amt: { n: num(m[1]) }, to: { r: 'self' } },
		]
	if ((m = s.match(new RegExp(`^draw ${N} ranger cards? for every (\\d+) effort$`, 'i')))) return [{ k: 'drawRanger', amt: { effort: true, per: Number(m[2]), mult: num(m[1]) } }]
	if ((m = s.match(/^gain \[(AWA|FIT|FOC|SPI)\] energy equal to your effort$/i))) return [{ k: 'energy', n: 0, byEffort: true, aspect: m[1].toUpperCase() as Aspect, gain: true }]
	if ((m = s.match(new RegExp(`^shuffle ${N} random cards from the path discard into the path deck$`, 'i')))) return [{ k: 'discardToDeck', n: num(m[1]) }]
	if (/^return all of your equipped gear to your hand$/i.test(s)) return [{ k: 'gearToHand' }]
	if ((m = s.match(/^resolve its \[(sun|mountain|crest)\] effect$/i))) return [{ k: 'resolveChallenge', sym: m[1].toLowerCase() as 'sun' }]
	if (/^attach this emotion to a different organ$/i.test(s)) return [{ k: 'attach', what: { r: 'self' }, to: { r: 'choose', f: { words: ['organ'] } } }]
	s = s.replace(/^(exhaust|ready) all (\w+?)s?( within reach| along the way)$/i, '$1 each $2$3').replace(/^each ranger whose \[ranger\] is here suffers/i, 'each ranger whose [ranger] is on this card suffers')
	s = s.replace(/^,?\s*once per day,\s*/i, '')
	if ((m = s.match(/^(?:read )?\[guide\]\s*([\d.]+)$/i))) return [{ k: 'guide', entry: m[1].replace(/\.$/, '') }]
	if ((m = s.match(/^read \[guide\]\s*([\d.]+)$/i))) return [{ k: 'guide', entry: m[1] }]
	if (/^soothe an equal (?:amount|number) of fatigue$/i.test(s)) return [{ k: 'soothe', amt: { same: true } }]
	if ((m = s.match(new RegExp(`^add ${N} (?!\\[)([a-z]+) to (this card|this \\w+) for every (\\d+) effort$`, 'i')))) return [{ k: 'addTok', what: 'tokens', amt: { effort: true, per: Number(m[4]), mult: num(m[1]) }, to: { r: 'self' } }]
	if ((m = s.match(/^move your \[ranger\] to (an? (?:active )?[\w' -]+?|the [\w' -]+? with the fewest \[ranger\] on it)(?: in play)?$/i)) && !/^(this|it|that)\b/i.test(m[1])) {
		const to = refOf(m[1].replace(/ with the fewest \[ranger\] on it$/i, '').replace(/^the /i, 'a '))
		if (to) return [{ k: 'rangerToken', to }]
	}
	if ((m = s.match(/^each ranger moves their \[ranger\] to (an? [\w' -]+?|the [\w' -]+? with the fewest \[ranger\] on it)$/i))) {
		const to = refOf(m[1].replace(/ with the fewest \[ranger\] on it$/i, '').replace(/^the /i, 'a '))
		if (to) return [{ k: 'rangerToken', to, each: true } as Step]
	}
	// decks beside the path deck
	if ((m = s.match(new RegExp(`^draw (?:${N} cards?|the top card) (?:from|of) the ([\\w' -]+?) deck$`, 'i'))) && !/^(path|ranger|challenge)$/i.test(m[2])) return [{ k: 'drawSide', deck: m[2], amt: { n: m[1] ? num(m[1]) : 1 } }]
	if ((m = s.match(/^scout cards from the top of the ([\w' -]+?) deck equal to your effort$/i))) return [{ k: 'scoutSide', deck: m[1], amt: { effort: true } }]
	if ((m = s.match(new RegExp(`^scout ${N} cards? (?:from|of) the ([\\w' -]+?) deck$`, 'i'))) && !/^(path|ranger|challenge)$/i.test(m[2])) return [{ k: 'scoutSide', deck: m[2], amt: { n: num(m[1]) } }]
	if ((m = s.match(/^place the top card of the ([\w' -]+?) deck on top of the path deck$/i))) return [{ k: 'sideToPath', deck: m[1] }]
	if ((m = s.match(/^shuffle (it|them|this \w+) into the ([\w' -]+?) deck$/i)) && !/^(path|ranger)$/i.test(m[2])) return [{ k: 'shuffleSide', deck: m[2], to: m[1].startsWith('this') ? { r: 'self' } : { r: 'that' } }]
	if ((m = s.match(new RegExp(`^record ${N} (\\w+?)s?$`, 'i')))) return [{ k: 'record', what: m[2].toLowerCase(), n: num(m[1]) }]
	if ((m = s.match(/^(?:choose|place) an? (.+?) (?:card )?(?:in|from) your ranger discard and (?:place it on top of your fatigue stack|add it to your hand)$/i)))
		return [{ k: 'discardTo', f: { words: words(m[1]) }, to: /hand/i.test(s) ? 'hand' : 'fatigue', pick: true }]
	if ((m = s.match(new RegExp(`^shuffle (?:the top card|up to ${N} cards?|${N} cards?) (?:of|from) your fatigue stack into your (?:ranger )?deck$`, 'i')))) return [{ k: 'fatigueToDeck', n: m[1] ? num(m[1]) : m[2] ? num(m[2]) : 1 }]
	if ((m = s.match(/^move (.+?),? (?:treating it as if it does not have ambush|without ambush)$/i))) {
		const to = refOf(m[1])
		if (to) return [{ k: 'move', to, noAmbush: true }]
	}
	if ((m = s.match(new RegExp(`^move (?:up to )?${N}\\s*\\[(progress|harm)\\] from (.+?) to (.+?)(?: in the same area)?$`, 'i')))) {
		const from = refOf(m[3])
		const to = refOf(m[4])
		if (from && to) return [{ k: 'moveTok', what: m[2].toLowerCase() as 'progress', from, to, n: num(m[1]) }]
	}
	if ((m = s.match(/^add 1\[(progress|harm)\] for every (\d+) effort to (.+)$/i))) {
		const to = refOf(m[3])
		if (to) return [{ k: 'addTok', what: m[1].toLowerCase() as 'progress', amt: { effort: true, per: Number(m[2]), mult: 1 }, to }]
	}
	if ((m = s.match(/^add (\w+?)s? equal to your effort to (this card|this \w+)$/i))) return [{ k: 'addTok', what: 'tokens', amt: { effort: true }, to: { r: 'self' } }]
	if ((m = s.match(/^(?:discard|remove) all (?!\[)(\w+) from (this card|this \w+)$/i))) return [{ k: 'remTok', what: 'tokens', amt: { all: true }, to: { r: 'self' } }]
	// guide
	if ((m = s.match(/^\[guide\]\s*([\d.]+)$/i))) return [{ k: 'guide', entry: m[1].replace(/\.$/, '') }]

	// "Add [progress] to it and [harm] to this feature, (both) equal to that prey's presence"
	const both = s.match(/^add \[(progress|harm)\] ?to (it|them|that \w+) and \[(progress|harm)\] to (this \w+|it|them),? (?:both )?equal to (.+)$/i)
	if (both) {
		const amt = amountOf('equal to ' + both[5])
		const r1 = refOf(both[2])
		const r2 = refOf(both[4])
		if (amt && r1 && r2)
			return [
				{ k: 'addTok', what: both[1].toLowerCase() as 'progress', amt, to: r1 },
				{ k: 'addTok', what: both[3].toLowerCase() as 'harm', amt, to: r2 },
			]
	}
	if ((m = s.match(/^add (?:an equal amount of|the same amount of) \[(progress|harm)\] to (.+)$/i))) {
		const to = refOf(m[2])
		if (to) return [{ k: 'addTok', what: m[1].toLowerCase() as 'harm', amt: { same: true }, to }]
	}
	if ((m = s.match(new RegExp(`^add ${N}\\s*\\[harm\\] to both this and the other (.+)$`, 'i'))))
		return [
			{ k: 'addTok', what: 'harm', amt: { n: num(m[1]) }, to: { r: 'self' } },
			{ k: 'addTok', what: 'harm', amt: { n: num(m[1]) }, to: { r: 'that' } },
		]
	s = s.replace(/\[(harm|progress)\] on this /i, '[$1] to this ')
	// "Add 1[harm] to a flora to add 3[progress] to a trail": pay, then the effect
	if ((m = s.match(/^(.+?) to (add|soothe|exhaust|move|draw|scout|heal|gain|ready|discard|search|suffer|return|attach|commit|dodge|spiritspeak) ?(.*)$/i)) && /^(add|discard|spend|suffer|exhaust|remove|use|return)\b/i.test(m[1])) {
		const a = sentence(m[1])
		const b = sentence(`${m[2]} ${m[3]}`.trim())
		if (a?.length && b?.length) {
			// what's paid for doesn't happen when the tokens aren't there
			const cost = a.length === 1 && a[0].k === 'remTok' && 'n' in a[0].amt ? a[0].amt.n : 0
			const steps: StepWhen[] = cost ? [...a, { ...b[0], when: { c: 'lastAmt', min: cost } } as StepWhen, ...b.slice(1)] : [...a, ...b]
			return may ? [{ k: 'either', a: steps, b: [], la: cap(s), lb: 'No thanks' }] : (steps as Step[])
		}
	}
	// add / remove progress & harm
	if ((m = s.match(/^add (.+?) to (both )?(this|it|them|that \w+|the location|this location|a [\w ]+|an [\w ]+|each [\w ]+|the active \w+ with the \w+ presence|[A-Z][\w ]+)(?: (?:equal to|for every).*)?$/i)) && /\[(progress|harm)\]/.test(m[1] + s)) {
		const what = /\[harm\]/.test(m[1]) ? 'harm' : 'progress'
		// "add [progress] to it and [harm] to this feature, both equal to X's presence"
		const both = s.match(/^add \[(progress|harm)\] ?to (\w+(?: \w+)?) and \[(progress|harm)\] to (this \w+|it|them),? both equal to (.+)$/i)
		if (both) {
			const amt = amountOf('equal to ' + both[5])!
			const r1 = refOf(both[2])
			const r2 = refOf(both[4])
			if (amt && r1 && r2)
				return [
					{ k: 'addTok', what: both[1] as 'progress', amt, to: r1 },
					{ k: 'addTok', what: both[3] as 'harm', amt, to: r2 },
				]
		}
		const two = s.match(new RegExp(`^add ${N}\\s*\\[(progress|harm)\\] to (that \\w+|it|this \\w+) and ${N}\\s*\\[(progress|harm)\\] to (this \\w+|that \\w+|[A-Z]?\\w+)$`, 'i'))
		if (two) {
			const r1 = refOf(two[3])
			const r2 = refOf(two[6]) ?? { r: 'self' as const }
			if (r1)
				return [
					{ k: 'addTok', what: two[2].toLowerCase() as 'progress', amt: { n: num(two[1]) }, to: r1 },
					{ k: 'addTok', what: two[5].toLowerCase() as 'harm', amt: { n: num(two[4]) }, to: r2 },
				]
		}
		const amt = amountOf(s)
		const target = s
			.replace(/^add .*?\] ?(?:on |to )?/i, '')
			.replace(/^to /i, '')
			.replace(/ (equal to|for every).*$/i, '')
			.trim()
		const to = target ? refOf(target) : null
		if (amt && to) return [{ k: 'addTok', what, amt, to }]
		if (amt && /^add \[(progress|harm)\] equal to your effort$/i.test(s)) return [{ k: 'addTok', what, amt, to: { r: 'target' } }]
		return null
	}
	if ((m = s.match(/^add \[(progress|harm)\] equal to (.+?) to (.+)$/i))) {
		const amt = amountOf('equal to ' + m[2])
		const to = refOf(m[3])
		if (amt && to) return [{ k: 'addTok', what: m[1] as 'harm', amt, to }]
	}
	if ((m = s.match(new RegExp(`^(?:discard|remove|spend) (${N}|all)\\s*\\[(progress|harm)\\] from (.+)$`, 'i')))) {
		const to = refOf(m[4])
		if (to) return [{ k: 'remTok', what: m[3].toLowerCase() as 'harm', amt: m[1] === 'all' ? { all: true } : { n: num(m[1]) }, to }]
	}
	if ((m = s.match(/^(?:discard|remove) all \[(progress|harm)\] from (.+)$/i))) {
		const to = refOf(m[2])
		if (to) return [{ k: 'remTok', what: m[1] as 'harm', amt: { all: true }, to }]
	}
	// named tokens on this card
	if ((m = s.match(new RegExp(`^add ${N} (?!\\[)([a-z]+) (?:token )?to (this card|this \\w+|it|the location|this location|the weather)$`, 'i')))) {
		const to = refOf(m[3]) ?? { r: 'self' as const }
		return [{ k: 'addTok', what: 'tokens', amt: { n: num(m[1]) }, to }]
	}
	if ((m = s.match(new RegExp(`^(?:discard|remove) ${N} (?!\\[)([a-z]+) (?:token )?from (this card|this \\w+|the location|this location)( for every (\\d+) effort)?$`, 'i')))) {
		const to = refOf(m[3]) ?? { r: 'self' as const }
		return [{ k: 'remTok', what: 'tokens', amt: m[4] ? { effort: true, per: Number(m[5]), mult: num(m[1]) } : { n: num(m[1]) }, to }]
	}
	if ((m = s.match(new RegExp(`^(?:discard|remove) ${N} tokens? from (?:one of your equipped |an? )(\\w+)$`, 'i')))) return [{ k: 'remTok', what: 'tokens', amt: { n: num(m[1]) }, to: { r: 'choose', f: { words: [singular(m[2])] } } }]
	if ((m = s.match(/^add (\d+) (\w+) to this card$/i))) return [{ k: 'addTok', what: 'tokens', amt: { n: Number(m[1]) }, to: { r: 'self' } }]
	if ((m = s.match(new RegExp(`^add ${N} tokens? to (the attached \\w+|an? [\\w ]+?)$`, 'i')))) {
		const to = /attached/.test(m[2]) ? ({ r: 'host' } as Ref) : ({ r: 'choose', f: { words: words(m[2].replace(/ card$/, '')) } } as Ref)
		return [{ k: 'addTok', what: 'tokens', amt: { n: num(m[1]) }, to }]
	}
	// "discard 1 power from it / from an attached organ / from each card in play", "discard 1 token from an insect in play"
	if ((m = s.match(new RegExp(`^(?:discard|remove) ${N} (?!\\[)(?:unique )?([a-z]+) from (it|them|the attached [\\w ]+|(?:an?|another|each) [\\w ]+?|an equipped \\w+|an? \\w+ you have equipped)( for every (\\d+) effort)?$`, 'i'))) && !/^(cards?|energy)$/i.test(m[2])) {
		const own = m[3].match(/^an? (?:equipped (\w+)|(\w+) you have equipped)$/i)
		const to: Ref | null = own ? { r: 'choose', f: { words: [(own[1] ?? own[2]).toLowerCase()], mine: true, hasTok: 1 } } : /^the attached/i.test(m[3]) ? { r: 'host' } : refOf(m[3])
		if (to?.r === 'choose') to.f.hasTok = 1
		if (to) return [{ k: 'remTok', what: 'tokens', amt: m[4] ? { effort: true, per: Number(m[5]), mult: num(m[1]) } : { n: num(m[1]) }, to }]
	}
	if ((m = s.match(new RegExp(`^discard ${N} ([a-z]+) for every (\\d+) effort$`, 'i'))) && !/^(cards?|energy)$/i.test(m[2])) return [{ k: 'remTok', what: 'tokens', amt: { effort: true, per: Number(m[3]), mult: num(m[1]) }, to: { r: 'self' } }]
	if ((m = s.match(new RegExp(`^exhaust an? (\\w+) for every (\\d+) effort$`, 'i')))) return [{ k: 'chooseSome', f: { words: [m[1].toLowerCase()], ready: true }, amt: { effort: true, per: Number(m[2]), mult: 1 } }, { k: 'exhaust', to: { r: 'that' } }]
	// flip when tokens run out / pile up
	if (/^if there (?:are|is) no \w+(?: tokens?)?(?: remaining)?(?: on this card)?,? flip (?:this card|it)$/i.test(s)) return [{ k: 'flipIf', max: 0 }]
	if ((m = s.match(/^if there (?:are|is) (\d+) or more \w+(?: tokens?)?(?: on this card)?,? flip (?:this card|it)$/i))) return [{ k: 'flipIf', min: Number(m[1]) }]

	// exhaust / ready / discard / flip
	if ((m = s.match(/^(exhaust|ready|discard|flip) (.+)$/i))) {
		const verb = m[1].toLowerCase() as 'exhaust' | 'ready' | 'discard' | 'flip'
		if (/^your role$/i.test(m[2])) return verb === 'exhaust' ? [{ k: 'exhaustRole' }] : null
		if (verb === 'exhaust' && (m = m[2].match(new RegExp(`^${N} of your equipped gear$`, 'i')))) return [{ k: 'exhaustGear', n: num(m[1]) }]
		const rest = s.replace(/^\w+ /, '')
		if (verb === 'discard' && /^an equipped gear$/i.test(rest)) return [{ k: 'discardGear' }]
		if (verb === 'discard' && (m = rest.match(new RegExp(`^${N} (?:\\[(AWA|FIT|FOC|SPI)\\] )?energy$`, 'i')))) return [{ k: 'discardEnergy', n: num(m[1]), aspect: m[2]?.toUpperCase() as Aspect }]
		if (verb === 'flip' && /^this card( faceup)?$/i.test(rest)) return [{ k: 'flip', to: { r: 'self' } }]
		const nm = rest.match(new RegExp(`^${N} (.+)$`, 'i'))
		const to = refOf(rest) ?? (nm ? refOf('a ' + nm[2]) : null)
		if (to) return [{ k: verb, to }]
		return null
	}
	// moving cards
	if ((m = s.match(/^move (this|it|this \w+) within reach of another ranger$/i))) return [{ k: 'move', to: refOf(m[1])!, area: 'other' as const, ranger: 'other' } as Step]
	if ((m = s.match(/^move (.+?)(?: (within reach|along the way|to another area|to the same area as (?:that|the) \w+))?$/i)) && !/\[ranger\]/.test(m[1])) {
		const to = m[1].toLowerCase() === 'each being that is within reach' ? ({ r: 'each', f: { words: ['being'], zone: 'reach' } } as Ref) : refOf(m[1])
		const a = m[2]?.toLowerCase()
		const area = !a ? undefined : a === 'within reach' ? 'reach' : a === 'along the way' ? 'along' : a === 'to another area' ? 'other' : 'sameAsThat'
		if (to) return [{ k: 'move', to, area }]
	}
	if ((m = s.match(/^move all (\w+) along the way$/i))) return [{ k: 'move', to: { r: 'each', f: { words: [singular(m[1])] } }, area: 'along' }]
	if ((m = s.match(/^(shuffle) (this|it|this \w+|them) into the path deck$/i))) return [{ k: 'shuffleIn', to: refOf(m[2])! }]
	if ((m = s.match(/^shuffle each (\w+) in play into the path deck$/i))) return [{ k: 'shuffleIn', to: { r: 'each', f: { words: [singular(m[1])] } } }]
	if ((m = s.match(/^place (this|it|this \w+) on top of the path deck$/i))) return [{ k: 'topOfPath', to: refOf(m[1])! }]
	if ((m = s.match(/^attach (this|it|this being|this \w+) (facedown )?to (it|your role|that \w+|the location|this \w+|an? \w+)$/i)))
		return [{ k: 'attach', what: refOf(m[1])!, to: refOf(m[3])!, faceDown: !!m[2] }]

	// Ranger resources
	if ((m = s.match(new RegExp(`^(each ranger )?suffers? ${N} (fatigue|injur(?:y|ies))(?: as .*)?$`, 'i'))))
		return [{ k: /fatigue/i.test(m[3]) ? 'fatigue' : 'injury', amt: { n: num(m[2]) }, who: m[1] ? 'each' : 'you' }]
	if ((m = s.match(new RegExp(`^each ranger (?:with their|whose) \\[ranger\\] (?:is |was )?on (?:this|that) \\w+ suffers ${N} (fatigue|injur(?:y|ies))$`, 'i'))))
		return [{ k: /fatigue/i.test(m[2]) ? 'fatigue' : 'injury', amt: { n: num(m[1]) }, who: 'onSelf' }]
	if ((m = s.match(new RegExp(`^choose a ranger\\. that ranger soothes ${N} fatigue$`, 'i')))) return [{ k: 'soothe', amt: { n: num(m[1]) }, who: 'choose' }]
	if ((m = s.match(new RegExp(`^(?:if this \\w+ is within reach of a ranger, )?that ranger suffers ${N} (fatigue|injur(?:y|ies))$`, 'i'))))
		return [{ k: /fatigue/i.test(m[2]) ? 'fatigue' : 'injury', amt: { n: num(m[1]) }, who: 'that' }]
	if ((m = s.match(new RegExp(`^soothe (${N}|all of your) fatigue(?: for every (\\d+) effort)?$`, 'i'))))
		return [{ k: 'soothe', amt: m[3] ? { effort: true, per: Number(m[3]), mult: num(m[2]) } : /all/.test(m[1]) ? { n: 99 } : { n: num(m[2]) } }]
	if (/^soothe fatigue equal to your effort$/i.test(s)) return [{ k: 'soothe', amt: { effort: true } }]
	if ((m = s.match(new RegExp(`^heal ${N} injur(?:y|ies)$`, 'i')))) return [{ k: 'heal', amt: { n: num(m[1]) } }]
	if (/^heal all of your injuries$/i.test(s)) return [{ k: 'heal', amt: { n: 9 } }]
	if ((m = s.match(new RegExp(`^draw ${N} (?:additional )?(ranger|path) cards?$`, 'i')))) return [{ k: /ranger/i.test(m[2]) ? 'drawRanger' : 'drawPath', amt: { n: num(m[1]) } }]
	if ((m = s.match(new RegExp(`^scout ${N} (path|ranger|challenge) cards?( for every effort)?$`, 'i'))))
		return [{ k: m[2].toLowerCase() === 'path' ? 'scoutPath' : m[2].toLowerCase() === 'ranger' ? 'scoutRanger' : 'scoutChallenge', amt: m[3] ? { effort: true, mult: num(m[1]) } : { n: num(m[1]) } }]
	if ((m = s.match(/^scout (path|ranger) cards equal to your effort$/i))) return [{ k: m[1].toLowerCase() === 'path' ? 'scoutPath' : 'scoutRanger', amt: { effort: true } }]
	if ((m = s.match(/^(it|they|this \w+|that \w+|this card) fatigues? you$/i))) return [{ k: 'fatiguesYou', from: refOf(m[1])! }]

	// Ranger token
	if ((m = s.match(/^move your \[ranger\] to (this|it|this \w+|that \w+)$/i))) return [{ k: 'rangerToken', to: refOf(m[1])! }]
	if (/^(?:remove|return) your \[ranger\] (from this \w+|to your role)$/i.test(s)) return [{ k: 'rangerToken', to: { r: 'roleToken' } }]

	// searching
	if ((m = s.match(/^search the path deck( and discard)? for (?:the next |a |an )?(.+?)(?: and (discard it|put (?:it|them|her|him) into play))?$/i)))
		return [{ k: 'searchPath', f: { words: words(m[2]) }, then: m[3] && /discard/i.test(m[3]) ? 'discard' : 'play', alsoDiscard: !!m[1] }]
	if ((m = s.match(/^search the path discard and deck for (?:the next |a |an )?(.+?)(?: and put (?:it|them) into play)?$/i))) return [{ k: 'searchPath', f: { words: words(m[1]) }, then: 'play', alsoDiscard: true }]
	if ((m = s.match(new RegExp(`^search the ([A-Z][\\w -]*?) set for (?:${N} )?(.+?)(?: and (shuffle (?:it|them) into (?:the )?path deck|put (?:it|them|her|him) into play))?$`, 'i'))))
		return [{ k: 'searchSet', set: m[1], f: { words: words(m[3]) }, then: m[4] && /shuffle/i.test(m[4]) ? 'shuffle' : 'play', n: m[2] ? num(m[2]) : 1 }]

	if ((m = s.match(/^each ranger exhausts their role$/i))) return [{ k: 'exhaustRole', who: 'each' }]
	if (/^each ranger moves their \[ranger\] to (it|this \w+)$/i.test(s)) return [{ k: 'rangerToken', to: { r: 'self' }, each: true } as Step]
	if (/^choose a ranger$/i.test(s)) return []
	if (/^spiritspeak$/i.test(s)) return [{ k: 'spiritspeak' }]
	if (/^perform a spirit speaker test$/i.test(s)) return [{ k: 'spiritTest' }]
	if ((m = s.match(/^search your (?:ranger )?deck for an? (.+?) and add it to your hand$/i))) return [{ k: 'searchDeck', f: { words: words(m[1]) } }]
	if ((m = s.match(new RegExp(`^(spend|gain) ${N} (?:\\[(AWA|FIT|FOC|SPI)\\] )?energy(?: of any type)?$`, 'i'))))
		return [{ k: 'energy', n: num(m[2]), aspect: m[3]?.toUpperCase() as Aspect | undefined, gain: m[1].toLowerCase() === 'gain' }]
	if ((m = s.match(new RegExp(`^gain ${N} \\[?(AWA|FIT|FOC|SPI)\\]?$`, 'i')))) return [{ k: 'energy', n: num(m[1]), aspect: m[2].toUpperCase() as Aspect, gain: true }]
	if ((m = s.match(/^move all \[(progress|harm)\] from (.+?) to (.+)$/i))) {
		const from = refOf(m[2])
		const to = refOf(m[3])
		if (from && to) return [{ k: 'moveTok', what: m[1].toLowerCase() as 'progress', from, to }]
	}
	if ((m = s.match(new RegExp(`^that ranger (soothes|suffers|draws) ${N} (fatigue|injur(?:y|ies)|ranger cards?)$`, 'i'))))
		return [{ k: m[1].toLowerCase() === 'soothes' ? 'soothe' : m[1].toLowerCase() === 'draws' ? 'drawRanger' : /fatigue/i.test(m[3]) ? 'fatigue' : 'injury', amt: { n: num(m[2]) }, who: 'choose' }]
	if ((m = s.match(/^draw (\d+) challenge card and do the following based on the challenge icon on that card:?$/i))) return [{ k: 'manual', text: '' }]
	// "Each Ranger soothes 1 fatigue and gains 1 [FOC] energy" → the same, once for each Ranger
	if ((m = s.match(/^each ranger (.+)$/i))) {
		const you = m[1]
			.replace(/\b(soothe|suffer|draw|discard|gain|return|search|exhaust|reveal|move|add|place|scout|heal)(e?s)\b/gi, '$1')
			.replace(/\btheir\b/gi, 'your')
			.replace(/\bthey\b/gi, 'you')
		const parts = you.split(/,? and (?=(?:soothe|suffer|draw|discard|gain|return|exhaust|move|add|place|scout|heal)\b)/i)
		const st = parts.map((x) => sentence(x))
		if (st.length && st.every((x) => x?.length && !x.some((y) => y.k === 'manual'))) return [{ k: 'eachRanger', steps: st.flat() as StepWhen[] }]
	}
	return null
}

// ------------------------------------------------------------------ conditions

export function condition(raw: string): Cond | null {
	const c = condition0(raw)
	return c && c.c === 'exists' && c.f.words?.some((w) => overreach(w)) ? null : c
}
function condition0(raw: string): Cond | null {
	const s = raw
		.trim()
		.replace(/^if\s+/i, '')
		.replace(/[.,]$/, '')
		.replace(/\bisn't\b/i, 'is not')
		.replace(/\b(two|three|four|five) or more\b/i, (_, w: string) => `${num(w)} or more`)
		.trim()
	let m: RegExpMatchArray | null
	// "this being is illuminated or if you have 2 or more fatigue" / "within reach is not illuminated and there is no active …"
	if (/ or if /i.test(s)) {
		const any = s.split(/ or if /i).map((p) => condition(p))
		if (any.every(Boolean)) return { c: 'or', any: any as Cond[] }
	}
	if (/illuminated and there /i.test(s)) {
		const all = s.split(/ and (?=there )/i).map((p) => condition(p))
		if (all.every(Boolean)) return { c: 'and', all: all as Cond[] }
	}
	if ((m = s.match(/^(this|this \w+|it|that \w+|the location|within reach|along the way) is (not )?illuminated$/i))) {
		const w = m[1].toLowerCase()
		return { c: 'lit', who: w === 'the location' ? 'location' : w === 'within reach' ? 'reach' : w === 'along the way' ? 'along' : /^this/.test(w) ? 'self' : 'that', negate: !!m[2] }
	}
	if ((m = s.match(/^you (did not travel|traveled) to this location from ([A-Z][\w' ]+)$/))) return { c: 'from', name: m[2], negate: /not/.test(m[1]) }
	if ((m = s.match(/^that (?:feature|being|card) is an? (\w+)$/i))) return { c: 'thatIs', f: { words: words(m[1]) } }
	if ((m = s.match(/^this \w+ has an attached (\w+)$/i))) return { c: 'selfHas', f: { words: words(m[1]) } }
	if ((m = s.match(/^this \w+ is attached to ([A-Z][\w' ]+)$/))) return { c: 'attachedTo', name: m[1] }
	if ((m = s.match(/^you have an equipped (\w+)$/i))) return { c: 'exists', f: { words: words(m[1]), mine: true }, bind: false }
	if ((m = s.match(/^you have less \[?(AWA|FIT|FOC|SPI)\]? energy than this \w+'s presence$/i))) return { c: 'energyLess', aspect: m[1].toUpperCase() as Aspect }
	if (/^this \w+ has more \[ranger\] than power$/i.test(s)) return { c: 'crowded' }
	if (/^there is an odd number of \[(progress|harm)\] on this \w+$/i.test(s)) return { c: 'selfTok', what: /harm/i.test(s) ? 'harm' : 'progress', odd: true }
	if ((m = s.match(/^there is an active card with (\d+) or more presence$/i))) return { c: 'exists', f: { active: true, path: true, notSelf: true, minPresence: Number(m[1]) }, bind: true }
	if (/^you cannot$/i.test(s)) return { c: 'lastAmt', max: 0 }
	if ((m = s.match(/^at least (\d+)\[(?:progress|harm)\] was discarded$/i))) return { c: 'lastAmt', min: Number(m[1]) }
	// "a and b"
	if (/, and | and you have /i.test(s)) {
		const parts = s.split(/,? and (?=you have|there is|this|a ranger|your)/i)
		if (parts.length > 1) {
			const all = parts.map((p) => condition(p))
			if (all.every(Boolean)) return { c: 'and', all: all as Cond[] }
		}
	}
	if ((m = s.match(/^(?:your|the group's) effort (?:is|was) (\d+) or more$/i))) return { c: 'effortAtLeast', n: Number(m[1]) }
	if ((m = s.match(/^(?:your|the group's) effort (?:is|was) less than (\d+)$/i))) return { c: 'effortAtLeast', n: Number(m[1]), below: true }
	if ((m = s.match(/^(\d+) or fewer cards were added to the path deck this way$/i))) return { c: 'lastAmt', max: Number(m[1]) }
	if ((m = s.match(/^you are (not )?(?:currently )?using (\w+) terrain$/i))) return { c: 'terrain', name: m[2].toLowerCase(), negate: !!m[1] }
	if ((m = s.match(/^the path discard has (no|\d+ or more) cards?$/i))) return m[1].toLowerCase() === 'no' ? { c: 'pathDiscard', max: 0 } : { c: 'pathDiscard', min: Number(m[1].split(' ')[0]) }
	if ((m = s.match(/^the weather is (not |neither )?(inclement|hot|cold|underground|environment)(?: nor (inclement|hot|cold))?$/i)))
		return m[3] ? { c: 'not', x: { c: 'or', any: [{ c: 'weather', trait: m[2].toLowerCase() }, { c: 'weather', trait: m[3].toLowerCase() }] } } : { c: 'weather', trait: m[2].toLowerCase(), negate: !!m[1] }
	if ((m = s.match(/^the weather is (not )?([A-Z][\w' ]+?)(?: or ([A-Z][\w' ]+?))?$/))) return { c: 'weather', names: [m[2], ...(m[3] ? [m[3]] : [])], negate: !!m[1] }
	if ((m = s.match(/^it is (not )?([A-Z][\w' ]+?)$/)) && /^(Enveloping Silence|Pristine Snow|Blizzard|Wild Growth|Pollen Clouds|Acidic Ichor)$/.test(m[2])) return { c: 'weather', names: [m[2]], negate: !!m[1] }
	if ((m = s.match(/^this \w+ is within reach of (?:a|any) ranger$/i))) return { c: 'selfZone', zone: 'reach' }
	if (/^you suffered fatigue during this test$/i.test(s)) return { c: 'fatiguedTest' }
	if (/^you failed this test$/i.test(s)) return { c: 'failedTest' }
	if ((m = s.match(/^(?:it|that \w+) is (within reach|along the way)$/i))) return { c: 'thatZone', zone: /reach/i.test(m[1]) ? 'reach' : 'along' }
	if ((m = s.match(/^it is (not )?a Ranger's turn$/i))) return { c: 'turns', negate: !!m[1] }
	if ((m = s.match(/^you are (not )?spiritspeaking$/i))) return { c: 'spiritspeaking', negate: !!m[1] }
	if ((m = s.match(/^(.+?) is the current location$/i))) return { c: 'location', name: m[1] }
	if ((m = s.match(/^you are interacting with an? (.+)$/i))) return { c: 'targetIs', f: { words: words(m[1]) } }
	if ((m = s.match(/^your \[ranger\] is on an? (.+)$/i))) return { c: 'tokenOn', f: { words: words(m[1]) } }
	if (/^this test added \[progress\]$/i.test(s)) return { c: 'addedProgress' }
	if ((m = s.match(/^there (?:is|are) (no|an?|another|other|)\s*(active |exhausted |ready )?(.+?)(?: (in play|along the way|within reach))?$/i)) && !/^\d/.test(m[3])) {
		const f: Filter = { words: words(m[3]) }
		const st = m[2]?.trim().toLowerCase()
		if (st === 'active') f.active = true
		if (st === 'exhausted') f.exhausted = true
		if (st === 'ready') f.ready = true
		if (/another|other/i.test(m[1]) || /\bother\b/i.test(m[3])) f.notSelf = true
		if (/\bactive\b/i.test(m[3])) f.active = true
		if (m[4] === 'along the way') f.zone = 'along'
		if (m[4] === 'within reach') f.zone = 'reach'
		if (/ with any \[harm\]$/i.test(m[3])) {
			f.words = words(m[3].replace(/ with any \[harm\]$/i, ''))
			f.harm = 1
		}
		if (/^(card|cards|being|feature)$/i.test(m[3].trim())) f.words = [singular(m[3].trim().toLowerCase())]
		return { c: 'exists', f, negate: m[1].toLowerCase() === 'no', bind: m[1].toLowerCase() !== 'no' }
	}
	if ((m = s.match(/^(.+?) is not in play$/i))) return { c: 'exists', f: { words: words(m[1]) }, negate: true, bind: false }
	if ((m = s.match(/^there are no (.+?) in play$/i))) {
		return { c: 'exists', f: { words: words(m[1]) }, negate: true, bind: false }
	}
	if ((m = s.match(/^there are (\d+) or more (active )?(.+?)( in play)?$/i))) {
		const f: Filter = { words: words(m[3]) }
		if (m[2]) f.active = true
		return { c: 'exists', f, atLeast: Number(m[1]), bind: true }
	}
	if ((m = s.match(/^(?:this|it|this \w+) is (not )?(within reach|along the way)$/i))) return { c: 'selfZone', zone: /reach/.test(m[2]) ? 'reach' : 'along', negate: !!m[1] }
	if ((m = s.match(/^(?:this \w+|it) has (\d+) or more \[(harm|progress)\]$/i)) || (m = s.match(/^there (?:is|are) (\d+) or more \[(harm|progress)\] on this \w+$/i)))
		return { c: 'selfTok', what: m[2] as 'harm', min: Number(m[1]) }
	if ((m = s.match(/^there (?:is|are) (\d+) or more (?!\[)(\w+)(?: tokens?)? on this \w+$/i))) return { c: 'selfTok', what: 'tokens', min: Number(m[1]) }
	if ((m = s.match(/^there (?:is|are) no (?!\[)(\w+)(?: tokens?)?(?: remaining)? on this \w+$/i))) return { c: 'selfTok', what: 'tokens', max: 0 }
	if ((m = s.match(/^there (?:is|are) (\d+) or more (?!\[)(\w+)(?: tokens?)? on (?:the|this) location$/i))) return { c: 'locTok', min: Number(m[1]) }
	if ((m = s.match(/^there (?:is|are) no (?!\[)(\w+)(?: tokens?)? on (?:the|this) location$/i))) return { c: 'locTok', max: 0 }
	if ((m = s.match(/^you have (\d+) or more fatigue$/i))) return { c: 'youFatigue', min: Number(m[1]) }
	if (/^a ranger is injured$/i.test(s)) return { c: 'injured' }
	if ((m = s.match(/^(?:your|a|s) \[ranger\] is (not )?on this \w+$/i))) return { c: 'tokenOnSelf', negate: !!m[1] }
	if ((m = s.match(/^this \w+ is (not )?attached(?: to a being)?$/i))) return { c: 'selfAttached', negate: !!m[1] }
	if ((m = s.match(/^(.+?) is in play$/i))) return { c: 'exists', f: { words: words(m[1]) }, bind: true }
	return null
}

/** A whole effect line (challenge effect, test result, clear, refresh…). */
export function effect(rawIn: string): Effect {
	const t = normalize(rawIn)
	// Legacy of the Ancestors: "Powered [2]: …" resolves only with that much power on the card
	const pw = t.match(/^Powered \[(\d+|ranger|per_ranger)\]:\s*(.+)$/i)
	if (pw) {
		const e = effect(pw[2])
		const need: Cond = { c: 'powered', n: /^\d+$/.test(pw[1]) ? Number(pw[1]) : 'rangers' }
		return { ...e, text: t, cond: e.cond ? { c: 'and', all: [need, e.cond] } : need }
	}
	const text = t
	let condText: string | undefined
	let body = t
	const ci = t.indexOf('⏩')
	if (ci >= 0) {
		condText = t.slice(0, ci).trim()
		body = t.slice(ci + 1).trim()
	}
	let cond: Cond | undefined
	let pre: StepWhen[] = []
	let auto = true
	const VERB = '(?:add|exhaust|ready|draw|soothe|suffer|heal|move|discard|scout|search|attach|remove|return|shuffle|place|flip|record|each ranger)'
	const clauses = (b: string) =>
		b
			.split(new RegExp(`,? and (?=${VERB}\\b)|,\\s+(?=${VERB}\\b)`, 'i'))
			.map((p) => p.trim())
			.filter(Boolean)
	const parseSteps = (b: string): StepWhen[] => {
		const out: StepWhen[] = []
		const sentences = b
			.replace(/path deck and discard/gi, 'path deck+discard')
			.replace(/path discard and deck/gi, 'path deck+discard')
			.replace(/\[guide\]\s*([\d.]+)/g, ' [guide] $1.')
			.split(/\.\s+|\.$|,\s*then,?\s+|;\s*|\s+then,?\s+(?=[a-z])/i)
			.map((p) => p.trim().replace(/path deck\+discard/gi, 'path deck and discard'))
			.filter(Boolean)
		for (const sen of sentences) {
			let when: Cond | undefined
			let body = sen
			const ic = sen.match(/^if (.+?),\s*(.+)$/i)
			if (ic && !/^if there (?:are|is) (no|\d+ or more) \w+(?: tokens?)?(?: remaining)?(?: on this card)?,? flip/i.test(sen)) {
				const c = condition(ic[1])
				if (c) {
					when = c
					body = ic[2]
				} else {
					auto = false
					out.push({ k: 'manual', text: sen })
					continue
				}
			}
			const whole = sentence(body)
			const parts = whole ? [whole] : clauses(body).map((x) => sentence(x) ?? ([{ k: 'manual', text: x }] as StepWhen[]))
			for (const st of parts)
				for (const x of st) {
					if (x.k === 'manual') auto = false
					out.push(when ? ({ ...x, when } as StepWhen) : x)
				}
		}
		return out
	}
	if (condText) {
		// "If there is an active predator, exhaust it" → condition + pre-steps
		const m = condText.match(/^if (.+?)(?:,\s*(.+))?$/i)
		if (m) {
			const c = condition(m[1])
			if (c) cond = c
			else {
				cond = { c: 'ask', text: m[1] }
			}
			if (m[2]) pre = parseSteps(m[2])
		} else pre = parseSteps(condText)
	} else {
		const m = body.match(/^if (.+?),\s*(.+)$/i)
		if (m && !/flip (this card|it)$/i.test(body)) {
			const c = condition(m[1])
			if (c) {
				cond = c
				body = m[2]
			}
		}
	}
	const steps = parseSteps(body)
	return { text, cond, pre, steps, auto }
}


