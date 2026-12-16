import { useNavigate } from "@tanstack/react-router";
import { Flag } from "lucide-react";
import { clearActiveSession } from "@/lib/active-session";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

interface QuitGameButtonProps {
  onBeforeQuit?: () => void;
  label?: string;
}

export function QuitGameButton({ onBeforeQuit, label = "Quit Game" }: QuitGameButtonProps) {
  const navigate = useNavigate();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center justify-center gap-2 rounded-[14px] border border-border bg-card px-4 py-3 text-muted-foreground transition active:text-destructive type-button"
        >
          <Flag className="h-4 w-4" /> {label}
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent className="max-w-[400px] rounded-[28px]">
        <AlertDialogHeader>
          <AlertDialogTitle>Quit session?</AlertDialogTitle>
          <AlertDialogDescription>Your progress will be lost.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => {
              clearActiveSession();
              onBeforeQuit?.();
              navigate({ to: "/" });
            }}
          >
            Quit
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
