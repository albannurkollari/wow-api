import { cancel, isCancel } from "@clack/prompts";

/** Ctrl+C or Esc at any prompt ends the run before anything is saved. */
export const answered = <T>(answer: T): Exclude<T, symbol> => {
  if (isCancel(answer)) {
    cancel("Nothing saved.");
    process.exit(0);
  }
  return answer as Exclude<T, symbol>;
};
