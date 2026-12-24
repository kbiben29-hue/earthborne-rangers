// What campaign guide entries do, carried out after "Done reading" (guideStep() in engine.ts) or on the campaign
// page (readAtCamp() in campaign.ts). Never the guide's text: only effects, in the order the entry gives them.
// Choice labels are our own words. An entry that isn't here is still followed by hand.
import { card } from '../data/data'
import type { Prompt } from './types'
import { missionTitle, type MissionPick } from './missions'

export type When =
	/** Written on the tracker ("If you've …"). */
	| { event: string }
	/** Gained or completed, either side of the card. */
	| { met: { id: string; subject?: string } }
	/** A mission card in play. */
	| { on: { id: string } }
	| { inPlay: string }

export type Do =
	| ({ do: 'gain' } & MissionPick)
	| { do: 'event'; text: string }
	| { do: 'reward'; id: string }
	/** Write an entry above the day this many days from now (once: a copy still ahead stays where it is). */
	| { do: 'above'; entry: string; days: number }
	/** Search the box or the path deck for a path card and put it into play. */
	| { do: 'find'; id: string }
	/** This path card isn't in the path deck here. */
	| { do: 'leaveOut'; id: string }
	| { do: 'discard'; id: string }
	/** Each Ranger soothes. */
	| { do: 'soothe'; n: number }
	/** The lead Ranger scouts path cards. */
	| { do: 'scout'; n: number }
	| { do: 'weather'; id: string }
	| { do: 'if'; when: When; then: Do[]; else?: Do[] }
	/** `not`: can't be chosen then. With one option left, it's taken. */
	| { do: 'choose'; options: GuideOption[] }
export interface GuideOption {
	label: string
	/** The card shown for it. */
	card: string
	not?: When
	then: Do[]
}

const BISCUITS = '01417'
const DESCENT = '03357'
const DEEP_WOODS = '01340'
const LUNN = '01338'
const SEARCH = '01429'
const FIXED = 'FIXED UP NORTHERN OUTPOST'

/** By guide (pack of the box), then entry. */
export const ENTRIES: Record<string, Record<string, Do[]>> = {
	Core: {
		'1': [
			{
				do: 'choose',
				options: [
					{ label: 'Stand up to Kal', card: '03330', then: [{ do: 'event', text: 'STOOD UP TO KAL' }] },
					{ label: 'Let it go', card: '01323', then: [{ do: 'event', text: 'IMPRESSED CALYPSA' }] },
				],
			},
			{ do: 'gain', id: BISCUITS, side: 'A' },
		],
		// Northern Outpost
		'4': [
			{ do: 'if', when: { event: FIXED }, then: [{ do: 'scout', n: 2 }], else: [{ do: 'find', id: DEEP_WOODS }] },
			{
				do: 'if',
				when: { met: { id: SEARCH, subject: LUNN } },
				then: [],
				else: [
					{
						do: 'choose',
						options: [
							{ label: 'Look for Lunn', card: SEARCH, not: { on: { id: SEARCH } }, then: [{ do: 'gain', id: SEARCH, side: 'A', subject: LUNN }, { do: 'above', entry: '94.7', days: 3 }] },
							{ label: 'Another time', card: LUNN, then: [{ do: 'leaveOut', id: LUNN }, { do: 'above', entry: '94.7', days: 3 }] },
						],
					},
				],
			},
		],
		// Northern Outpost with no neglect left
		'4.1': [{ do: 'soothe', n: 3 }, { do: 'if', when: { event: FIXED }, then: [], else: [{ do: 'discard', id: DEEP_WOODS }, { do: 'event', text: FIXED }] }],
	},
	LoA: {
		'1': [{ do: 'weather', id: '01374' }, { do: 'gain', id: DESCENT, side: 'A' }],
	},
}
/** Entries of the core guide that the Legacy guide has its own version of (it comes first in that campaign). */
const LOA_OWN = ['1']

/** What an entry does, or null when it's still followed by hand. */
export function entryDoes(entry: string, pack = 'Core', story?: string): Do[] | null {
	if (story === 'LoA' && pack === 'Core') return ENTRIES.LoA[entry] ?? (LOA_OWN.includes(entry) ? null : (ENTRIES.Core[entry] ?? null))
	return ENTRIES[pack]?.[entry] ?? null
}
export const promptDoes = (p: Extract<Prompt, { kind: 'guide' }>, story?: string) => entryDoes(p.entry, p.pack, story)

/** The game's part in a few words each, for the prompt. `test` answers the entry's conditions right now. */
export function guideSays(list: Do[], test: (w: When) => boolean, day: number): string[] {
	return list.flatMap((d): string[] => {
		switch (d.do) {
			case 'gain':
				return [`adds the mission ${missionTitle(d.id, d.side, d.subject)}`]
			case 'event':
				return [`writes “${d.text}” on the campaign tracker`]
			case 'reward':
				return [`unlocks the reward ${card(d.id).name}`]
			case 'above':
				return [`writes entry ${d.entry} above day ${day + d.days}`]
			case 'find':
				return test({ inPlay: d.id }) ? [] : [`puts ${card(d.id).name} into play`]
			case 'leaveOut':
				return [`leaves ${card(d.id).name} out of the path deck`]
			case 'discard':
				return test({ inPlay: d.id }) ? [`discards ${card(d.id).name}`] : []
			case 'soothe':
				return [`soothes ${d.n} fatigue for each Ranger`]
			case 'scout':
				return [`lets the lead Ranger scout ${d.n} path cards`]
			case 'weather':
				return [`sets the weather to ${card(d.id).name}`]
			case 'if':
				return guideSays(test(d.when) ? d.then : (d.else ?? []), test, day)
			case 'choose': {
				const open = optionsOf(d, test)
				return open.length === 1 ? guideSays(open[0].then, test, day) : [`asks you to choose: ${open.map((o) => o.label).join(' / ')}`]
			}
		}
	})
}
export const optionsOf = (d: Extract<Do, { do: 'choose' }>, test: (w: When) => boolean) => d.options.filter((o) => !o.not || !test(o.not))
/** Can be carried out without asking anything (the day has just ended). */
export const asksNothing = (list: Do[], test: (w: When) => boolean): boolean =>
	list.every((d) => (d.do === 'if' ? asksNothing(test(d.when) ? d.then : (d.else ?? []), test) : d.do === 'choose' ? false : d.do !== 'scout'))
