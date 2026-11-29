import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import type { ComponentProps } from "react";
import { Button } from "./button";

export const Dialog = DialogPrimitive.Root;
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;
export const DialogClose = DialogPrimitive.Close;

export function DialogContent(props: ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-20 bg-black/65 backdrop-blur-xs" />
      <DialogPrimitive.Content
        className="fixed top-1/2 left-1/2 z-30 max-h-[calc(100dvh-2rem)] w-[min(420px,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-lg border bg-popover p-5 shadow-2xl"
        {...props}
      >
        {props.children}
        <DialogClose asChild>
          <Button className="absolute top-3 right-3" size="icon" variant="ghost" aria-label="Close dialog"><X /></Button>
        </DialogClose>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
