import type { UiState } from '../store.ts';
/** A página acesa na barra de cima: os projetos abrem na coluna, o resto é a vista atrás dela. */
export const focusView = (ui: UiState): 'map' | 'work' | 'week' | 'projects' | null =>
  ui.settings ? null : ui.projects ? 'projects' : ui.focus ? 'map' : ui.view;
