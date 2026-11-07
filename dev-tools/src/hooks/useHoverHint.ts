import { useEffect } from "react";
import { send } from "../utils/eventBus";
import { isMediaReplaceSessionActive } from "../utils/media-replace-session";
import { isOriginAllowed } from "../utils/postMessage";
import {
	clearSelectionOverlay,
	updateSelectionOverlay,
	removeNumberedOverlay,
	clearAllNumberedOverlays,
	updateAllNumberedOverlays,
} from "../utils/selection-overlay";

/**
 * Maintains selection overlays across scroll, resize, parent messages, and
 * SPA navigation.
 */
export function useHoverHint(
	isEditModeActive: boolean,
	isMultiSelectActive = false,
) {
	// Inject keyframe animation once
	useEffect(() => {
		const id = "edit-mode-keyframes";
		if (!document.getElementById(id)) {
			const style = document.createElement("style");
			style.id = id;
			style.textContent = `@keyframes editBarFadeIn { from { opacity: 0; scale: 0.92; } to { opacity: 1; scale: 1; } }`;
			document.head.appendChild(style);
		}
	}, []);

	useEffect(() => {
		if (!isEditModeActive) return;
		let selectedEl: HTMLElement | null = null;
		const multiSelectElements = new Map<number, HTMLElement>();

		const clearSelection = () => {
			if (isMediaReplaceSessionActive()) {
				return;
			}
			const hadSelection =
				!!selectedEl || !!document.querySelector("[data-ai-selected]");
			clearSelectionOverlay();
			selectedEl = null;
			if (hadSelection && !isMultiSelectActive) {
				send({ type: "CLEAR_AI_EDIT_CONTEXT" });
			}
		};

		const handleMessage = (event: MessageEvent) => {
			if (!isOriginAllowed(event)) return;
			const { type, data } = event.data ?? {};
			if (type === "CLEAR_SELECTION") {
				clearSelection();
			}
			// Scroll a selected element into view when user clicks its chip
			if (type === "SCROLL_TO_SELECTION" && data?.number != null) {
				const el = document.querySelector(
					`[data-ai-selected-num="${data.number}"]`
				) as HTMLElement | null;
				if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
			}
			// Multi-select messages
			if (type === "REMOVE_SELECTION" && data?.number != null) {
				const num = data.number as number;
				multiSelectElements.delete(num);
				removeNumberedOverlay(num);
			}
			if (type === "CLEAR_ALL_SELECTIONS") {
				clearAllNumberedOverlays();
				multiSelectElements.clear();
				clearSelection();
			}
		};

		const handleScrollOrResize = () => {
			updateSelectionOverlay();
			updateAllNumberedOverlays();
		};
		const handleNavigation = () => {
			clearSelection();
			clearAllNumberedOverlays();
			multiSelectElements.clear();
			send({ type: "SELECTIONS_CLEARED_BY_NAVIGATION" });
		};
		const origPushState = history.pushState.bind(history);
		const origReplaceState = history.replaceState.bind(history);
		history.pushState = (...args) => {
			origPushState(...args);
			handleNavigation();
		};
		history.replaceState = (...args) => {
			origReplaceState(...args);
			handleNavigation();
		};

		window.addEventListener("message", handleMessage);
		window.addEventListener("scroll", handleScrollOrResize, true);
		window.addEventListener("resize", handleScrollOrResize);
		window.addEventListener("popstate", handleNavigation);
		return () => {
			window.removeEventListener("message", handleMessage);
			window.removeEventListener("scroll", handleScrollOrResize, true);
			window.removeEventListener("resize", handleScrollOrResize);
			window.removeEventListener("popstate", handleNavigation);
			history.pushState = origPushState;
			history.replaceState = origReplaceState;
			clearSelection();
			clearAllNumberedOverlays();
		};
	}, [isEditModeActive, isMultiSelectActive]);
}
