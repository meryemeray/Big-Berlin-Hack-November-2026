import type { AppAction, DemoPost, NutriGrade } from '../data/content.ts';
import { h, icon, wireVeilParallax } from '../lib/dom.ts';

const GRADES: readonly NutriGrade[] = ['A', 'B', 'C', 'D', 'E'];

export function createNutriScale(activeGrade: NutriGrade): HTMLElement {
  return h(
    'span',
    { class: 'nutri-scale', 'aria-label': `Nutri-Score ${activeGrade}` },
    GRADES.map((grade) =>
      h(
        'span',
        {
          class: `nutri-cell${grade === activeGrade ? ' is-active' : ''}`,
          'data-grade': grade,
          'aria-hidden': grade === activeGrade ? 'false' : 'true',
        },
        grade,
      ),
    ),
  );
}

export function createGradeBadge(grade: NutriGrade, prefix = 'Nutri-Score'): HTMLElement {
  return h('span', { class: 'grade-badge', 'data-grade': grade }, `${prefix} ${grade}`);
}

/** Matches browser-extension/src/core/rules.ts and desktop-app/src/core/health.ts bands (<=33 / <=66). */
function healthBand(score: number): 'poor' | 'fair' | 'good' {
  if (score <= 33) return 'poor';
  if (score <= 66) return 'fair';
  return 'good';
}

function healthBandLabel(score: number): string {
  if (score <= 33) return 'Low';
  if (score <= 66) return 'Caution';
  return 'Healthy';
}

export interface PostCardOptions {
  post: DemoPost;
  action: AppAction;
  revealed: boolean;
  onToggleReveal: () => void;
}

export function renderPostCard({
  post,
  action,
  revealed,
  onToggleReveal,
}: PostCardOptions): HTMLElement {
  if (action === 'skip' && !revealed) {
    const undoBtn = h('button', { type: 'button', class: 'btn btn-sm' }, 'Show anyway');
    undoBtn.addEventListener('click', onToggleReveal);
    return h(
      'article',
      { class: 'feed-post-removed', 'data-post-id': post.id },
      h(
        'div',
        { class: 'feed-post-removed-left' },
        createGradeBadge(post.grade, 'Grade'),
        h(
          'span',
          {},
          h('strong', {}, post.title),
          ` · Removed from ${post.platform} feed`,
        ),
      ),
      undoBtn,
    );
  }

  const isBlurred = action === 'blur' && !revealed;

  const avatar = h('div', { class: 'post-avatar', 'aria-hidden': 'true' }, post.initials);
  avatar.style.background = post.avatarColor;

  const bodyChildren: Array<HTMLElement | false> = [
    h(
      'div',
      { class: 'post-header' },
      h(
        'div',
        { class: 'post-author-wrap' },
        avatar,
        h(
          'div',
          {},
          h('div', { class: 'post-author' }, post.author),
          h('div', { class: 'post-meta' }, `${post.platform} · ${post.handle}`),
        ),
      ),
      createNutriScale(post.grade),
    ),
    h('p', { class: 'post-text' }, post.text),
    Boolean(post.mediaCaption) &&
      h(
        'div',
        { class: 'post-media-mock', 'data-tone': post.mediaTone ?? 'neutral' },
        post.mediaTag ? h('span', { class: 'post-media-tag' }, post.mediaTag) : false,
        h('div', { class: 'post-media-caption' }, post.mediaCaption),
      ),
    h(
      'div',
      { class: 'post-actions-row' },
      h('span', {}, post.likes),
      h('span', { class: 'mono' }, `127.0.0.1 · ${post.confidence}%`),
    ),
  ];

  const card = h(
    'article',
    {
      class: `feed-post${isBlurred ? ' is-blurred' : ''}`,
      'data-post-id': post.id,
    },
    h('div', { class: 'feed-post-body' }, bodyChildren),
  );

  if (isBlurred) {
    const band = healthBand(post.healthScore);
    const fill = h('div', { class: 'meter-fill' });
    fill.style.width = `${post.healthScore}%`;

    const revealBtn = h('button', { type: 'button', class: 'ng-reveal-btn' }, 'Show post anyway');
    revealBtn.addEventListener('click', onToggleReveal);

    const content = h(
      'div',
      { class: 'ng-veil-content' },
      h('div', { class: 'ng-veil-icon' }, icon('shield')),
      h('div', { class: 'ng-veil-title' }, post.title),
      createGradeBadge(post.grade),
      h('p', { class: 'ng-veil-reason' }, post.reason),
      h(
        'div',
        { class: 'ng-health' },
        h(
          'div',
          { class: 'ng-health-row' },
          h('span', { class: 'ng-health-label' }, 'Content health'),
          h(
            'span',
            { class: 'ng-health-val tabular' },
            `${post.healthScore}/100 · ${healthBandLabel(post.healthScore)}`,
          ),
        ),
        h('div', { class: 'meter' }, fill),
      ),
      h('span', { class: 'ng-flag-chip' }, `On-device · ${post.confidence}% confident`),
      revealBtn,
    );

    const veil = h('div', { class: `ng-veil band-${band}` }, content);
    wireVeilParallax(veil, content);
    card.append(veil);
  } else if (post.flag === 'benign') {
    card.append(
      h(
        'div',
        { class: 'post-safe-bar' },
        h(
          'span',
          {},
          h('strong', {}, post.hardNegativeNote ?? 'Verified safe'),
          ` — ${post.reason}`,
        ),
        createGradeBadge(post.grade, 'Grade'),
      ),
    );
  } else if (revealed && action !== 'allow') {
    const rehideBtn = h('button', { type: 'button', class: 'btn btn-sm' }, 'Hide again');
    rehideBtn.addEventListener('click', onToggleReveal);
    card.append(
      h(
        'div',
        { class: 'post-revealed-bar' },
        h('span', {}, `Revealed · flagged as ${post.title} (Grade ${post.grade})`),
        rehideBtn,
      ),
    );
  }

  return card;
}
