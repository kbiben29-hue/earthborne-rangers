// Making a Ranger, for beginners: the builder's steps in plain words, what each background and specialty is like, and "Pick for me".
// (The rules are in campaign.ts: buildProblems, withAspect.)
import { ASPECTS, card, PREBUILT, type Aspect, type CardDef } from '../data/data'
import { BACKGROUNDS, EXPANSION_BACKGROUNDS, EXPANSION_SPECIALTIES, isExpert, meetsAspect, rangerSet, roles, SPECIALTIES, type Build } from '../campaign/campaign'

export type StepKey = 'aspect' | 'personality' | 'background' | 'specialty' | 'role' | 'outside' | 'name'
export interface MakeStep {
	key: StepKey
	/** On the Next button: "Next: your role". */
	short: string
	title: string
	/** The explanation, shown while the guide is on. */
	body: string
	/** What to do, always shown. */
	todo: string
}
export const MAKE_STEPS: MakeStep[] = [
	{
		key: 'aspect',
		short: 'aspects',
		title: 'Your aspects',
		body: 'Aspects are what your Ranger is good at. The numbers are the energy you get each round, so you do most with your highest one. They also decide which cards you may take: a card marked 2 FIT needs at least 2 Fitness.',
		todo: 'Tap one card. Not sure? 3 Fitness is a gentle start.',
	},
	{
		key: 'personality',
		short: 'personality',
		title: 'Your personality',
		body: 'These cards are never put on the table. During a test you add one from your hand, and each symbol on it that matches the test is 1 more effort. You take one for each aspect.',
		todo: 'Tap one card in each colour.',
	},
	{
		key: 'background',
		short: 'background',
		title: 'Your background',
		body: 'Who you were before you became a Ranger. It gives you a third of your deck, so choose what sounds fun to do.',
		todo: 'Tap a background, then 5 of its cards.',
	},
	{
		key: 'specialty',
		short: 'specialty',
		title: 'Your specialty',
		body: 'What you trained for as a Ranger. It gives you another third of your deck, and in the next step your role.',
		todo: 'Tap a specialty, then 5 of its cards.',
	},
	{
		key: 'role',
		short: 'role',
		title: 'Your role',
		body: 'Your role card is you. It is not in your deck: it stays on the table from the start of every day, and you can use its ability once a round.',
		todo: 'Tap the ability you like best.',
	},
	{
		key: 'outside',
		short: 'outside interest',
		title: 'Your outside interest',
		body: 'One last card, from any background or specialty that isn’t yours. Use it for something your deck can’t do yet. Expert cards aren’t allowed here, so they aren’t shown.',
		todo: 'Tap one card.',
	},
	{
		key: 'name',
		short: 'name',
		title: 'Meet your Ranger',
		body: 'This is your whole deck: two of each card, 30 in all. Nothing is final. During the campaign you find rewards and can swap them in between days.',
		todo: 'Give your Ranger a name.',
	},
]

/** What the highest aspect makes you good at. */
export const ASPECT_WORDS: Record<Aspect, { name: string; about: string }> = {
	AWA: { name: 'Awareness', about: 'slipping past animals (Avoid)' },
	FIT: { name: 'Fitness', about: 'getting around the Valley (Traverse)' },
	FOC: { name: 'Focus', about: 'finding the card you need (Remember)' },
	SPI: { name: 'Spirit', about: 'befriending animals and people (Connect)' },
}

/** What a background or specialty is like to play. */
export const SET_WORDS: Record<string, string> = {
	Artisan: 'Makes gear work harder: more uses, more room, copies.',
	Forager: 'Turns plants into food, healing and energy.',
	Shepherd: 'Calms, moves and heals animals. Has animal friends.',
	Traveler: 'Boots, trail food and moments you can play again.',
	'Tale Spinner': 'Tells tales and plays music to lift tired Rangers.',
	Artificer: 'A table full of clever machines and tools.',
	Conciliator: 'Makes friends in the wild and keeps danger calm.',
	Explorer: 'Finds the way: trails, scouting and easy travel.',
	Shaper: 'Shapes the wild itself. More to keep track of.',
	'Spirit Speaker': 'Calls on spirits for help. More to keep track of.',
}

