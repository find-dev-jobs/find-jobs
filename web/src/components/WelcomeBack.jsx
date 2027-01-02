// Shown once to someone who used Find Jobs at its old address (jobs.ypatodkar.com),
// on their first visit to find-dev-jobs.org. Who that is, and what they brought with
// them, comes from lib/moved.js; a first-time visitor never sees it.
import { useRef, useState } from "react";
import {
  ArrowRightIcon, BookmarkIcon, CheckIcon, CopyIcon, EyeIcon, LogInIcon,
  Settings2Icon, SlidersHorizontalIcon,
} from "lucide-react";
import LogoMark from "./LogoMark.jsx";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { carriedCounts, dismissWelcome, useMoved, welcomeShowing } from "@/lib/moved.js";

const OLD = "jobs.ypatodkar.com";
const NEW = "find-dev-jobs.org";

const TILES = {
  saved: { Icon: BookmarkIcon, one: "saved job", many: "saved jobs" },
  filters: { Icon: SlidersHorizontalIcon, one: "saved filter", many: "saved filters" },
  opened: { Icon: EyeIcon, one: "role opened", many: "roles opened" },
};

function Tile({ Icon, value, label }) {
  return (
    <div className="flex flex-col items-center gap-1 rounded-lg border px-2 py-3 text-center">
      <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
      {value != null && <span className="tabular text-lg leading-none font-semibold">{value.toLocaleString()}</span>}
      <span className="text-xs text-muted-foreground">{label}</span>
    </div>
  );
}

function CopyAddress() {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`https://${NEW}/`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* no clipboard: the address is on screen */ }
  };
  return (
    <Button variant="outline" onClick={copy}>
      {copied ? <CheckIcon data-icon="inline-start" /> : <CopyIcon data-icon="inline-start" />}
      {copied ? "Copied" : "Copy new address"}
    </Button>
  );
}

export default function WelcomeBack() {
  const moved = useMoved();
  const box = useRef(null);
  const [choice, setChoice] = useState(null);
  if (!welcomeShowing(moved)) return null;
  const importApproved = choice?.pending === moved.accountImport && choice?.approved === true;
  const carried = carriedCounts(moved.keys);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) dismissWelcome(); }}>
      <DialogContent
        id="welcome-back"
        ref={box}
        className="gap-6 max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-[460px]"
        // Focus the dialog itself, not a button: a ring on "Start browsing" before
        // anyone has touched a key reads as already selected. Tab reaches both buttons.
        onOpenAutoFocus={(e) => { e.preventDefault(); box.current?.focus(); }}
      >
        <DialogHeader className="items-center gap-3 text-center sm:text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-muted">
            <LogoMark className="size-6" />
          </span>
          <div className="grid gap-1.5">
            <DialogTitle className="text-xl font-semibold tracking-tight">Welcome back</DialogTitle>
            <DialogDescription className="text-balance">
              Find Jobs is now Find Dev Jobs, at a new address. Same roles, still updated twice a day.
            </DialogDescription>
          </div>
        </DialogHeader>

        <div className="flex flex-col items-center justify-center gap-2 rounded-lg bg-muted px-4 py-3 text-sm sm:flex-row sm:gap-3">
          <span className="text-muted-foreground line-through">{OLD}</span>
          <ArrowRightIcon className="size-4 rotate-90 text-muted-foreground sm:rotate-0" aria-label="is now" />
          <span className="rounded-md bg-background px-2 py-1 font-medium ring-1 ring-foreground">{NEW}</span>
        </div>

        <section className="grid gap-2" aria-label="Came with you">
          <h3 className="text-center text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Came with you
          </h3>
          {carried.length ? (
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${carried.length}, minmax(0, 1fr))` }}>
              {carried.map(({ kind, count }) => {
                const t = TILES[kind];
                return <Tile key={kind} Icon={t.Icon} value={count} label={count === 1 ? t.one : t.many} />;
              })}
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-sm text-muted-foreground">
              <Settings2Icon className="size-4" aria-hidden="true" />
              Your theme and settings
            </div>
          )}
        </section>

        <p className="text-center text-sm text-balance text-muted-foreground">
          <LogInIcon className="mr-1.5 inline size-4 align-[-3px]" aria-hidden="true" />
          Signed in before? Just sign in again. Your account hasn't changed.
        </p>

        {moved.accountImport && (
          <label className="flex items-start gap-2 rounded-lg border p-3 text-sm">
            <Checkbox className="mt-1" checked={importApproved}
              onCheckedChange={(checked) => setChoice({ pending: moved.accountImport, approved: checked === true })} />
            <span className="grid gap-1">
              <span>Include my carried-over saved jobs and filters when signing in, or when the account has no saved list yet.</span>
              <span className="text-xs text-muted-foreground">Leave unchecked to use your account's saved lists without adding them. You can still browse them while signed out.</span>
            </span>
          </label>
        )}

        <DialogFooter className="gap-2 sm:justify-center">
          <CopyAddress />
          <Button onClick={() => dismissWelcome(importApproved)}>
            Start browsing
            <ArrowRightIcon data-icon="inline-end" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
