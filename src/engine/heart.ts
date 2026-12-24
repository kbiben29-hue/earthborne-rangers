// Legacy of the Ancestors, the heart chapter: The Heart and the Prototype (challenge cards attached to them, flipping), the
// organs of the Cage, the Heart's emotions, and the missions about them. The steps are carried out by heartStep() in
// engine.ts; the missions' hooks sit with the other legacy* functions there.
// Only entry numbers here, never the guide's text.
import type { Effect, MissionAct, StepWhen } from './dsl'

export const THE_HEART = '03355'
export const PROTOTYPE = '03356'
/** Challenge cards that make it flip. */
export const FLIPS_AT: Record<string, number> = { [THE_HEART]: 3, [PROTOTYPE]: 2 }
export const REGULATOR = '03327'
export const INJECTOR = '03328'
export const CAPACITOR = '03329'
export const EMOTIONS = ['03348', '03349', '03350', '03351']
export const CAGE = '03258'
export const SPHERE = '03257'
export const VERDESSIAN = '03326'
/** The Cage Crumbles is the back of both Cardiac Therapy and Clear!. */
export const CRUMBLES = ['03370B', '03371B']
export const THERAPY = '03370A'
export const SHOCK = '03371A'

const act = (a: MissionAct): StepWhen => ({ k: 'mission', act: a })
const eff = (text: string, steps: StepWhen[], pre: StepWhen[] = []) => (): Effect => ({ text, pre, steps, auto: true })
const target = { r: 'target' } as const

/** Card parts as steps (same keys as REWRITE; a location's A key also serves its back). */
export const HEART_BUILT: Record<string, () => Effect> = {
	// The Cage
	'03258A:arrival0': eff('Put The Heart into play, Expanded side faceup. Then draw a path card.', [act('heart'), { k: 'drawPath', amt: { n: 1 } }]),
	// The Heart (Contracted)
	'03355A:crest': eff(
		'Move 1 power from one machine to another. Then add 1 harm to this feature. ⏩ Spend 1 AWA or suffer 1 injury.',
		[
			{ k: 'injury', amt: { n: 1 }, who: 'you', when: { c: 'not', x: { c: 'energy', aspect: 'AWA' } } },
			{ k: 'either', la: 'Spend 1 AWA energy', lb: 'Suffer 1 injury', a: [{ k: 'discardEnergy', aspect: 'AWA', n: 1, who: 'you' }], b: [{ k: 'injury', amt: { n: 1 }, who: 'you' }], when: { c: 'energy', aspect: 'AWA' } },
		],
		[act('conduct'), { k: 'addTok', what: 'harm', amt: { n: 1 }, to: { r: 'self' } }],
	),
	// Prototype (Contracted)
	'03356A:crest': eff('Move 1 power from one machine to another. Then add 1 harm to this feature.', [act('conduct'), { k: 'addTok', what: 'harm', amt: { n: 1 }, to: { r: 'self' } }]),
	// Beat Regulator
	'03327A:test0': eff('Discard 1 challenge card attached to The Heart.', [act('stimulate')]),
	'03327A:sun': () => ({ text: 'Powered [1]: If The Heart flips after this test, choose and resolve only 1 of its challenge cards.', cond: { c: 'powered', n: 1 }, pre: [], steps: [act('steady')], auto: true }),
	// Nutrient Injector
	'03328A:crest': () => ({ text: 'Powered [1 per Ranger]: Discard 1 harm from The Heart. If you cannot, attach 1 challenge card to it instead.', cond: { c: 'powered', n: 'rangers' }, pre: [], steps: [act('feed')], auto: true }),
	// Vagus Capacitor
	'03329A:mountain': () => ({ text: 'If your Ranger token is on this feature, move 1 power from one machine to another.', cond: { c: 'tokenOnSelf' }, pre: [], steps: [act('conduct')], auto: true }),
	'03329A:crest': () => ({ text: 'If your Ranger token is on this feature, discard 1 power per Ranger from it or suffer 1 injury.', cond: { c: 'tokenOnSelf' }, pre: [], steps: [act('shock')], auto: true }),
	// The Heart's Sorrow
	'03350A:crest': () => ({ text: 'If this emotion is attached to The Heart, discard 1 power from each card in play.', cond: { c: 'attachedTo', name: 'The Heart' }, pre: [], steps: [act('drain')], auto: true }),
	// Heart Attack: the machines' test
	'03367B:test0': eff('Add 1 harm to this machine for every 2 effort.', [{ k: 'addTok', what: 'harm', amt: { effort: true, mult: 1, per: 2 }, to: target }]),
	// Overgrown
	'03369A:test0': eff('Move 1 vine from the Prototype to an active flora.', [act('pull')]),
	'03369A:sun': eff('If a card within reach has 2 or more vines, suffer 1 fatigue.', [act('tangle')]),
	// Cardiac Therapy, Clear!: the Heart's tests
	'03370A:test0': eff('Read entry 1.126.', [{ k: 'guide', entry: '1.126', pack: 'LoA', why: 'Cardiac Therapy: the Heart is revitalized (the game asks for your choice, if there is one)' }, act('verdict')]),
	'03371A:test0': eff('Read entry 1.127.', [{ k: 'guide', entry: '1.127', pack: 'LoA', why: 'Clear!: the shock is delivered (the game asks for your choice, if there is one)' }, act('verdict')]),
}
for (const side of ['A', 'B']) {
	for (const id of [THE_HEART, PROTOTYPE]) HEART_BUILT[`${id}${side}:sun`] = eff(`Attach 1 challenge card to this organ. With ${FLIPS_AT[id]} or more, it flips once every ☀ effect has resolved.`, [act('beat')])
}
for (const id of CRUMBLES) HEART_BUILT[`${id}:test0`] = eff('Remove fractures from this mission equal to your effort.', [{ k: 'remTok', what: 'tokens', amt: { effort: true }, to: { r: 'self' } }])
for (const id of EMOTIONS) {
	HEART_BUILT[`${id}A:enters`] = eff('Attach to The Heart.', [act('settle')])
	HEART_BUILT[`${id}A:test0`] = eff('Attach this emotion to a different organ.', [act('shift')])
	HEART_BUILT[`${id}A:sun`] = eff('Discard 1 power from the attached organ, or attach this emotion to The Heart.', [act('ache')])
}

/** What the tracker says about how the Heart can be helped (events written by the game or by hand, missions crossed off). */
export const consulted = (events: string[]) => events.some((e) => /consulted the spirits|completed: (?:contact nal|spirit council)/i.test(e))
export const juryRigged = (events: string[]) => events.some((e) => /jury.?rigged a solution|completed: jury rigged/i.test(e))