/** The ready-made Rangers, the easiest first. */
export const READY_WORDS: Record<string, string> = {
	UndauntedSeeker: 'Goes far and fast. The Ranger from the tutorial: a good first choice.',
	VoiceoftheElders: 'Befriends animals and people, and keeps them safe.',
	MasterfulEngineer: 'Always has the right gear on the table.',
	AdherentoftheFirstIdeal: 'Shapes plants and earth. More to keep track of.',
}

export const isConduit = (c: CardDef) => /\bConduit\b/.test(c.traits ?? '')
export const isManifestation = (c: CardDef) => /\bManifestation\b/.test(c.traits ?? '')
/** Manifestations chosen, but nothing to play them with. */
export const needsConduit = (b: Build) => {
	const cs = [...b.specialtyCards, ...(b.outside ? [b.outside] : [])].map(card)
	return cs.some(isManifestation) && !cs.some(isConduit)
}

export const backgrounds = (sov: boolean) => [...BACKGROUNDS, ...(sov ? EXPANSION_BACKGROUNDS : [])]
export const specialties = (sov: boolean) => [...SPECIALTIES, ...(sov ? EXPANSION_SPECIALTIES : [])]
const fits = (b: Build) => (c: CardDef) => !b.aspect || meetsAspect(c, card(b.aspect).aspects!)

/** Outside interests this Ranger may take, by background or specialty. */
export const outsideSets = (b: Build, sov: boolean): { set: string; cards: CardDef[] }[] =>
	[...backgrounds(sov), ...specialties(sov)]
		.filter((s) => s !== b.background && s !== b.specialty)
		.map((set) => ({ set, cards: rangerSet(set, sov).filter((c) => !isExpert(c) && fits(b)(c)) }))
		.filter((x) => x.cards.length)

export const madeUp = (b: Build, key: StepKey): boolean =>
	({
		aspect: !!b.aspect,
		personality: ASPECTS.every((a) => b.personality[a as Aspect]),
		background: !!b.background && b.backgroundCards.length === 5,
		specialty: !!b.specialty && b.specialtyCards.length === 5,
		role: !!b.role,
		outside: !!b.outside,
		name: !!b.name.trim(),
	})[key]

const STARTERS = new Set(Object.values(PREBUILT).flatMap((p) => p.deck))
/** Good cards for a beginner first: a Shaper's conduit, then what the ready-made Rangers use, then the easiest to be allowed. */
const forBeginners = (cs: CardDef[]) => {
	const rank = (c: CardDef) => (isConduit(c) ? 0 : STARTERS.has(c.id) ? 1 : 2) * 10 + (c.level ?? 0)
	return [...cs].sort((a, b) => rank(a) - rank(b))
}
/** "Pick for me": fills what this step still misses, and keeps what is chosen. */
export function pickForMe(b: Build, key: StepKey, sov: boolean): Build {
	const ok = fits(b)
	const five = (set: string | null, have: string[]) => (set ? [...have, ...forBeginners(rangerSet(set, sov).filter((c) => ok(c) && !have.includes(c.id))).map((c) => c.id)].slice(0, 5) : have)
	if (key === 'personality') {
		const all = forBeginners(rangerSet('Personality', sov).filter(ok))
		const mine = { ...b.personality }
		for (const a of ASPECTS as Aspect[]) mine[a] ??= all.find((c) => c.aspect === a)?.id
		return { ...b, personality: mine }
	}
	if (key === 'background') return { ...b, backgroundCards: five(b.background, b.backgroundCards) }
	if (key === 'specialty') return { ...b, specialtyCards: five(b.specialty, b.specialtyCards) }
	if (key === 'role') return { ...b, role: b.role ?? (b.specialty ? (roles(b.specialty, sov)[0]?.id ?? null) : null) }
	// (not a manifestation: without a conduit it could never be played)
	if (key === 'outside') return { ...b, outside: b.outside ?? forBeginners(outsideSets(b, sov).flatMap((x) => x.cards)).find((c) => !isManifestation(c))?.id ?? null }
	return b
}
