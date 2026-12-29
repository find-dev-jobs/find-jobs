// A one-time "star us on GitHub" request, in two versions:
//
//   already wrote in   Anyone who has sent feedback from this browser (the header's
//                      form, the $1 test's "feedback instead", or the feedback request
//                      that came before this) is thanked for it and asked for a star,
//                      however much they have used the site.
//   heavy users        Anyone else, once this browser has opened more than USES roles
//                      (lib/seen.js, which sign-in also fills with the account's
//                      history).
//
// Either way it has to be answered before the site can be used again.
//
// The thank-you version is temporary: the owner plans to delete it (wroteIn, `thanked`
// and its copy) once the people who sent feedback have starred the repo. Nothing here
// can confirm that, so it's a judgement call, made from the star count.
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

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function starredBefore() {
  return Boolean(read(KEY)?.starred);
}
function wroteIn() {
  let header = null;
  try { header = localStorage.getItem("vc-directory-feedback-sent"); } catch { /* private mode */ }
  return header === "1" || Boolean(read("vc-feedback-gate")?.sent) || Boolean(read("vc-pay-intent")?.feedback);
}

export default function StarGate() {
  const opened = Object.keys(useSeen()).length;
  const [done, setDone] = useState(starredBefore);
  const [visited, setVisited] = useState(false); // opened GitHub in this visit
  const [thanked] = useState(wroteIn); // decided at load, so it can't switch mid-visit

  if (done || !(thanked || opened > USES)) return null;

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
          {thanked ? (
            <>
              <DialogTitle className="text-lg font-semibold">Thank you for your feedback</DialogTitle>
              <DialogDescription>
                One last request: please star the Find Jobs repository on GitHub. Every
                star helps build the developer community behind it, and that means more
                jobs on the site.
              </DialogDescription>
            </>
          ) : (
            <>
              <DialogTitle className="text-lg font-semibold">Star Find Jobs on GitHub</DialogTitle>
              <DialogDescription>
                Find Jobs is free and open source. You've opened {opened} roles here: a star
                on GitHub is how other job seekers find it. One click, then you're back to
                your search.
              </DialogDescription>
            </>
          )}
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
