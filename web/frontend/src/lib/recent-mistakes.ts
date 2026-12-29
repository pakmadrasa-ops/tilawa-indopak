export function addRecentMistake<T extends { id: string }>(recent: T[], mistake: T): boolean {
  if (recent.some((item) => item.id === mistake.id)) return false;
  recent.unshift(mistake);
  if (recent.length > 5) recent.length = 5;
  return true;
}
