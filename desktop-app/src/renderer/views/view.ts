import type { IconName } from '../icons.ts';

export interface View {
  id: string;
  title: string;
  icon: IconName;
  el: HTMLElement;
  /** Optional cleanup hook when switching away (e.g. clearing one-time backup codes from DOM). */
  onHide?: () => void;
}

/** Switches to a page, optionally scrolling to an element id on it. */
export type Navigate = (viewId: string, anchor?: string) => void;
