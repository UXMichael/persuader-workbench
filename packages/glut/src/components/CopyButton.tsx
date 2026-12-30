import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button, type ButtonProps } from "./Button.tsx";

export interface CopyButtonProps extends Pick<ButtonProps, "small" | "size" | "variant" | "className"> {
  /** What goes to the clipboard. */
  text: string;
  /** The words for doing it, having done it and not being allowed to. */
  children: ReactNode;
  copied: ReactNode;
  failed: ReactNode;
}

/** How long it says how it went. */
const SHOWN = 2_000;

/** Copies a text and says so for two seconds. Show the text as well, so that it can be copied by hand. */
export function CopyButton({ text, children, copied, failed, ...props }: CopyButtonProps) {
  const [state, setState] = useState<"success" | "error">();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    clearTimeout(timer.current);
    try {
      await navigator.clipboard.writeText(text);
      setState("success");
    } catch {
      setState("error");
    }
    timer.current = setTimeout(() => setState(undefined), SHOWN);
  };
  return (
    <Button {...props} state={state} onClick={() => void copy()}>
      {state === "success" ? copied : state === "error" ? failed : children}
    </Button>
  );
}
