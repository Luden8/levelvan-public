// Окна открываются из любого места страницы событием, без общего состояния.
export type AuthMode = "login" | "register" | "reset";

export const AUTH_EVENT = "lv:auth";
export const SEARCH_EVENT = "lv:search";

export const openAuth = (mode: AuthMode = "login", next?: string) =>
  window.dispatchEvent(new CustomEvent(AUTH_EVENT, { detail: { mode, next } }));

export const openSearch = () => window.dispatchEvent(new CustomEvent(SEARCH_EVENT));
