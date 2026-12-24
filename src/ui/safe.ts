/** The parts of the screen under the notch, status bar and home bar, in pixels (--sat … --sal in styles.css). */
export function safeArea() {
	const st = getComputedStyle(document.documentElement)
	const px = (k: string) => parseFloat(st.getPropertyValue(k)) || 0
	return { top: px('--sat'), right: px('--sar'), bottom: px('--sab'), left: px('--sal') }
}

/** The box a pop-up may use: the window without the safe areas, and at least 8px from each edge. */
export function safeBox() {
	const s = safeArea()
	return { left: Math.max(8, s.left), top: Math.max(8, s.top), right: window.innerWidth - Math.max(8, s.right), bottom: window.innerHeight - Math.max(8, s.bottom) }
}

/** A phone held on its side. The same test as the "phone on its side" block at the end of styles.css. */
export const isSideways = () => typeof matchMedia === 'function' && matchMedia('(orientation: landscape) and (max-height: 500px)').matches
