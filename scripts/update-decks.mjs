#!/usr/bin/env node
// Community decks: the published Ranger decks on RangersDB (rangersdb.com) → data/community-decks.json.
//
// Uses the same public deck search as the site's own Decks page, 25 at a time with a pause in between. RangersDB doesn't
// let other web pages call it from a browser, so the game reads this list instead. Only what's needed to play and credit
// a deck is kept: its name, author, cards and likes. The write-ups stay on RangersDB; the game links to them.
//
//   node scripts/update-decks.mjs        (the GitHub Action "Update Earthborne cards" does it every Monday)

import fs from 'node:fs'
import path from 'node:path'

const file = path.join(path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), 'data', 'community-decks.json')
const PAGE = 25
const query = `query ($o: Int) { d: rangers_deck_search(args: {_limit: ${PAGE}, _offset: $o}) { id name description awa fit foc spi meta slots like_count updated_at user { handle } } }`

async function page(o) {
	for (let k = 0; ; k++) {
		try {
			const r = await fetch('https://gapi.rangersdb.com/v1/graphql', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query, variables: { o } }) })
			const j = await r.json()
			if (!j.data) throw new Error(JSON.stringify(j).slice(0, 300))
			return j.data.d
		} catch (e) {
			if (k >= 2) throw e
			await new Promise((r) => setTimeout(r, 3000))
		}
	}
}

/** What the author says about the number of Rangers: 's' = made for one Ranger, 'g' = made for a group. */
function madeFor(name, text) {
	const t = `${name}\n${text}`.toLowerCase()
	let out = ''
	const notSolo = /if not solo|not (?:just )?playing solo|(?:tools|properly)[^.\n]*in true solo|solo ?\?|multiplayer only/
	if (/\bsolo\b/.test(name.toLowerCase()) || /\b(?:for|played?|playing|is|a|was|true|fully|handed|this|runs?|hrs now,) (?:in )?(?:the |true )?solo\b|\bsolo (?:campaign|play|build|deck|run)\b/.test(t)) if (!notSolo.test(t)) out += 's'
	if (/multiplayer|solo\/mp|\b[2-4][- ]?p(?:layers?)?\b|\bduo\b|\btrio\b|rest of the group|(?:made|built) for a group|\bmy first four\b/.test(t)) out += 'g'
	return out
}

const seen = new Map()
for (let o = 0; o < 20000; o += PAGE) {
	const d = await page(o)
	if (!d.length) break
	for (const x of d) seen.set(x.id, x)
	await new Promise((r) => setTimeout(r, 400))
}
const decks = [...seen.values()]
	.filter((x) => x.meta?.role && Object.keys(x.slots ?? {}).length)
	.sort((a, b) => a.id - b.id)
	.map((x) => {
		const f = madeFor(x.name, x.description ?? '')
		return { id: x.id, name: x.name.trim(), by: x.user?.handle ?? '', aspects: [x.awa, x.fit, x.foc, x.spi], role: x.meta.role, cards: x.slots, likes: x.like_count ?? 0, updated: x.updated_at.slice(0, 10), ...(f ? { for: f } : {}) }
	})
const old = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null
if (decks.length < Math.max(200, (old?.decks.length ?? 0) * 0.7)) {
	console.error(`Only ${decks.length} decks came back: the list is left as it was.`)
	process.exit(1)
}
if (old && JSON.stringify(old.decks) === JSON.stringify(decks)) console.log('No deck changes.')
else {
	const head = JSON.stringify({ source: 'https://rangersdb.com', updated: new Date().toISOString().slice(0, 10) }).slice(0, -1)
	fs.writeFileSync(file, `${head},"decks":[\n${decks.map((d) => JSON.stringify(d)).join(',\n')}\n]}\n`)
	console.log(`${decks.length} decks.`)
}
