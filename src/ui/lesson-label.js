// Round 68: the lesson is named on the button, not only behind it.
//
// Playtest at 390x844 from a fresh start: since the wide audience pass the
// briefing's lesson card waits behind More and the results' lesson card at
// the very end of Details, both closed. A player who just taps Begin and
// Next level never sees the level's public health idea at all, which is half
// of what the game is for (item 5: one lesson per level, named in the
// briefing and the debrief).
//
// The fix adds no height: the disclosure that holds the lesson card names
// the lesson itself. "More" becomes "Lesson: Act early" on the briefing and
// "Details" becomes "Lesson: Act early" on the results, so the idea is read
// every time in one glance, and one tap opens the full sentence. Levels with
// no lesson (none today, but a Daily or a future level might) keep the plain
// word. On the results the lesson card is now the first thing inside Details.

// Longest lesson title the summary pill shows in full at 390 px wide.
export const LESSON_LABEL_MAX = 30;

// What the summary should say for a lesson title. null or empty keeps the
// plain word (More, Details).
export function lessonSummaryParts(title, plain = 'More') {
    const t = typeof title === 'string' ? title.trim() : '';
    if (!t) return { lesson: false, kicker: '', text: plain, aria: plain };
    return { lesson: true, kicker: 'Lesson', text: t, aria: `Lesson: ${t}. Tap for more.` };
}

// Label the <summary> of the <details> holding `card` (a lesson card). The
// summary's own first text is kept as the plain word for levels without a
// lesson. Safe without a DOM or outside a <details>.
export function labelLessonSummary(card, title) {
    const details = card?.closest?.('details');
    const summary = details?.querySelector?.(':scope > summary');
    if (!summary) return null;
    if (!summary.dataset.plain) summary.dataset.plain = summary.textContent.trim() || 'More';
    const parts = lessonSummaryParts(title, summary.dataset.plain);
    summary.classList.toggle('lesson-summary', parts.lesson);
    summary.textContent = '';
    if (parts.lesson) {
        const kicker = summary.ownerDocument.createElement('span');
        kicker.className = 'lesson-summary-kicker';
        kicker.textContent = parts.kicker;
        const text = summary.ownerDocument.createElement('span');
        text.className = 'lesson-summary-text';
        text.textContent = parts.text;
        summary.append(kicker, text);
        summary.setAttribute('aria-label', parts.aria);
    } else {
        summary.textContent = parts.text;
        summary.removeAttribute('aria-label');
    }
    return parts;
}
