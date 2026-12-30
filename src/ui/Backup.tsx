// Home: campaigns saved to a file and loaded from one (src/campaign/backup.ts reads and writes it).
import { useRef } from 'react'
import { asCopy, fromFile, toFile } from '../campaign/backup'
import type { Campaign } from '../campaign/campaign'
import { card } from '../data/data'
import { useQuestion } from './popup'

/** On a phone or tablet the share sheet (Save to Files, AirDrop…), else a download. */
export async function saveFile(campaigns: Campaign[], say: (m: string) => void) {
	const { name, text } = toFile(campaigns)
	const file = new File([text], name, { type: 'application/json' })
	if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
		try {
			await navigator.share({ files: [file] })
			return
		} catch (e) {
			// closed without saving
			if (e instanceof Error && e.name === 'AbortError') return
		}
	}
	const a = document.createElement('a')
	a.href = URL.createObjectURL(file)
	a.download = name
	document.body.append(a)
	a.click()
	a.remove()
	setTimeout(() => URL.revokeObjectURL(a.href), 60000)
	say(`Saved as “${name}”.`)
}

const where = (c: Campaign) => `day ${c.day} at ${card(c.location).name}${c.game ? (c.game.ended ? ', day to record' : c.game.round ? `, round ${c.game.round} of the day in progress` : ', day in progress') : ''}`

export function Backups({ campaigns, load, say }: { campaigns: Campaign[]; load: (cs: Campaign[]) => boolean; say: (m: string) => void }) {
	const { ask, node } = useQuestion()
	const input = useRef<HTMLInputElement>(null)
	const own = campaigns.filter((c) => !c.tutorial)
	const put = (cs: Campaign[]) => {
		const ok = load(cs)
		say(ok ? `Loaded ${cs.map((c) => `“${c.name}”`).join(', ')}.` : 'Your browser’s storage is full, so nothing was loaded. Delete an old campaign to free space.')
		return ok
	}
	/** Campaigns already here, one question each; nothing here changes without an answer. */
	const settle = ([c, ...rest]: Campaign[], here: Campaign[]) => {
		if (!c) return
		const mine = here.find((x) => x.id === c.id)!
		const add = (x: Campaign) => put([x]) && settle(rest, [x, ...here.filter((y) => y.id !== x.id)])
		ask({
			title: `“${mine.name}” is already here`,
			text: `Here: ${where(mine)}. In the file: ${where(c)}. Replacing can’t be undone.`,
			answers: [
				{ label: 'Keep both', run: () => add(asCopy(c, here)) },
				{ label: 'Replace mine with the file', run: () => add(c) },
				...(rest.length ? [{ label: 'Skip this one', run: () => settle(rest, here) }] : []),
			],
		})
	}
	const read = async (f: File) => {
		let cs: Campaign[]
		try {
			cs = fromFile(await f.text())
		} catch (e) {
			return say(e instanceof Error ? e.message : String(e))
		}
		cs = cs.filter((c, k) => cs.findIndex((x) => x.id === c.id) === k)
		const fresh = cs.filter((c) => !own.some((x) => x.id === c.id))
		if (fresh.length && !put(fresh)) return
		settle(cs.filter((c) => !fresh.includes(c)), [...fresh, ...own])
	}
	return (
		<div className="panel learn">
			{node}
			<h3>Move or back up campaigns</h3>
			<p>Campaigns are kept only in this browser. Save one to a file to keep a copy, or to go on with it on another iPhone, iPad or computer: the Rangers’ decks and the day in progress come along.</p>
			<div className="learn-go">
				<button onClick={() => input.current!.click()}>Load from a file</button>
				{own.length > 1 && <button onClick={() => saveFile(own, say)}>Save all to a file</button>}
			</div>
			<input
				ref={input}
				type="file"
				accept=".json,application/json"
				hidden
				onChange={(e) => {
					const f = e.target.files?.[0]
					e.target.value = ''
					if (f) void read(f)
				}}
			/>
		</div>
	)
}
