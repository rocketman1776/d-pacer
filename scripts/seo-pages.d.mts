export const SITE: string;
export const PAGES: { slug: string; id: string; name: string }[];
export const GOAL_PAGES: { slug: string }[];
export const calcScript: string;
export function renderPage(page: (typeof PAGES)[number]): string;
export function renderGoalPage(goal: (typeof GOAL_PAGES)[number]): string;
export function renderSitemap(): string;
export function renderRobots(): string;
