// A one-time "star us on GitHub" request for people who use Find Jobs a lot.
//
// Once this browser has opened more than USES roles (lib/seen.js, which sign-in also
// fills with the account's history), the site asks for a star on the GitHub repo
// before it can be used again. It replaces the one-time feedback request.
//
// The site can't see GitHub stars (sign-in is Google), so this runs on trust: "Star on
// GitHub" opens the repo in a new tab, and "I've starred it" then lets them in, for
// good, in this browser. Whether it works shows in the repo's star count.
import { useState } from "react";
import { toast } from "sonner";
import { ArrowUpRightIcon, StarIcon } from "lucide-react";
import { useSeen } from "@/lib/seen.js";
import { REPO_URL } from "@/components/HeaderExtras.jsx";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

const KEY = "vc-star-gate";
const USES = 10; // asked once more than this many roles have been opened

function starredBefore() {
  try { return Boolean(JSON.parse(localStorage.getItem(KEY))?.starred); } catch { return false; }
}

export default function StarGate() {
  const opened = Object.keys(useSeen()).length;
  const [done, setDone] = useState(starredBefore);
  const [visited, setVisited] = useState(false); // opened GitHub in this visit

  if (done || opened <= USES) return null;

  const finish = () => {
    try { localStorage.setItem(KEY, JSON.stringify({ starred: Date.now() })); } catch { /* private mode: asked again next visit */ }
    setDone(true);
    toast.success("Thanks for the star", { description: "It helps other job seekers find Find Jobs." });
  };
  const block = (e) => e.preventDefault(); // no Escape, no click outside

  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        className="star-gate gap-5 sm:max-w-[440px]"
        onEscapeKeyDown={block}
        onPointerDownOutside={block}
        onInteractOutside={block}
        // Focus the dialog, not a button, so Enter doesn't choose for anyone.
        onOpenAutoFocus={(e) => { e.preventDefault(); e.currentTarget.focus(); }}
      >
        <DialogHeader className="gap-2">
          <DialogTitle className="text-lg font-semibold">Star Find Jobs on GitHub</DialogTitle>
          <DialogDescription>
            Find Jobs is free and open source. You've opened {opened} roles here: a star
            on GitHub is how other job seekers find it. One click, then you're back to
            your search.
          </DialogDescription>
        </DialogHeader>
        {visited && (
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Starred it? Come back here and continue.
          </p>
        )}
        <DialogFooter className={visited ? "sm:justify-between" : undefined}>
          {visited ? (
            <>
              <Button asChild variant="ghost" size="lg" className="px-3">
                <a href={REPO_URL} target="_blank" rel="noopener noreferrer" data-star="gate">
                  Open GitHub again <ArrowUpRightIcon aria-hidden="true" />
                </a>
              </Button>
              <Button size="lg" className="px-4" onClick={finish}>I've starred it</Button>
            </>
          ) : (
            <Button asChild size="lg" className="px-4">
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer" data-star="gate"
                onClick={() => setVisited(true)} onAuxClick={() => setVisited(true)}>
                <StarIcon aria-hidden="true" /> Star on GitHub
              </a>
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
