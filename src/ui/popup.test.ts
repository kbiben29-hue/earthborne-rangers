import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

// Every pop-up must be one you can minimize: that comes from <Drawer>, useMinimize() and useQuestion() in popup.tsx.
const ui = import.meta.dirname
const files = [...readdirSync(ui).filter((f) => f.endsWith('.tsx') && f !== 'popup.tsx').map((f) => join(ui, f)), join(ui, '../App.tsx')]
const read = (f: string) => readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '')

test('full-screen pop-ups are all a <Drawer>, so they can be minimized', () => {
	for (const f of files) assert.doesNotMatch(read(f), /<div className=[{"`]+(drawer|peek)\b/, f)
})

test('no browser confirm(), prompt() or alert(): those cannot be minimized', () => {
	for (const f of files) assert.doesNotMatch(read(f), /(^|[^\w.])(window\.)?(confirm|prompt|alert)\(/m, f)
})

test('a <Drawer> has a minimize button: a side sheet, a corner button, or its own MinButton', () => {
	for (const f of files)
		for (const m of read(f).matchAll(/<Drawer\b[\s\S]*?<\/Drawer>/g)) assert.match(m[0], /\bbody=|\bcorner\b|<MinButton/, `${f}: ${m[0].slice(0, 80)}`)
})

test('Enter never answers a prompt that is minimized', () => {
	assert.match(read(join(ui, 'Board.tsx')), /\.tray:not\(\.tucked\) \.prompt button\.primary/)
})
