const SVG_NS = 'http://www.w3.org/2000/svg';

const PATHS = {
  sift: [],
  shield: ['M12 3 4.5 6v5.6c0 4.5 3.2 8.3 7.5 9.4 4.3-1.1 7.5-4.9 7.5-9.4V6Z'],
  chip: [
    'M8 6h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z',
    'M10 10h4v4h-4Z',
    'M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3',
  ],
  check: ['M5 12.5 9.5 17 19 7.5'],
  plus: ['M12 5v14M5 12h14'],
  close: ['M7 7l10 10M17 7 7 17'],
  refresh: ['M19.5 12a7.5 7.5 0 1 1-2.2-5.3', 'M19.5 4.5v4h-4'],
  spark: ['M12 3.5 13.9 10.1 20.5 12 13.9 13.9 12 20.5 10.1 13.9 3.5 12 10.1 10.1Z'],
  help: [
    'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z',
    'M9.7 9.4a2.4 2.4 0 0 1 4.7.7c0 1.6-2.4 2.2-2.4 3.7',
    'M12 17.2v.1',
  ],
  chevron: ['M9.5 6.5 15 12l-5.5 5.5'],
  alert: [
    'M10.3 3.9 2.4 17.5a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z',
    'M12 9.5v4.5',
    'M12 17.2v.1',
  ],
  download: ['M12 4v11', 'M7.5 11.5 12 16l4.5-4.5', 'M5 19.5h14'],
  arrow: ['M5 12h13.5', 'M13 6.5 18.5 12 13 17.5'],
  lock: [
    'M7.5 10.5V8a4.5 4.5 0 0 1 9 0v2.5',
    'M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19v-7a1.5 1.5 0 0 1 1.5-1.5Z',
    'M12 14.5v2.5',
  ],
  key: ['M8.5 15.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z', 'M12.3 10.3 20 10.3M17 10.3v3M19.5 10.3v2.2'],
  phone: [
    'M8.5 3h7A1.5 1.5 0 0 1 17 4.5v15a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 7 19.5v-15A1.5 1.5 0 0 1 8.5 3Z',
    'M11 18h2',
  ],
  trash: [
    'M4.5 7h15',
    'M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2',
    'M6.5 7l.8 11.5a1.5 1.5 0 0 0 1.5 1.5h6.4a1.5 1.5 0 0 0 1.5-1.5L17.5 7',
  ],
} as const;

export type IconName = keyof typeof PATHS;

export function icon(name: IconName, className = 'icon'): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', name === 'sift' ? '1.55' : '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', className);
  for (const d of PATHS[name]) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  if (name === 'sift') {
    const mound = document.createElementNS(SVG_NS, 'path');
    mound.setAttribute('d', 'M6.5 6.8C7.7 4 10 3.2 12 3.2C14 3.2 16.3 4 17.5 6.8H6.5Z');
    mound.setAttribute('fill', '#ebb451');
    mound.setAttribute('fill-opacity', '0.32');
    mound.setAttribute('stroke', 'none');
    svg.append(mound);

    const grains: ReadonlyArray<readonly [string, string, string]> = [
      ['7.8', '5.7', '0.7'],
      ['9.8', '4.3', '0.8'],
      ['12', '3.9', '0.9'],
      ['14.2', '4.3', '0.8'],
      ['16.2', '5.7', '0.7'],
      ['10.9', '5.9', '0.65'],
      ['13.1', '5.9', '0.65'],
    ];
    for (const [cx, cy, r] of grains) {
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', cx);
      dot.setAttribute('cy', cy);
      dot.setAttribute('r', r);
      dot.setAttribute('fill', '#d99530');
      dot.setAttribute('stroke', 'none');
      svg.append(dot);
    }

    // Perforated strainer bar rendered as crisp segmented pills so gaps stay transparent on any surface.
    for (const x of ['4.5', '8.4', '12.5', '16.4']) {
      const seg = document.createElementNS(SVG_NS, 'rect');
      seg.setAttribute('x', x);
      seg.setAttribute('y', '7.1');
      seg.setAttribute('width', '3.1');
      seg.setAttribute('height', '1.7');
      seg.setAttribute('rx', '0.85');
      seg.setAttribute('fill', 'currentColor');
      seg.setAttribute('stroke', 'none');
      svg.append(seg);
    }

    const phone = document.createElementNS(SVG_NS, 'rect');
    phone.setAttribute('x', '7.1');
    phone.setAttribute('y', '10.1');
    phone.setAttribute('width', '9.8');
    phone.setAttribute('height', '12.1');
    phone.setAttribute('rx', '2.2');
    phone.setAttribute('fill', '#16ab54');
    phone.setAttribute('stroke', 'none');
    const screen = document.createElementNS(SVG_NS, 'rect');
    screen.setAttribute('x', '8.3');
    screen.setAttribute('y', '11.6');
    screen.setAttribute('width', '7.4');
    screen.setAttribute('height', '8.5');
    screen.setAttribute('rx', '1.1');
    screen.setAttribute('fill', '#fcfaf5');
    screen.setAttribute('stroke', 'none');
    const check = document.createElementNS(SVG_NS, 'path');
    check.setAttribute('d', 'M10.4 15.9L11.6 17.1L14 14.5');
    check.setAttribute('stroke', '#118f46');
    check.setAttribute('stroke-width', '1.35');
    check.setAttribute('fill', 'none');
    const bar = document.createElementNS(SVG_NS, 'rect');
    bar.setAttribute('x', '10.5');
    bar.setAttribute('y', '21');
    bar.setAttribute('width', '3');
    bar.setAttribute('height', '0.55');
    bar.setAttribute('rx', '0.275');
    bar.setAttribute('fill', '#ffffff');
    bar.setAttribute('fill-opacity', '0.88');
    bar.setAttribute('stroke', 'none');
    svg.append(phone, screen, check, bar);
  }
  return svg;
}
