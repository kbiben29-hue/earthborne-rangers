// Online play: what the browsers say to each other, invite links, and who may do what.
// The host's browser is the referee: it keeps the campaign, applies every move with the normal engine and sends the
// result to the friends, who only show it. No DOM at import time, so the tests can use it.
import type { Campaign, CampaignRanger } from '../campaign/campaign'
import { CARDS } from '../data/data'
import type { MissionPick } from '../engine/missions'
import type { Game, Intent, Prompt } from '../engine/types'

/** Goes up when the messages change: both sides must match. */
export const PROTOCOL = 1

export type GuestMsg =
	| { type: 'hello'; id: string; v: number }
	| { type: 'claim'; rangers: number[] }
	| { type: 'bring'; ranger: CampaignRanger }
	| { type: 'intent'; rev: number; it: Intent }
	| { type: 'undo'; rev: number }
	| { type: 'event'; text: string }
	| { type: 'reward'; id: string }
	| { type: 'mission'; pick: MissionPick }
	| { type: 'ping' }

/** Everything a friend's screen needs. */
export interface TableState {
	type: 'state'
	/** Goes up with every change: a move made on an older table is refused. */
	rev: number
	camp: Campaign
	/** The Rangers you play. */
	seat: number[]
	/** Rangers other friends are playing right now. */
	taken: number[]
	/** You pressed Done reading; the others haven't yet. */
	read: boolean
	canUndo: boolean
}
export type HostMsg = TableState | { type: 'error'; message: string } | { type: 'pong' } | { type: 'bye'; message: string }

const typed = (m: unknown, kinds: string[]) => !!m && typeof m === 'object' && kinds.includes((m as { type?: string }).type ?? '')
export const isGuestMsg = (m: unknown): m is GuestMsg => typed(m, ['hello', 'claim', 'bring', 'intent', 'undo', 'event', 'reward', 'mission', 'ping'])
export const isHostMsg = (m: unknown): m is HostMsg => typed(m, ['state', 'error', 'pong', 'bye'])

// ---------------------------------------------------------------- codes and links

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'
export const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => LETTERS[n % LETTERS.length]).join('')
export const showCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`.toUpperCase()
/** Reads a code however it was typed, or out of a pasted invite link. */
export function readCode(s: string): string | null {
	const c = (/[?&]join=([a-z0-9]+)/i.exec(s)?.[1] ?? s).toLowerCase().replace(/[\s-]/g, '')
	return /^[a-z0-9]{8}$/.test(c) ? c : null
}

/** The site, for invites made in the desktop app (which has no web address). */
const PLAY_URL = 'https://kbiben29-hue.github.io/earthborne-rangers/'
export function joinLink(code: string): string {
	const u = new URL(/^https?:$/.test(location.protocol) && !('__TAURI__' in window) ? location.href : PLAY_URL)
	const net = u.searchParams.get('net')
	u.search = ''
	u.hash = ''
	u.searchParams.set('join', code)
	if (net) u.searchParams.set('net', net)
	return u.toString()
}
/** The code in this page's address (it stays there while you play, so reloading rejoins). */
export const codeInUrl = () => (new URLSearchParams(location.search).has('join') ? readCode(location.search) : null)
export function setCodeInUrl(code: string | null) {
	const u = new URL(location.href)
	if (code) u.searchParams.set('join', code)
	else u.searchParams.delete('join')
	history.replaceState(null, '', u)
}

// ---------------------------------------------------------------- who may do what

/** The Ranger who must answer a prompt; null = anyone (travel, the campaign guide, the end of the day). */
export function answers(g: Game, p: Prompt | undefined): number | null {
	return p && 'ranger' in p && g.rangers[p.ranger] ? p.ranger : null
}
/** Why the player of these Rangers can't do this, or null. */
export function mayAct(g: Game, it: Intent, seat: number[]): string | null {
	if (it.t === 'manual' || it.t === 'endDay') return seat.length ? null : 'Choose a Ranger first.'
	const who = 'ranger' in it ? it.ranger : answers(g, g.queue[0])
	if (who == null) return seat.length ? null : 'Choose a Ranger first.'
	return seat.includes(who) ? null : `${g.rangers[who]?.name ?? 'That Ranger'} is played by your friend.`
}

/** A Ranger sent by a friend, checked: known cards only, nothing extra. Null if it isn't one. */
export function cleanRanger(r: unknown): CampaignRanger | null {
	const x = r as Partial<CampaignRanger> | null
	const known = (id: unknown): id is string => typeof id === 'string' && Object.hasOwn(CARDS, id)
	if (!x || typeof x.name !== 'string' || !known(x.role) || CARDS[x.role].type !== 'Role' || !known(x.aspect) || !CARDS[x.aspect].aspects) return null
	if (!Array.isArray(x.deck) || !x.deck.length || x.deck.length > 60 || !x.deck.every((id) => known(id) && CARDS[id].back === 'player')) return null
	return { name: x.name.trim().slice(0, 30) || 'Ranger', role: x.role, aspect: x.aspect, deck: x.deck.slice(), setAside: [] }
}
