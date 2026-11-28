/// <reference types="vite/client" />
import type { NutriGuardApi } from '../core/api.ts';

declare global {
  interface Window {
    nutriguard: NutriGuardApi;
  }
}
