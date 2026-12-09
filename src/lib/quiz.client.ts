// Hydrates `.quiz[data-quiz]` blocks (rendered from recovered WeeklyQuiz
// data — see plan/astro-rebuild.md) with click-to-answer feedback, wired
// into gameState.recordQuiz() so the "quiz accuracy" stat on /progress becomes
// real instead of permanently 0%. Loaded once from Base.astro.
import {m} from '../paraglide/messages.js';
import {recordQuiz} from './gameState.ts';

function initQuiz(quiz: Element) {
  if (quiz.hasAttribute('data-hydrated')) return;
  // Only the markdown quick-check format (python-101/normal lessons):
  // `.quiz-q[data-answer]` with `data-idx` buttons. Quiz.astro blocks carry a
  // `[data-quiz-check]` button and are hydrated by their own inline script.
  if (!quiz.querySelector('.quiz-q[data-answer]')) return;
  quiz.setAttribute('data-hydrated', '1');
  const questions = Array.from(quiz.querySelectorAll('.quiz-q'));
  const lessonId = quiz.closest?.('[data-lesson-id]')?.getAttribute('data-lesson-id') ?? '';
  let answered = 0;
  let correct = 0;

  questions.forEach((q) => {
    const answerIdx = Number((q as HTMLElement).dataset.answer);
    const options = Array.from(q.querySelectorAll('.quiz-q__opt')) as HTMLButtonElement[];
    const feedback = q.querySelector('.quiz-q__feedback') as HTMLElement | null;

    options.forEach((opt, idx) => {
      opt.addEventListener('click', async () => {
        if (q.classList.contains('quiz-q--answered')) return;
        q.classList.add('quiz-q--answered');
        const isCorrect = idx === answerIdx;
        opt.classList.add(isCorrect ? 'quiz-q__opt--correct' : 'quiz-q__opt--wrong');
        if (!isCorrect) options[answerIdx]?.classList.add('quiz-q__opt--correct');
        if (feedback) {
          // The verdict is the whole point of the question, and it was a silent
          // DOM change: the element is not a live region, so a screen-reader
          // user pressed Enter and heard nothing.
          feedback.setAttribute('role', 'status');
          feedback.hidden = false;
          feedback.textContent = isCorrect ? m.quiz_feedback_correct() : m.quiz_feedback_wrong();
          feedback.classList.toggle('quiz-q__feedback--correct', isCorrect);
        }
        // The question is closed now, and further clicks are no-ops. Say so --
        // with aria-disabled rather than `disabled`, which would drop focus from
        // the button the learner is standing on.
        options.forEach((b) => b.setAttribute('aria-disabled', 'true'));
        answered++;
        if (isCorrect) correct++;
        try {
          recordQuiz(isCorrect, lessonId || undefined);
        } catch {
          // offline: skip
        }
        document.dispatchEvent(new Event('pda:xp-changed'));

        if (answered === questions.length) {
          const summary = quiz.querySelector('[data-quiz-summary]') as HTMLElement | null;
          if (summary) {
            summary.hidden = false;
            summary.textContent = m.quiz_summary({correct, total: questions.length});
          }
        }
      });
    });
  });
}

export function initQuizzes(root: ParentNode = document) {
  root.querySelectorAll('[data-quiz]').forEach(initQuiz);
}

if (typeof document !== 'undefined') {
  // astro:page-load covers both the initial load and every soft navigation
  // under View Transitions; DOMContentLoaded only ever fires once. But the
  // initial dispatch fires on window's `load` event via Astro's own router
  // script, not this one -- if this deferred bundle is still fetching (cold
  // cache, slow connection) when `load` fires, that one-time event is gone
  // before the listener below ever registers. readyState is 'complete' only
  // after `load` has already fired, so this covers exactly that miss without
  // ever double-firing (either this runs, or the listener does, never both).
  document.addEventListener('astro:page-load', () => initQuizzes());
  if (document.readyState === 'complete') initQuizzes();
}