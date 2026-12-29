import type { ApiFailure } from "../api.ts";
import { useTexts } from "../texts.ts";

/** Which workflows still need what somebody wanted to delete, or null when that is not the reason. */
export function useUsedBy(): (failure: ApiFailure) => string | null {
  const t = useTexts();
  return ({ issues }) => {
    const names = issues.filter(({ path }) => path === "used_by").map(({ message }) => message);
    return names.length > 0 ? t("flow.usedBy", { names: names.join(", ") }) : null;
  };
}
