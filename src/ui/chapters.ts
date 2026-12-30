// The tutorial's chapters, and what they share: finding the step a lesson is at, saving the place, and which chapters are done.
// Each chapter has its own file (lesson.ts is the first): a table stacked so the same things always happen, and its steps.
import { tutorialCampaign, type Campaign } from '../campaign/campaign'
import type { Game } from '../engine/types'
import { AVOID_REMEMBER, avoidRememberSetup } from './lesson2'
import { rangerCardsSetup, RANGER_CARDS } from './lesson3'
import { HURT, hurtSetup } from './lesson4'
import { WILD, wildSetup } from './lesson5'
import { TRAVEL, travelSetup } from './lesson6'
import { BETWEEN, BETWEEN_CAMP, betweenCampaign, betweenSetup, type CampStep } from './lesson7'
import { AROUND, aroundSetup } from './lesson8'
import { LESSON, tutorialSetup, type LessonStep, type LessonUI } from './lesson'

export interface Chapter {
	/** Saved with the practice day and the ticks: never change it. */
	key: string
	title: string
	/** What you learn, in a few words, on Home. */
	about: string
	/** The day's seed: with it and `setup` the day always goes the same way. */
	seed: number
	setup: (g: Game) => Game
	steps: LessonStep[]
	/** A chapter that starts on the campaign page: the campaign it finds there, and its steps before the day starts (their keys differ from `steps`). */
	camp?: { campaign: (c: Campaign) => Campaign; steps: CampStep[] }
}

/** In the order they are played. */
export const CHAPTERS: Chapter[] = [
	{
		key: 'first-round',
		title: 'Your first round',
		about: 'The table, tests, energy, fatigue, gear and resting',
		seed: 20261124,
		setup: tutorialSetup,
		steps: LESSON,
	},
	{
		key: 'avoid-remember',
		title: 'Avoid and Remember',
		about: 'Keep a predator off your back, pick what you draw, and the four tests side by side',
		seed: 20261229,
		setup: avoidRememberSetup,
		steps: AVOID_REMEMBER,
	},
	{
		key: 'ranger-cards',
		title: 'Your Ranger’s cards',
		about: 'Your role, gear, moments and attributes: when each is played, and using them together',
		seed: 20261230,
		setup: rangerCardsSetup,
		steps: RANGER_CARDS,
	},
	{
		key: 'hurt',
		title: 'Getting hurt and recovering',
		about: 'Soothing, failing a test, injuries, running out of cards, and healing',
		seed: 20261231,
		setup: hurtSetup,
		steps: HURT,
	},
	{
		key: 'wild',
		title: 'The wild acts on its own',
		about: 'Sun, mountain and crest, animals that affect each other, near and far, and clearing by harm',
		seed: 20270101,
		setup: wildSetup,
		steps: WILD,
	},
	{
		key: 'travel',
		title: 'Travel and camp',
		about: 'Clear the way, walk to a new place with its own path deck, and end the day at a camp',
		seed: 20270113,
		setup: travelSetup,
		steps: TRAVEL,
	},
	{
		key: 'between',
		title: 'Between days',
		about: 'The campaign page: missions, events, rewards, changing your deck, and reading the guide',
		seed: 20270120,
		setup: betweenSetup,
		steps: BETWEEN,
		camp: { campaign: betweenCampaign, steps: BETWEEN_CAMP },
	},
	{
		key: 'around',
		title: 'Getting around the app',
		about: 'Read any card, put windows away, undo, the map, the log, and where to find help',
		seed: 20270127,
		setup: aroundSetup,
		steps: AROUND,
	},
]

