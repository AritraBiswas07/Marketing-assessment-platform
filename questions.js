'use strict';

/*
 * questions.js — Shared question bank (single source of truth).
 *
 * The SAME questions, competencies, difficulty and count are used by BOTH the
 * gamified and traditional assessments. Only the *presentation* differs on the
 * frontend. Keeping one shared bank is what preserves experimental validity:
 * the only variable that changes between control and test groups is the UI.
 *
 * Three rounds:
 *   1. managerial — managerial judgement / emotional intelligence (EQ)
 *   2. marketing  — core marketing knowledge for the role
 *   3. aptitude   — English + logical/numerical IQ
 *
 * Each question: stable id, prompt, options[], correct (index), points.
 * `correct` is stripped before sending to the client (see publicRounds()).
 */

const ROUNDS = [
  {
    key: 'managerial',
    title: 'Round 1 — Managerial Judgement & EQ',
    blurb: 'Situational judgement and emotional intelligence for a marketing manager.',
    icon: '🧭',
    questions: [
      {
        id: 'mg1',
        prompt: 'A teammate misses a deadline that delays your campaign launch. What is the best first response?',
        options: [
          'Publicly flag their mistake in the team channel so it does not repeat.',
          'Privately ask what happened and how you can help unblock them.',
          'Escalate directly to their manager without speaking to them.',
          'Quietly redo their work yourself and say nothing.',
        ],
        correct: 1,
        points: 100,
      },
      {
        id: 'mg2',
        prompt: 'Two stakeholders demand conflicting priorities for the same sprint. The most effective approach is to:',
        options: [
          'Pick the higher-paid stakeholder’s request.',
          'Do a bit of both and hope it satisfies everyone.',
          'Facilitate a joint conversation to align on shared goals and trade-offs.',
          'Delay both until they resolve it themselves.',
        ],
        correct: 2,
        points: 100,
      },
      {
        id: 'mg3',
        prompt: 'You receive harsh critical feedback on a campaign you led. The emotionally intelligent response is to:',
        options: [
          'Defend the work and explain why the critic is wrong.',
          'Acknowledge the feedback, ask clarifying questions, and identify improvements.',
          'Apologise profusely and disown the campaign.',
          'Ignore it since campaigns are subjective.',
        ],
        correct: 1,
        points: 100,
      },
      {
        id: 'mg4',
        prompt: 'A junior team member seems disengaged in meetings. The best managerial move is to:',
        options: [
          'Assign them less work to reduce pressure.',
          'Call it out in the next group meeting.',
          'Have a 1:1 to understand their perspective and motivations.',
          'Wait to see if it resolves on its own.',
        ],
        correct: 2,
        points: 100,
      },
      {
        id: 'mg5',
        prompt: 'Under a tight launch deadline, data shows a key message may offend part of the audience. You should:',
        options: [
          'Launch anyway; the deadline matters most.',
          'Pause to assess the risk and propose an adjusted message to stakeholders.',
          'Remove the campaign entirely without discussion.',
          'Let the PR team deal with any fallout later.',
        ],
        correct: 1,
        points: 100,
      },
    ],
  },
  {
    key: 'marketing',
    title: 'Round 2 — Marketing Knowledge',
    blurb: 'Core marketing concepts, metrics and strategy.',
    icon: '📈',
    questions: [
      {
        id: 'mk1',
        prompt: 'Which metric best measures the long-term value a customer brings to a business?',
        options: ['CTR (Click-Through Rate)', 'CLV / LTV (Customer Lifetime Value)', 'CPM (Cost per Mille)', 'Bounce Rate'],
        correct: 1,
        points: 100,
      },
      {
        id: 'mk2',
        prompt: 'The "4 Ps" of the classic marketing mix are:',
        options: [
          'Product, Price, Place, Promotion',
          'People, Process, Product, Price',
          'Position, Product, Promotion, Profit',
          'Price, Place, People, Performance',
        ],
        correct: 0,
        points: 100,
      },
      {
        id: 'mk3',
        prompt: 'A campaign has 50,000 impressions and 1,500 clicks. What is the CTR?',
        options: ['0.3%', '3%', '30%', '15%'],
        correct: 1,
        points: 100,
      },
      {
        id: 'mk4',
        prompt: 'Market segmentation primarily helps a marketer to:',
        options: [
          'Reduce total advertising spend to zero.',
          'Target distinct groups with tailored messaging.',
          'Guarantee a product goes viral.',
          'Avoid doing any customer research.',
        ],
        correct: 1,
        points: 100,
      },
      {
        id: 'mk5',
        prompt: 'Which best describes a "brand positioning statement"?',
        options: [
          'A paid ad placement on a search engine.',
          'The physical shelf location of a product in a store.',
          'How a brand wants to be perceived relative to competitors in customers’ minds.',
          'The legal trademark registration of a logo.',
        ],
        correct: 2,
        points: 100,
      },
      {
        id: 'mk6',
        prompt: 'In a marketing funnel, which stage comes immediately AFTER "Consideration"?',
        options: ['Awareness', 'Conversion', 'Advocacy', 'Impression'],
        correct: 1,
        points: 100,
      },
    ],
  },
  {
    key: 'aptitude',
    title: 'Round 3 — English & Aptitude (IQ)',
    blurb: 'Verbal reasoning, logic and numerical aptitude.',
    icon: '🧠',
    questions: [
      {
        id: 'ap1',
        prompt: 'Choose the word closest in meaning to "PROLIFERATE":',
        options: ['Decline', 'Multiply', 'Hesitate', 'Simplify'],
        correct: 1,
        points: 100,
      },
      {
        id: 'ap2',
        prompt: 'Find the next number in the sequence: 2, 6, 12, 20, 30, ?',
        options: ['36', '40', '42', '44'],
        correct: 2,
        points: 100,
      },
      {
        id: 'ap3',
        prompt: 'Choose the correct sentence:',
        options: [
          'The team have submitted their reports yesterday.',
          'The team submitted their reports yesterday.',
          'The team submits their reports yesterday.',
          'The team submit their reports yesterday.',
        ],
        correct: 1,
        points: 100,
      },
      {
        id: 'ap4',
        prompt: 'If all Zorbs are Blibs, and some Blibs are Glonks, which statement is definitely true?',
        options: [
          'All Zorbs are Glonks.',
          'Some Zorbs are Glonks.',
          'All Glonks are Zorbs.',
          'None of these must be true.',
        ],
        correct: 3,
        points: 100,
      },
      {
        id: 'ap5',
        prompt: '"Ephemeral" most nearly means:',
        options: ['Long-lasting', 'Short-lived', 'Colourful', 'Expensive'],
        correct: 1,
        points: 100,
      },
      {
        id: 'ap6',
        prompt: 'A shirt costs $80 after a 20% discount. What was the original price?',
        options: ['$96', '$100', '$120', '$64'],
        correct: 1,
        points: 100,
      },
    ],
  },
];

