// Round 68: the More (briefing) and Details (results) pills name the lesson.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { lessonSummaryParts, labelLessonSummary, LESSON_LABEL_MAX } from '../src/ui/lesson-label.js';
import { LESSONS, lessonFor } from '../src/config/lessons.js';
import { LEVELS } from '../src/config/levels.js';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

// A tiny stand-in for the DOM: just enough for labelLessonSummary.
function fakeSummary(text) {
    const kids = [];
    const attrs = {};
    const classes = new Set(['briefing-more-summary']);
    const doc = {
        createElement: () => ({ className: '', textContent: '' }),
    };
    const summary = {
        ownerDocument: doc,
        dataset: {},
        _text: text,
        get textContent() {
            return kids.length ? kids.map((k) => k.textContent).join(' ') : this._text;
        },
        set textContent(v) {
            kids.length = 0;
            this._text = v;
        },
        append: (...k) => kids.push(...k),
        kids,
        classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), contains: (c) => classes.has(c) },
        setAttribute: (k, v) => (attrs[k] = v),
        removeAttribute: (k) => delete attrs[k],
        attrs,
    };
    const details = { querySelector: (sel) => (sel === ':scope > summary' ? summary : null) };
    const card = { closest: (sel) => (sel === 'details' ? details : null) };
    return { summary, card };
}

describe('round 68: the lesson is named on the More and Details pills', () => {
    it('a lesson title becomes "Lesson" plus the title; no title keeps the plain word', () => {
        expect(lessonSummaryParts('Act early', 'More')).toEqual({ lesson: true, kicker: 'Lesson', text: 'Act early', aria: 'Lesson: Act early. Tap for more.' });
        expect(lessonSummaryParts(null, 'Details')).toMatchObject({ lesson: false, text: 'Details' });
        expect(lessonSummaryParts('   ', 'More')).toMatchObject({ lesson: false, text: 'More' });
    });

    it('labels the summary of the details that holds the card, and goes back to the plain word', () => {
        const { summary, card } = fakeSummary('Details');
        labelLessonSummary(card, 'Keep R below 1');
        expect(summary.kids.map((k) => k.textContent)).toEqual(['Lesson', 'Keep R below 1']);
        expect(summary.kids.map((k) => k.className)).toEqual(['lesson-summary-kicker', 'lesson-summary-text']);
        expect(summary.attrs['aria-label']).toBe('Lesson: Keep R below 1. Tap for more.');
        expect(summary.classList.contains('lesson-summary')).toBe(true);
        // A later level with no lesson: the pill says Details again.
        labelLessonSummary(card, null);
        expect(summary.textContent).toBe('Details');
        expect(summary.attrs['aria-label']).toBeUndefined();
        expect(summary.classList.contains('lesson-summary')).toBe(false);
    });

    it('is safe without a DOM or outside a details', () => {
        expect(labelLessonSummary(null, 'Act early')).toBeNull();
        expect(labelLessonSummary({ closest: () => null }, 'Act early')).toBeNull();
    });

    it('every level has a lesson whose title fits the pill on a 390 px phone', () => {
        expect(LEVELS.length).toBeGreaterThanOrEqual(80);
        for (const level of LEVELS) {
            const lesson = lessonFor(level.id);
            expect(lesson?.title, level.id).toBeTruthy();
            expect(lesson.title.length, level.id).toBeLessThanOrEqual(LESSON_LABEL_MAX);
        }
        for (const l of Object.values(LESSONS)) expect(l.title.length).toBeLessThanOrEqual(LESSON_LABEL_MAX);
    });

    it('fillLessonCard labels the pill, so the briefing, the Daily and the results all get it', () => {
        const src = read('src/ui/briefing.js');
        expect(src).toMatch(/labelLessonSummary\(card, show \? title : null\)/);
        expect(src).toMatch(/import '\.\/lesson-label\.css'/);
    });

    it('on the results the lesson card is the first thing inside Details', () => {
        const html = read('index.html');
        const open = html.indexOf('<details class="results-details" id="results-details">');
        const lesson = html.indexOf('id="game-over-lesson"');
        const close = html.indexOf('</details>', html.indexOf('id="averted"'));
        expect(lesson).toBeGreaterThan(open);
        expect(lesson).toBeLessThan(html.indexOf('id="final-difficulty-badge"'));
        expect(lesson).toBeLessThan(close);
        // The briefing's lesson card was already first inside More.
        const more = html.indexOf('<summary class="briefing-more-summary">More</summary>');
        expect(html.indexOf('id="briefing-lesson"')).toBeGreaterThan(more);
        expect(html.indexOf('id="briefing-lesson"')).toBeLessThan(html.indexOf('class="disease-dynamics"'));
    });

    it('the long title shrinks with an ellipsis instead of wrapping the pill', () => {
        const css = read('src/ui/lesson-label.css');
        expect(css).toMatch(/\.lesson-summary-text \{[^}]*text-overflow:\s*ellipsis/);
        expect(css).toMatch(/\.lesson-summary-text \{[^}]*white-space:\s*nowrap/);
    });

    it('uses no em dashes in the new code', () => {
        for (const f of ['src/ui/lesson-label.js', 'src/ui/lesson-label.css', 'tests/round68-lesson-label.test.js']) expect(read(f)).not.toMatch(new RegExp(String.fromCharCode(0x2014)));
    });
});
