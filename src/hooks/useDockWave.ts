import { useEffect, type RefObject } from "react";

// Peak growth of the icon under the pointer, and how far the wave reaches.
const PEAK = 0.26;
const LIFT = 5;
const REACH = 92;
const STIFFNESS = 320;
const DAMPING = 30;

interface Spring {
	value: number;
	velocity: number;
}

/**
 * Raises the dock icons around the pointer in one continuous wave, and moves
 * the surface's light with it.
 *
 * It writes the standalone `scale`/`translate` properties, which compose with
 * the `transform` Framer Motion owns, and never touches layout: the dock keeps
 * its size, so hit testing and the Windows work area stay as they are.
 */
export function useDockWave(ref: RefObject<HTMLElement | null>, enabled: boolean) {
	useEffect(() => {
		const dock = ref.current;
		if (!dock || !enabled) return;
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
		const springs = new Map<HTMLElement, Spring>();
		let pointer: number | null = null;
		let frame = 0;
		let last = 0;

		const reset = (icon: HTMLElement) => {
			icon.style.removeProperty("scale");
			icon.style.removeProperty("translate");
		};

		const tick = (now: number) => {
			const dt = Math.min(0.032, last ? (now - last) / 1000 : 0.016);
			last = now;
			const icons = Array.from(dock.querySelectorAll<HTMLElement>(".dock-icon"));
			// Read every position before writing, so a frame costs one layout.
			// Centres are unaffected by the wave: it scales about the centre line.
			const centres = icons.map((icon) => {
				const rect = icon.getBoundingClientRect();
				return rect.left + rect.width / 2;
			});
			let moving = false;
			icons.forEach((icon, index) => {
				const distance = pointer === null ? REACH : Math.abs(pointer - centres[index]);
				const target = distance >= REACH ? 0 : (1 + Math.cos((Math.PI * distance) / REACH)) / 2;
				let spring = springs.get(icon);
				if (!spring) {
					if (target === 0) return;
					spring = { value: 0, velocity: 0 };
					springs.set(icon, spring);
				}
				// Two sub-steps keep the spring stable when a frame is late.
				for (let step = 0; step < 2; step++) {
					const force = STIFFNESS * (target - spring.value) - DAMPING * spring.velocity;
					spring.velocity += (force * dt) / 2;
					spring.value += (spring.velocity * dt) / 2;
				}
				if (Math.abs(target - spring.value) < 0.001 && Math.abs(spring.velocity) < 0.01) {
					spring.value = target;
					spring.velocity = 0;
				} else {
					moving = true;
				}
				if (spring.value === 0 && target === 0) {
					springs.delete(icon);
					reset(icon);
					return;
				}
				icon.style.scale = (1 + PEAK * spring.value).toFixed(4);
				icon.style.translate = `0 ${(-LIFT * spring.value).toFixed(2)}px`;
			});
			for (const icon of springs.keys()) if (!icon.isConnected) springs.delete(icon);
			frame = 0;
			if (moving) frame = requestAnimationFrame(tick);
			else last = 0;
		};
		const wake = () => {
			if (!frame) frame = requestAnimationFrame(tick);
		};
		const onMove = (event: PointerEvent) => {
			const rect = dock.getBoundingClientRect();
			dock.style.setProperty("--light-x", `${event.clientX - rect.left}px`);
			dock.style.setProperty("--light", "1");
			// Previews and menus are children of the dock but sit above the bar.
			pointer = reduced.matches || event.clientY < rect.top - 12 ? null : event.clientX;
			wake();
		};
		const onLeave = () => {
			pointer = null;
			dock.style.setProperty("--light", "0");
			wake();
		};
		dock.addEventListener("pointermove", onMove);
		dock.addEventListener("pointerleave", onLeave);
		return () => {
			cancelAnimationFrame(frame);
			dock.removeEventListener("pointermove", onMove);
			dock.removeEventListener("pointerleave", onLeave);
			dock.style.setProperty("--light", "0");
			springs.forEach((_, icon) => reset(icon));
		};
	}, [ref, enabled]);
}
