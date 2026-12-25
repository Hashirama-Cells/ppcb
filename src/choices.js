// What a customer can choose on our own pages with one tap: the times in a reply, a yes, or none of them. A tap sends
// the exact time ("2026-11-10 10:00"), so the assistant has nothing to read and can't take it for another one.
// Text messages and other websites get the same reply with "Reply 1, 2 or 3 to book" in it.
import { formatSlot } from "./scheduling.js";

const WORDS = { none: "None of these work.", other: "Other times, please." };

export const isChoice = (choice) => Object.hasOwn(WORDS, choice) || isSlot(choice);
function isSlot(text) {
  if (!/^20\d\d-\d\d-\d\d (?:[01]\d|2[0-3]):[0-5]\d$/.test(text)) return false;
  const day = new Date(`${text.slice(0, 10)}T12:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(text.slice(0, 10));
}

// How a tap reads in the conversation.
export const choiceWords = (choice) => WORDS[choice] || formatSlot(choice);

// offer: what the assistant put in this reply (see ScriptedAgent), as {slots, confirm, said, instead}.
// said: the sentence that asks for a "1" or a "YES". instead: what stands there when there are buttons below.
export function choicesFor(reply, { slots, confirm = false, said, instead }) {
  const times = slots.map((slot) => ({ label: confirm ? `Yes, book ${formatSlot(slot)}` : formatSlot(slot), choice: slot }));
  const others = confirm ? { label: "Show me other times", choice: "other" } : { label: "None of these work", choice: "none" };
  return { text: reply.replace(said, () => instead).trim(), options: [...times, others] };
}
