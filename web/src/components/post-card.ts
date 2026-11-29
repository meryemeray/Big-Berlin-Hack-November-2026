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

function buildInstagramBody(post: DemoPost): HTMLElement {
  const avatar = h('div', { class: 'post-avatar ig-avatar', 'aria-hidden': 'true' }, post.initials);
  avatar.style.background = post.avatarColor;

  const avatarWrap = post.isSponsored
    ? h('div', { class: 'ig-ring is-sponsored' }, avatar)
    : h('div', { class: 'ig-ring' }, avatar);

  const mediaFrame = h(
    'div',
    { class: 'post-media ig-media' },
    h('img', {
      class: 'post-media-img',
      src: post.imageUrl,
      alt: post.imageAlt,
      loading: 'lazy',
      decoding: 'async',
    }),
  );

  return h(
    'div',
    { class: 'feed-post-body is-instagram' },
    h(
      'div',
      { class: 'ig-header' },
      h(
        'div',
        { class: 'post-author-wrap' },
        avatarWrap,
        h(
          'div',
          { class: 'post-author-meta' },
          h(
            'div',
            { class: 'ig-handle-row' },
            h('span', { class: 'post-author' }, post.username),
            post.verified ? h('span', { class: 'verified-badge', 'aria-hidden': 'true' }, '✓') : false,
            !post.isSponsored ? h('span', { class: 'ig-time' }, `· ${post.timeAgo}`) : false,
          ),
          h('div', { class: 'post-meta' }, post.isSponsored ? 'Sponsored' : post.author),
        ),
      ),
      h('div', { class: 'post-header-right' }, createNutriScale(post.grade), h('span', { class: 'post-more', 'aria-hidden': 'true' }, icon('more'))),
    ),
    mediaFrame,
    post.isSponsored && post.ctaText
      ? h(
          'div',
          { class: 'ig-cta-bar', 'aria-hidden': 'true' },
          h('span', { class: 'ig-cta-label' }, post.ctaText),
          icon('arrowRight'),
        )
      : false,
    h(
      'div',
      { class: 'ig-actions', 'aria-hidden': 'true' },
      h(
        'div',
        { class: 'ig-actions-left' },
        icon('heart', 'social-icon'),
        icon('comment', 'social-icon'),
        icon('send', 'social-icon'),
      ),
      icon('bookmark', 'social-icon'),
    ),
    h(
      'div',
      { class: 'ig-footer' },
      h('div', { class: 'ig-likes' }, post.likeCount),
      h(
        'p',
        { class: 'post-text ig-caption' },
        h('strong', { class: 'ig-caption-user' }, `${post.username} `),
        post.text,
      ),
      h(
        'div',
        { class: 'ig-meta-foot' },
        h('span', {}, `View all ${post.commentCount}`),
        h('span', { class: 'mono' }, `127.0.0.1 · ${post.confidence}%`),
      ),
    ),
  );
}

function buildLinkedInBody(post: DemoPost): HTMLElement {
  const avatar = h('div', { class: 'post-avatar li-avatar', 'aria-hidden': 'true' }, post.initials);
  avatar.style.background = post.avatarColor;

  return h(
    'div',
    { class: 'feed-post-body is-linkedin' },
    h(
      'div',
      { class: 'li-header' },
      h(
        'div',
        { class: 'post-author-wrap' },
        avatar,
        h(
          'div',
          { class: 'post-author-meta' },
          h(
            'div',
            { class: 'li-name-row' },
            h('span', { class: 'post-author' }, post.author),
            post.verified ? h('span', { class: 'li-verified', 'aria-hidden': 'true' }, '✓') : false,
            h('span', { class: 'li-degree' }, '· 1st'),
          ),
          h('div', { class: 'post-meta li-headline' }, post.subtitle ?? post.handle),
          h(
            'div',
            { class: 'li-time-row' },
            h('span', {}, `${post.timeAgo} ·`),
            icon('globe', 'li-globe'),
          ),
        ),
      ),
      h(
        'div',
        { class: 'post-header-right' },
        createNutriScale(post.grade),
        h('span', { class: 'li-follow', 'aria-hidden': 'true' }, '+ Follow'),
      ),
    ),
    h('p', { class: 'post-text li-text' }, post.text),
    h(
      'div',
      { class: 'post-media li-media' },
      h('img', {
        class: 'post-media-img',
        src: post.imageUrl,
        alt: post.imageAlt,
        loading: 'lazy',
        decoding: 'async',
      }),
    ),
    h(
      'div',
      { class: 'li-counts' },
      h(
        'span',
        { class: 'li-reactions' },
        h(
          'span',
          { class: 'li-react-dots', 'aria-hidden': 'true' },
          h('span', { class: 'li-dot is-like' }),
          h('span', { class: 'li-dot is-insight' }),
          h('span', { class: 'li-dot is-love' }),
        ),
        post.likeCount,
      ),
      h('span', { class: 'li-counts-right' }, `${post.commentCount} · `, h('span', { class: 'mono' }, `127.0.0.1 · ${post.confidence}%`)),
    ),
    h(
      'div',
      { class: 'li-actions', 'aria-hidden': 'true' },
      h('span', { class: 'li-action-btn' }, icon('thumbsUp', 'social-icon-sm'), 'Like'),
      h('span', { class: 'li-action-btn' }, icon('comment', 'social-icon-sm'), 'Comment'),
      h('span', { class: 'li-action-btn' }, icon('repost', 'social-icon-sm'), 'Repost'),
      h('span', { class: 'li-action-btn' }, icon('send', 'social-icon-sm'), 'Send'),
    ),
  );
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
  const body = post.platform === 'Instagram' ? buildInstagramBody(post) : buildLinkedInBody(post);

  const card = h(
    'article',
    {
      class: `feed-post platform-${post.platform.toLowerCase()}${isBlurred ? ' is-blurred' : ''}`,
      'data-post-id': post.id,
    },
    body,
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
      h('div', { class: 'ng-veil-icon' }, icon('sift')),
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
