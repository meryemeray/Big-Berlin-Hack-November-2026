/**
 * Parser tests on synthetic data shaped like Instagram's (no real posts).
 * Runs with `npm test` inside `browser-extension/`.
 */
import assert from 'node:assert/strict';
import { test } from 'vitest';
import {
  FEED_KEY,
  audioUrlFromDash,
  durationFromDash,
  isInstagramCdnUrl,
  mediaKeyFromUrl,
  parseResponseText,
  postsFromJson,
} from './parse';

const CDN = 'https://scontent-ber1-1.cdninstagram.com/v/t51.1-15';
const imgUrl = (file: string, size: number) =>
  `${CDN}/${file}?stp=dst-jpg_e35_p${size}x${size}&oe=6B10B709`;
const img = (file: string) => ({
  candidates: [
    { url: imgUrl(file, 1080), width: 1080, height: 1350 },
    { url: imgUrl(file, 640), width: 640, height: 800 },
    { url: imgUrl(file, 320), width: 320, height: 400 },
  ],
});

const AUDIO_URL =
  'https://scontent-ber1-1.cdninstagram.com/o1/v/t2/f2/m69/audio_123.mp4?efg=x&_nc_ht=y&oh=z';
const dashManifest = (audioBaseUrl: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT1M3.5S">` +
  `<Period id="0"><AdaptationSet id="0" contentType="video"><Representation id="1v" mimeType="video/mp4" width="360">` +
  `<BaseURL>https://scontent-ber1-1.cdninstagram.com/o1/v/t2/f2/m86/video_360.mp4?a=1&amp;b=2</BaseURL></Representation></AdaptationSet>` +
  `<AdaptationSet id="1" contentType="audio"><Representation id="1a" codecs="mp4a.40.5" mimeType="audio/mp4">` +
  `<AudioChannelConfiguration value="2"/><BaseURL>${audioBaseUrl.replace(/&/g, '&amp;')}</BaseURL></Representation></AdaptationSet></Period></MPD>`;

const photoNode = {
  media: {
    code: 'PHOTO1',
    media_type: 1,
    product_type: 'feed',
    user: { username: 'alice', friendship_status: { following: true, is_feed_favorite: false } },
    caption: { text: 'Guaranteed 10x returns, DM me #crypto #passiveincome #crypto' },
    accessibility_caption: 'Photo by alice on November 23, 2026. May be an image of text.',
    is_paid_partnership: false,
    sponsor_tags: null,
    image_versions2: img('111_222_333_n.jpg'),
  },
  ad: null,
  explore_story: null,
};

const adNode = {
  media: null,
  explore_story: null,
  ad: {
    ad_id: '999',
    label: 'Ad',
    items: [
      {
        code: 'AD1',
        media_type: 2,
        product_type: 'ad',
        user: { username: 'some.brand', friendship_status: { following: true } },
        caption: { text: 'Only 2 left! Offer ends tonight' },
        accessibility_caption: null,
        link_text: 'Learn more',
        image_versions2: img('444_555_666_n.jpg'),
        video_versions: [
          { url: 'https://scontent.cdninstagram.com/v/ad_video.mp4?x=1', width: 720 },
        ],
        video_duration: 13.4,
        has_audio: true,
      },
    ],
  },
};

const suggestedReelNode = {
  media: null,
  ad: null,
  explore_story: {
    media: {
      code: 'REEL1',
      media_type: 2,
      product_type: 'clips',
      user: { username: 'bob', friendship_status: { following: false } },
      caption: null,
      accessibility_caption: null,
      clips_metadata: { music_info: { music_asset_info: { title: 'Some Song' } } },
      image_versions2: img('777_888_999_n.jpg'),
      video_versions: [{ url: 'https://evil.example/not-instagram.mp4', width: 1080 }],
      video_dash_manifest: dashManifest(AUDIO_URL),
      has_audio: true,
    },
  },
};

const carouselNode = {
  media: {
    code: 'CARO1',
    media_type: 8,
    product_type: 'carousel_container',
    user: { username: 'carol', friendship_status: { following: true } },
    caption: { text: 'Weekend' },
    accessibility_caption: 'Photo by carol. May be an image of flowers.',
    is_paid_partnership: true,
    carousel_media: [
      {
        media_type: 1,
        accessibility_caption: 'May be an image of a cake.',
        image_versions2: img('1_2_3_n.jpg'),
      },
      {
        media_type: 2,
        accessibility_caption: '',
        image_versions2: img('4_5_6_n.webp'),
        video_dash_manifest: dashManifest(AUDIO_URL),
        has_audio: false,
      },
    ],
  },
};

const noMediaNode = { media: null, ad: null, explore_story: null, suggested_users: { users: [] } };

const connection = (edges: unknown[]) => ({
  [FEED_KEY]: { edges: edges.map((node) => ({ node })), page_info: { has_next_page: true } },
});

// Same nesting as the inline <script type="application/json" data-sjs> blocks.
const inlineBlock = {
  require: [
    [
      'ScheduledServerJS',
      'handle',
      null,
      [
        {
          __bbox: {
            require: [
              [
                'RelayPrefetchedStreamCache',
                'next',
                [],
                [
                  'adp_PolarisFeedTimelineRootV2QueryRelayPreloader_x',
                  {
                    __bbox: {
                      complete: true,
                      result: {
                        data: connection([photoNode, adNode, suggestedReelNode, noMediaNode]),
                      },
                    },
                  },
                ],
              ],
            ],
          },
        },
      ],
    ],
  ],
};

test('reads posts nested inside an inline HTML block and skips nodes without media', () => {
  const posts = postsFromJson(inlineBlock, 'inline-html', 42);
  assert.deepEqual(
    posts.map((p) => p.signal.id),
    ['PHOTO1', 'AD1', 'REEL1'],
  );
  assert.ok(posts.every((p) => p.source === 'inline-html' && p.receivedAt === 42));
});

test('normal post: caption, alt text, author, deduplicated hashtags, media keys', () => {
  const [photo] = postsFromJson(inlineBlock, 'inline-html');
  assert.ok(photo);
  assert.equal(photo.signal.author, 'alice');
  assert.equal(photo.signal.caption, photoNode.media.caption.text);
  assert.equal(photo.signal.altText, photoNode.media.accessibility_caption);
  assert.deepEqual(photo.signal.hashtags, ['#crypto', '#passiveincome']);
  assert.equal(photo.signal.mediaType, 'photo');
  assert.equal(photo.signal.isSponsored, false);
  assert.equal(photo.signal.isSuggested, false);
  assert.deepEqual(photo.mediaKeys, ['111_222_333_n.jpg']);
});

test('ad: marked sponsored, keeps call-to-action text', () => {
  const ad = postsFromJson(inlineBlock, 'inline-html')[1];
  assert.ok(ad);
  assert.equal(ad.signal.isAd, true);
  assert.equal(ad.signal.isSponsored, true);
  assert.equal(ad.signal.adLinkText, 'Learn more');
  assert.equal(ad.signal.author, 'some.brand');
  assert.equal(ad.signal.mediaType, 'video');
  assert.deepEqual(ad.mediaKeys, ['444_555_666_n.jpg']);
});

test('suggested reel: no caption or alt text, keeps audio title', () => {
  const reel = postsFromJson(inlineBlock, 'inline-html')[2];
  assert.ok(reel);
  assert.equal(reel.signal.isSuggested, true);
  assert.equal(reel.signal.mediaType, 'reel');
  assert.equal(reel.signal.caption, '');
  assert.equal(reel.signal.altText, '');
  assert.equal(reel.signal.audioTitle, 'Some Song');
  assert.equal('adLinkText' in reel.signal, false);
});

test('following: only your own followed accounts count, never ads, suggested posts or paid partnerships', () => {
  const [photo, ad, reel] = postsFromJson(inlineBlock, 'inline-html');
  assert.equal(photo?.signal.isFollowing, true);
  assert.equal(ad?.signal.isFollowing, false); // an ad from a brand you follow is still an ad
  assert.equal(reel?.signal.isFollowing, false);
  const [carousel] = postsFromJson(connection([carouselNode]), 'xhr');
  assert.equal(carousel?.signal.isPaidPartnership, true);
  assert.equal(carousel?.signal.isFollowing, false);

  const favorite = {
    media: {
      ...photoNode.media,
      code: 'FAV1',
      user: { username: 'dana', friendship_status: { following: false, is_feed_favorite: true } },
    },
  };
  const unknown = { media: { ...photoNode.media, code: 'NOFS1', user: { username: 'erin' } } };
  const posts = postsFromJson(connection([favorite, unknown]), 'xhr');
  assert.deepEqual(
    posts.map((p) => p.signal.isFollowing),
    [true, false],
  );
});

test('carousel: joins every image description, collects every image, paid partnership', () => {
  const [caro] = postsFromJson(connection([carouselNode]), 'xhr');
  assert.ok(caro);
  assert.equal(
    caro.signal.altText,
    'Photo by carol. May be an image of flowers. | May be an image of a cake.',
  );
  assert.equal(caro.signal.mediaType, 'carousel');
  assert.equal(caro.signal.isPaidPartnership, true);
  assert.equal(caro.signal.isSponsored, true);
  assert.deepEqual(caro.mediaKeys, ['1_2_3_n.jpg', '4_5_6_n.webp']);
});

test('response text: "for (;;);" prefix, several JSON lines, unrelated lines ignored', () => {
  const text = [
    'for (;;);' + JSON.stringify({ data: connection([photoNode]) }),
    JSON.stringify({ data: { other: true } }),
    '{"broken json',
    JSON.stringify({ data: connection([carouselNode]) }),
  ].join('\n');
  assert.deepEqual(
    parseResponseText(text, 'xhr').map((p) => p.signal.id),
    ['PHOTO1', 'CARO1'],
  );
});

test('non-feed responses return nothing', () => {
  assert.deepEqual(parseResponseText(JSON.stringify({ data: { xdt_viewer: {} } }), 'xhr'), []);
});

test('media: photo picks the smallest image at least 640 px wide', () => {
  const [photo] = postsFromJson(inlineBlock, 'inline-html');
  assert.ok(photo);
  assert.deepEqual(photo.media, [
    {
      kind: 'image',
      imageUrl: imgUrl('111_222_333_n.jpg', 640),
      imageWidth: 640,
      imageHeight: 800,
    },
  ]);
});

test('media: reel gets cover image, decoded audio-only link and duration; non-CDN video link dropped', () => {
  const reel = postsFromJson(inlineBlock, 'inline-html')[2];
  assert.ok(reel);
  assert.equal(reel.media.length, 1);
  const [video] = reel.media;
  assert.ok(video);
  assert.equal(video.kind, 'video');
  assert.equal(video.imageUrl, imgUrl('777_888_999_n.jpg', 640));
  assert.equal(video.audioUrl, AUDIO_URL); // &amp; decoded back to &
  assert.equal(video.durationSec, 63.5);
  assert.equal(video.hasAudio, true);
  assert.equal('videoUrl' in video, false); // evil.example is not Instagram's CDN
});

test('media: video ad without a manifest keeps the MP4 link and video_duration', () => {
  const ad = postsFromJson(inlineBlock, 'inline-html')[1];
  assert.ok(ad);
  const [firstMedia] = ad.media;
  assert.ok(firstMedia);
  assert.equal(firstMedia.kind, 'video');
  assert.equal(firstMedia.videoUrl, 'https://scontent.cdninstagram.com/v/ad_video.mp4?x=1');
  assert.equal(firstMedia.durationSec, 13.4);
  assert.equal('audioUrl' in firstMedia, false);
});

test('media: carousel lists one item per slide, mixing images and videos', () => {
  const [caro] = postsFromJson(connection([carouselNode]), 'xhr');
  assert.ok(caro);
  assert.deepEqual(
    caro.media.map((m) => [m.kind, m.audioUrl ?? null, m.hasAudio ?? null]),
    [
      ['image', null, null],
      ['video', AUDIO_URL, false],
    ],
  );
});

test('dash helpers: audio link only from Instagram CDN over https, duration parsing', () => {
  assert.equal(audioUrlFromDash(dashManifest(AUDIO_URL)), AUDIO_URL);
  assert.equal(audioUrlFromDash(dashManifest('https://evil.example/a.mp4')), null);
  assert.equal(audioUrlFromDash(dashManifest('http://scontent.cdninstagram.com/a.mp4')), null);
  assert.equal(audioUrlFromDash('<MPD></MPD>'), null);
  assert.equal(durationFromDash('mediaPresentationDuration="PT13.44S"'), 13.44);
  assert.equal(durationFromDash('mediaPresentationDuration="PT1H2M3S"'), 3723);
  assert.equal(durationFromDash('<MPD/>'), null);
  assert.equal(isInstagramCdnUrl('https://instagram.fber1-1.fna.fbcdn.net/v/x.jpg'), true);
  assert.equal(isInstagramCdnUrl('https://cdninstagram.com.evil.example/x.jpg'), false);
  assert.equal(isInstagramCdnUrl('https://user:pass@scontent.cdninstagram.com/x.jpg'), false);
  assert.equal(isInstagramCdnUrl('https://scontent.cdninstagram.com:8443/x.jpg'), false);
  assert.equal(isInstagramCdnUrl('https://scontent.cdninstagram.com/v/../secret.jpg'), false);
  assert.equal(isInstagramCdnUrl('not a url'), false);
});

test('mediaKeyFromUrl', () => {
  assert.equal(
    mediaKeyFromUrl(
      'https://scontent-dus1-1.cdninstagram.com/v/t51.82787-15/930975891_18115980710602785_7772549644853923041_n.jpg?stp=dst-jpg_e35_tt6&x=1',
    ),
    '930975891_18115980710602785_7772549644853923041_n.jpg',
  );
  assert.equal(mediaKeyFromUrl('blob:https://www.instagram.com/abc'), null);
});
