export const SITE: string;
export const PAGES: { slug: string; id: string; name: string }[];
export const calcScript: string;
export function renderPage(page: (typeof PAGES)[number]): string;
export function renderSitemap(): string;
export function renderRobots(): string;
