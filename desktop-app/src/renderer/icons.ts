const SVG_NS = 'http://www.w3.org/2000/svg';

const PATHS = {
  sift: ['M4.5 6.4H19.5L14.7 9.6H9.3L4.5 6.4Z'],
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
    const grains: ReadonlyArray<readonly [string, string, string]> = [
      ['7.2', '3.2', '0.85'],
      ['10.2', '2.3', '0.95'],
      ['13.8', '2.5', '0.9'],
      ['16.8', '3.2', '0.8'],
      ['9', '4.7', '0.75'],
      ['12', '4.4', '0.9'],
      ['15', '4.7', '0.75'],
    ];
    for (const [cx, cy, r] of grains) {
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', cx);
      dot.setAttribute('cy', cy);
      dot.setAttribute('r', r);
      dot.setAttribute('fill', '#ecc168');
      dot.setAttribute('stroke', 'none');
      svg.append(dot);
    }
    const phone = document.createElementNS(SVG_NS, 'rect');
    phone.setAttribute('x', '8.1');
    phone.setAttribute('y', '11.4');
    phone.setAttribute('width', '7.8');
    phone.setAttribute('height', '10.8');
    phone.setAttribute('rx', '1.75');
    phone.setAttribute('fill', '#38d16a');
    phone.setAttribute('stroke', 'none');
    const screen = document.createElementNS(SVG_NS, 'rect');
    screen.setAttribute('x', '9');
    screen.setAttribute('y', '12.75');
    screen.setAttribute('width', '6');
    screen.setAttribute('height', '7.7');
    screen.setAttribute('rx', '0.85');
    screen.setAttribute('fill', '#ffffff');
    screen.setAttribute('fill-opacity', '0.2');
    screen.setAttribute('stroke', 'none');
    const bar = document.createElementNS(SVG_NS, 'rect');
    bar.setAttribute('x', '10.55');
    bar.setAttribute('y', '21.05');
    bar.setAttribute('width', '2.9');
    bar.setAttribute('height', '0.55');
    bar.setAttribute('rx', '0.275');
    bar.setAttribute('fill', '#ffffff');
    bar.setAttribute('fill-opacity', '0.8');
    bar.setAttribute('stroke', 'none');
    svg.append(phone, screen, bar);
  }
  return svg;
}
