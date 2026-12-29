import { expect, it } from "vitest";
import { addRecentMistake } from "../src/lib/recent-mistakes";

it("puts the newest mistake first, keeps five, and ignores duplicate events", () => {
  const recent: { id: string }[] = [];
  for (let id = 1; id <= 6; id++) addRecentMistake(recent, { id: String(id) });

  expect(recent.map((mistake) => mistake.id)).toEqual(["6", "5", "4", "3", "2"]);
  expect(addRecentMistake(recent, { id: "6" })).toBe(false);
  expect(recent.map((mistake) => mistake.id)).toEqual(["6", "5", "4", "3", "2"]);
});
