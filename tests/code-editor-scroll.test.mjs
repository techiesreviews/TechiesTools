import assert from "node:assert/strict";
import test from "node:test";

import { syncCodeEditorScroll } from "../src/code-editor/scroll-sync.ts";
import { runClient } from "./astro-client.mjs";

const clampedViewport = (maxTop, maxLeft) => {
	let top = 0;
	let left = 0;
	return {
		get scrollTop() { return top; },
		set scrollTop(value) { top = Math.min(value, maxTop); },
		get scrollLeft() { return left; },
		set scrollLeft(value) { left = Math.min(value, maxLeft); },
		style: { translate:"" },
	};
};

test("editor overlays compensate when hidden scroll viewports clamp before the textarea", () => {
	const source = { scrollTop:120, scrollLeft:45 };
	const syntaxViewport = clampedViewport(105, 29);
	const lineViewport = clampedViewport(105, 0);
	const caretViewport = clampedViewport(105, 29);

	syncCodeEditorScroll({ source, syntaxViewport, lineViewport, caretViewport });

	assert.equal(syntaxViewport.style.translate, "-16px -15px");
	assert.equal(lineViewport.style.translate, "0 -15px");
	assert.equal(caretViewport.style.translate, "-16px -15px");
});

test("scrolling moves the drawn code without drawing it again, and an edit draws it", async t => {
	const layer = () => {
		let drawn = 0, content = "";
		const viewport = clampedViewport(Infinity, Infinity);
		return {
			parentElement: viewport,
			get drawn() { return drawn; },
			get innerHTML() { return content; },
			set innerHTML(value) { drawn += 1; content = value; },
			get textContent() { return content; },
			set textContent(value) { drawn += 1; content = value; },
		};
	};
	const syntax = layer(), lines = layer();
	const textarea = Object.assign(new EventTarget(), { value:"a { color: red }", scrollTop:0, scrollLeft:0 });
	const root = {
		dataset:{ codeEditorLanguage:"css", codeEditorWrap:"false" },
		querySelector: selector => ({
			"[data-code-editor-input]":textarea, "[data-syntax-overlay] code":syntax, "[data-line-numbers] code":lines,
		})[selector],
	};
	await runClient(t, "code/CodeEditorSurface", { document:{ documentElement:{}, querySelectorAll:() => [root] } });
	assert.deepEqual([syntax.drawn, lines.drawn], [1, 1]);

	textarea.scrollTop = 300;
	textarea.scrollLeft = 20;
	textarea.dispatchEvent(new Event("scroll"));
	assert.deepEqual([syntax.parentElement.scrollTop, syntax.parentElement.scrollLeft, lines.parentElement.scrollTop], [300, 20, 300]);
	assert.deepEqual([syntax.drawn, lines.drawn], [1, 1]);

	for (const type of ["input", "code-editor:refresh"]) {
		textarea.value += "\nb { color: blue }";
		textarea.dispatchEvent(new Event(type));
	}
	assert.deepEqual([syntax.drawn, lines.drawn], [3, 3]);
	assert.match(syntax.innerHTML, /blue/);
	assert.match(lines.textContent, /3/);
});
