import type { SolveResult } from "@/lib/types";

export function withCommerceActions(result: SolveResult, _text: string): SolveResult {
  return {
    ...result,
    actions: result.actions.filter((action) => action.type !== "ITEM_BEG_SHARE"),
  };
}
