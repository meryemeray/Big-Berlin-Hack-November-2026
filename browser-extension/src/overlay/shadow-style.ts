import tokensCss from '../styles/tokens.css?inline';
import { h } from './h';

/** A <style> for a shadow root: shared design tokens first, then the component's own CSS. */
export function shadowStyle(componentCss: string): HTMLStyleElement {
  return h('style', {}, tokensCss, componentCss);
}
