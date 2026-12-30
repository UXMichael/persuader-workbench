import { useRef, useState, type DragEvent, type ReactNode } from "react";
import { classes } from "../classes.ts";
import { Button } from "./Button.tsx";
import { PlusIcon } from "./Icon.tsx";

export interface FileDropProps {
  /** The word on the button. */
  children: ReactNode;
  /** One line beside it, for example how large a file may be. */
  hint?: ReactNode;
  /** Types or endings as in `<input type="file" accept>`. Dropped files are not checked. */
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  /** Shows that files are on their way; meanwhile it takes no others. */
  busy?: boolean;
  onFiles: (files: File[]) => void;
  className?: string;
}

const hasFiles = ({ dataTransfer }: DragEvent) => dataTransfer.types.includes("Files");

/** Takes files, dropped on it or chosen with its button. */
export function FileDrop(props: FileDropProps) {
  const { children, hint, accept, multiple = true, disabled = false, busy = false, onFiles, className } = props;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const isOff = disabled || busy;
  const take = (files: FileList | null) => {
    const taken = [...(files ?? [])];
    if (taken.length > 0 && !isOff) onFiles(multiple ? taken : taken.slice(0, 1));
  };
  return (
    <div
      className={classes("g-filedrop", over && !isOff && "g-filedrop--over", className)}
      onDragOver={(event) => {
        if (!hasFiles(event)) return;
        // Also when it takes none: otherwise the browser would open the file instead of the page.
        event.preventDefault();
        event.dataTransfer.dropEffect = isOff ? "none" : "copy";
        setOver(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();
        setOver(false);
        take(event.dataTransfer.files);
      }}
    >
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        disabled={isOff}
        onChange={({ target }) => {
          take(target.files);
          // So that the same file can be chosen again.
          target.value = "";
        }}
      />
      <Button
        small
        icon={<PlusIcon />}
        state={busy ? "loading" : undefined}
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        {children}
      </Button>
      {hint && <span className="g-filedrop__hint">{hint}</span>}
    </div>
  );
}
