import { Field, Input } from "@uxmichael/glut";
import type { ApiFailure } from "../api.ts";
import { useFailureText } from "../hooks.ts";
import { useTexts } from "../texts.ts";

/** Failures that `NameFields` shows at the field. */
export const isAtField = (failure: ApiFailure | null) => failure?.code === "invalid" || failure?.code === "name_taken";

/** Name and description of a team or project; for a board only the name. */
export function NameFields(props: {
  name: string;
  onName: (name: string) => void;
  description?: string;
  onDescription?: (description: string) => void;
  failure: ApiFailure | null;
}) {
  const { name, onName, description, onDescription, failure } = props;
  const t = useTexts();
  const word = useFailureText();
  const own = (path: string) => failure?.issues.find((issue) => issue.path === path)?.message;
  return (
    <>
      <Field label={t("name")} error={failure?.code === "name_taken" ? word(failure) : own("name")}>
        {(control) => (
          <Input
            {...control}
            required
            autoFocus
            maxLength={80}
            value={name}
            onChange={({ target }) => onName(target.value)}
          />
        )}
      </Field>
      {onDescription && (
        <Field label={t("description")} error={own("description")}>
          {(control) => (
            <Input
              {...control}
              maxLength={500}
              value={description}
              onChange={({ target }) => onDescription(target.value)}
            />
          )}
        </Field>
      )}
    </>
  );
}
