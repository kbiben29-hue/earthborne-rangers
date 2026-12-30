// Campaigns in a file: a copy to keep, or to go on with in another browser. A campaign holds its Rangers' decks and the day in progress.
import { CARDS } from '../data/data'
import { migrate } from '../engine/engine'
import { newCampaign, type Campaign } from './campaign'

const APP = 'earthborne-rangers'
export interface Backup {
	app: typeof APP
	v: 1
	saved: string
	campaigns: Campaign[]
}

export function toFile(campaigns: Campaign[], now = new Date()): { name: string; text: string } {
	const b: Backup = { app: APP, v: 1, saved: now.toISOString(), campaigns: campaigns.filter((c) => !c.tutorial) }
	const one = b.campaigns.length === 1 ? b.campaigns[0] : null
	const what = one ? `${one.name.replace(/[^\p{L}\p{N}'’-]+/gu, ' ').trim().slice(0, 40) || 'campaign'} day ${one.day}` : `${b.campaigns.length} campaigns`
	return { name: `Earthborne ${what} ${b.saved.slice(0, 10)}.json`, text: JSON.stringify(b) }
}

const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)
const known = (id: unknown) => typeof id === 'string' && Object.hasOwn(CARDS, id)
const NEWER = 'This file has cards this version of the game doesn’t know. Reload the page to get the newest version, then try again.'

/** One campaign from a file, with what older versions didn't have yet filled in. Throws when it can't be played. */
function readCampaign(x: unknown): Campaign {
	const bad = () => new Error('This file is damaged: a campaign in it can’t be read.')
	if (!isObj(x) || typeof x.id !== 'string' || !x.id || typeof x.name !== 'string' || !Number.isInteger(x.day) || !Array.isArray(x.rangers) || !x.rangers.length) throw bad()
	const rangers = x.rangers.map((r) => {
		if (!isObj(r) || typeof r.name !== 'string' || !Array.isArray(r.deck)) throw bad()
		return { ...r, setAside: Array.isArray(r.setAside) ? r.setAside : [] }
	}) as unknown as Campaign['rangers']
	const c = { ...newCampaign(x.name, rangers), ...x, rangers } as Campaign
	for (const k of ['missions', 'rewards', 'events', 'history', 'entries'] as const) if (!Array.isArray(c[k])) throw bad()
	if (![c.location, c.weather, ...rangers.flatMap((r) => [r.role, r.aspect, ...r.deck, ...r.setAside])].every(known)) throw new Error(NEWER)
	if (c.game) {
		if (!isObj(c.game) || !isObj(c.game.inst) || !Array.isArray(c.game.queue) || !Array.isArray(c.game.rangers)) throw bad()
		if (!Object.values(c.game.inst).every((i) => known(i?.id))) throw new Error(NEWER)
		migrate(c.game)
	}
	return c
}

/** The campaigns in a file; throws an Error whose message is for the player. */
export function fromFile(text: string): Campaign[] {
	let x: unknown
	try {
		x = JSON.parse(text)
	} catch {
		throw new Error('This isn’t a file saved from this game.')
	}
	if (!isObj(x) || x.app !== APP || !Array.isArray(x.campaigns)) throw new Error('This isn’t a file saved from this game.')
	if (x.v !== 1) throw new Error(NEWER)
	const out = x.campaigns.map(readCampaign).filter((c) => !c.tutorial)
	if (!out.length) throw new Error('There is no campaign in this file.')
	return out
}

/** The same campaign beside the one already here: its own id, and a name you can tell apart. */
export function asCopy(c: Campaign, here: Campaign[]): Campaign {
	let n = 2
	while (here.some((x) => x.name === `${c.name} (${n})`)) n++
	return { ...c, id: newCampaign('', []).id, name: `${c.name} (${n})` }
}
