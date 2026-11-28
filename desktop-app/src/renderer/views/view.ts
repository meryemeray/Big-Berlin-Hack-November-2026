import type { IconName } from '../icons.ts';

export interface View {
  id: string;
  title: string;
  icon: IconName;
  el: HTMLElement;
}

/** Switches to a page, optionally scrolling to an element id on it. */
export type Navigate = (viewId: string, anchor?: string) => void;
