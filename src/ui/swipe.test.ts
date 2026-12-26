import assert from 'node:assert/strict'
import test from 'node:test'
import { isSwipeBack, swipeCloses } from './swipe'

test('a drag to the right is a swipe back; scrolling and dragging left are not', () => {
	assert.equal(isSwipeBack(3, 2), null)
	assert.equal(isSwipeBack(20, 5), true)
	assert.equal(isSwipeBack(10, 20), false)
	assert.equal(isSwipeBack(-20, 0), false)
})

test('it closes after a long drag or a quick flick, not after a nudge', () => {
	assert.equal(swipeCloses(130, 900, 430), true)
	assert.equal(swipeCloses(60, 80, 430), true)
	assert.equal(swipeCloses(60, 600, 430), false)
	assert.equal(swipeCloses(20, 10, 430), false)
})
