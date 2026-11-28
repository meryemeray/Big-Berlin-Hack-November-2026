import type { IconName } from '../icons.ts';

export interface View {
  id: string;
  title: string;
  icon: IconName;
  el: HTMLElement;
}