// Server-side scoring helper: given { round_key: { question_id: answer_index } }
// returns per-round + total scores and a flat list of graded responses.
function grade(answersByRound) {
  const round_scores = {};
  const responses = [];
  let total_score = 0;
  let max_score = 0;

  for (const round of ROUNDS) {
    let score = 0;
    let max = 0;
    const given = (answersByRound && answersByRound[round.key]) || {};
    for (const q of round.questions) {
      max += q.points;
      const ansRaw = given[q.id];
      const answer_index = ansRaw === undefined || ansRaw === null ? null : Number(ansRaw);
      const is_correct = answer_index === q.correct;
      const points_earned = is_correct ? q.points : 0;
      score += points_earned;
      responses.push({
        round_key: round.key,
        question_id: q.id,
        answer_index,
        is_correct,
        points_earned,
      });
    }
    round_scores[round.key] = { score, max };
    total_score += score;
    max_score += max;
  }
  return { round_scores, total_score, max_score, responses };
}

// Client-safe rounds (correct answers removed).
function publicRounds() {
  return ROUNDS.map((r) => ({
    key: r.key,
    title: r.title,
    blurb: r.blurb,
    icon: r.icon,
    questions: r.questions.map((q) => ({
      id: q.id,
      prompt: q.prompt,
      options: q.options,
      points: q.points,
    })),
  }));
}

function totalQuestions() {
  return ROUNDS.reduce((n, r) => n + r.questions.length, 0);
}

module.exports = { ROUNDS, grade, publicRounds, totalQuestions };
