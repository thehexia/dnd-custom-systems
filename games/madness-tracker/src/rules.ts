import { randomInt } from "node:crypto";

export const categories = ["short", "long", "indefinite"] as const;
type Category = typeof categories[number];
type Entry = readonly [number, string];

const tables: Record<Category, readonly Entry[]> = {
  short: [
    [20, "Paralyzed until this effect ends or the character takes damage."],
    [30, "Incapacitated and overcome by bouts of laughter, crying, or screaming."],
    [40, "Frightened. Use both movement and the action each round to escape the source."],
    [50, "Incoherent speech prevents conversation and casting spells."],
    [60, "Spend the action each round attacking whichever creature is closest."],
    [70, "Hallucinations impose disadvantage on ability checks."],
    [75, "Follow instructions unless they clearly threaten personal safety."],
    [80, "Overwhelming craving to eat an unusual substance."],
    [90, "Stunned."],
    [100, "Unconscious."],
  ],
  long: [
    [10, "Compelled to repeat a particular activity."],
    [20, "Hallucinations impose disadvantage on ability checks."],
    [30, "Paranoia imposes disadvantage on Wisdom and Charisma checks."],
    [40, "Repelled by a chosen thing as though subject to Antipathy."],
    [45, "Convinced a chosen potion has taken effect."],
    [55, "More than 30 feet from a chosen lucky person or object, take disadvantage on attacks, ability checks, and saves."],
    [65, "Blinded (25% chance) or deafened (75% chance). Resolve the secondary roll at the table."],
    [75, "Tremors impose disadvantage on Strength- or Dexterity-based attacks, ability checks, and saves."],
    [85, "Remember your identity and retain ancestry and class features, but lose recognition of others and memories from before the effect."],
    [90, "After taking damage, make a DC 15 Wisdom save. On failure, suffer Confusion for one minute."],
    [95, "Unable to speak."],
    [100, "Unconscious. Shaking or damage cannot wake the character."],
  ],
  indefinite: [
    [15, "Depend on intoxication to feel stable."],
    [25, "Refuse to part with anything found."],
    [30, "Imitate a familiar person’s clothing, habits, and identity."],
    [35, "Distort the truth to hold others’ attention."],
    [45, "Pursue one goal at the expense of every other concern."],
    [50, "Feel indifferent to events nearby."],
    [55, "Resent the constant scrutiny you perceive from others."],
    [70, "Believe yourself superior in every respect."],
    [80, "Believe powerful foes are tracking you through agents wherever you go."],
    [85, "Trust only an unseen companion."],
    [95, "Find grave situations especially amusing."],
    [100, "Take pleasure in killing."],
  ],
};

export function isCategory(value: unknown): value is Category {
  return categories.some((category) => category === value);
}

export function prepareEffect(category: Category, result?: unknown, duration?: unknown) {
  const roll = result === undefined ? randomInt(1, 101) : result;
  if (typeof roll !== "number" || !Number.isInteger(roll) || roll < 1 || roll > 100) {
    throw new RangeError("Enter a whole-number table result from 1 to 100.");
  }
  const description = tables[category].find(([upper]) => roll <= upper)![1];
  if (category === "indefinite") {
    if (duration !== undefined) throw new RangeError("Indefinite effects have no duration.");
    return { category, roll, description, duration: null };
  }
  const step = category === "short" ? 1 : 10;
  const amount = duration === undefined ? randomInt(1, 11) * step : duration;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount < step || amount > 10 * step || amount % step) {
    throw new RangeError(category === "short" ? "Enter 1 to 10 minutes." : "Enter 10 to 100 hours in increments of 10.");
  }
  return { category, roll, description, duration: amount };
}