/** A practice day saved before there were chapters is the first one. */
export const chapterOf = (key?: string): Chapter => CHAPTERS.find((c) => c.key === key) ?? CHAPTERS[0]
/** The practice campaign a chapter is played in. */
export function practiceCampaign(ch: Chapter, name: string): Campaign {
	const c = tutorialCampaign(name, ch.key)
	return ch.camp ? ch.camp.campaign(c) : c
}
/** Every step of a chapter, on the campaign page and on the table. */
export const stepCount = (c: Chapter) => (c.camp?.steps.length ?? 0) + c.steps.length
/** A practice campaign that can be gone on with: a day not over, or a chapter still on the campaign page. */
export const canGoOn = (c: Campaign) => !!c.tutorial && (c.game ? !c.game.ended : !!chapterOf(c.chapter).camp)
export const chapterNo = (c: Chapter) => CHAPTERS.indexOf(c) + 1
export const chapterAfter = (c: Chapter, all = CHAPTERS): Chapter | undefined => all[all.indexOf(c) + 1]
/** The chapter to offer: the first one not done yet. */
export const chapterDue = (done: string[], all = CHAPTERS): Chapter | undefined => all.find((c) => !done.includes(c.key))

// ------------------------------------------------------------------ what this player has done

const KEY = 'earthborne.chapters'
export interface Learned {
	done: string[]
	/** The Ranger's name, so it is typed only once. */
	name: string
}
/** Reads what was saved, whatever state it is in. */
export function learnedFrom(raw: string | null): Learned {
	try {
		const x = JSON.parse(raw ?? '{}')
		return { done: Array.isArray(x?.done) ? x.done.filter((k: unknown) => typeof k === 'string') : [], name: typeof x?.name === 'string' ? x.name : '' }
	} catch {
		return { done: [], name: '' }
	}
}
export function learned(): Learned {
	try {
		return learnedFrom(localStorage.getItem(KEY))
	} catch {
		return learnedFrom(null)
	}
}
const save = (x: Learned) => {
	try {
		localStorage.setItem(KEY, JSON.stringify(x))
	} catch {}
}
export const setLearnerName = (name: string) => save({ ...learned(), name })
export function markDone(c: Chapter) {
	const x = learned()
	if (!x.done.includes(c.key)) save({ ...x, done: [...x.done, c.key] })
}

// ------------------------------------------------------------------ the place in a chapter

const PLACE = 'earthborne.lesson'
export function loadPlace(steps: { key: string }[]): number {
	try {
		return placeFrom(steps, localStorage.getItem(PLACE))
	} catch {
		return 0
	}
}
export function savePlace(steps: { key: string }[], k: number) {
	try {
		localStorage.setItem(PLACE, placeKey(steps, k))
	} catch {}
}

/** Where the lesson is now, from where it was: on past what the player did and what no longer applies, back to the start of a test they called off. */
export function lessonAt<G = Game, U = LessonUI>(steps: LessonStep<G, U>[], g: G, k: number, ui: U = { picking: null } as U): number {
	let i = k
	for (let n = 0; n < 2 * steps.length && i < steps.length; n++) {
		const s = steps[i]
		if (s.done?.(g, ui) || s.skip?.(g) || (s.next && s.target?.(g) === null)) {
			i++
			continue
		}
		const to = s.back?.(g, ui)
		if (!to) break
		i = steps.findIndex((x) => x.key === to)
	}
	return i
}

/** The first chapter's steps as they were when the place was saved as a number (before 2026-12-29). Never change this list. */
const NUMBERED =
	'hello location weather path challenge refs energy deck hand guide doe pimpot pimpot-guide turn traverse pick inway commit icons draw result fatigue gear gear2 connect connect2 connect3 connect4 clear rest travel refresh obstacle free'.split(' ')
const OVER = 'over'
/** The place in a chapter is saved as the step's key, so adding or moving steps never moves a player. */
export const placeKey = (steps: { key: string }[], k: number) => steps[k]?.key ?? OVER
export function placeFrom(steps: { key: string }[], saved: string | null): number {
	const key = saved && /^\d+$/.test(saved) ? (NUMBERED[Number(saved)] ?? OVER) : (saved ?? OVER)
	const k = steps.findIndex((s) => s.key === key)
	return k < 0 ? steps.length : k
}
