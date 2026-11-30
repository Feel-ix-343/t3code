import type { ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { GitForkIcon } from "lucide-react";
import { useState, type ReactElement, type SyntheticEvent } from "react";

import { useForkThread } from "../hooks/useForkThread";
import { Button } from "./ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "./ui/popover";
import { Textarea } from "./ui/textarea";
import { Tooltip, TooltipPopup, TooltipTrigger } from "./ui/tooltip";

const stopPropagation = (event: SyntheticEvent) => event.stopPropagation();

/** A fork button whose popover takes the fork's first message; sending forks and opens it. */
export function ForkPromptPopover(props: {
  readonly threadRef: ScopedThreadRef;
  /** The button element; the fork icon is rendered inside it. */
  readonly trigger: ReactElement;
  readonly iconClassName?: string;
  readonly side?: "top" | "bottom" | "left" | "right";
  readonly align?: "start" | "center" | "end";
}) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  // Kept here so a closed popover keeps its draft.
  const [text, setText] = useState("");
  const label = gt("Fork with a new prompt");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={props.trigger}
              aria-label={label}
              onClick={stopPropagation}
              onPointerDown={stopPropagation}
            />
          }
        >
          <GitForkIcon aria-hidden className={props.iconClassName} />
        </TooltipTrigger>
        <TooltipPopup side="top">{label}</TooltipPopup>
      </Tooltip>
      <PopoverPopup
        side={props.side ?? "bottom"}
        align={props.align ?? "start"}
        width="md"
        padding="compact"
        aria-label={label}
      >
        <ForkPromptForm
          threadRef={props.threadRef}
          text={text}
          onTextChange={setText}
          onForked={() => {
            setText("");
            setOpen(false);
          }}
        />
      </PopoverPopup>
    </Popover>
  );
}

// Mounted only while the popover is open, so idle rows hold no command hooks.
function ForkPromptForm(props: {
  readonly threadRef: ScopedThreadRef;
  readonly text: string;
  readonly onTextChange: (text: string) => void;
  readonly onForked: () => void;
}) {
  const gt = useGT();
  const forkThread = useForkThread();
  const [busy, setBusy] = useState(false);
  const prompt = props.text.trim();

  const submit = async () => {
    if (prompt.length === 0 || busy) return;
    setBusy(true);
    const forked = await forkThread({ sourceThreadRef: props.threadRef, prompt }).finally(() =>
      setBusy(false),
    );
    if (forked) props.onForked();
  };

  return (
    // The popup portals out, but its events still bubble to a host such as a sidebar row.
    <form
      className="flex flex-col gap-2"
      onClick={stopPropagation}
      onPointerDown={stopPropagation}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Textarea
        size="sm"
        rows={3}
        autoFocus
        value={props.text}
        disabled={busy}
        placeholder={gt("Ask the fork to do something…")}
        aria-label={gt("First message for the fork")}
        onChange={(event) => props.onTextChange(event.target.value)}
        onKeyDown={(event) => {
          // Escape reaches the popover's dismiss listener; other keys stay out of the host's shortcuts.
          if (event.key === "Escape") return;
          event.stopPropagation();
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void submit();
          }
        }}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">
          <T>Forks this thread with its history, then sends this.</T>
        </span>
        <Button type="submit" size="xs" disabled={prompt.length === 0 || busy}>
          <T>Fork</T>
        </Button>
      </div>
    </form>
  );
}
