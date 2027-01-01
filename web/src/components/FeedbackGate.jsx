// A one-time feedback request for people who use Find Dev Jobs a lot.
//
// Once this browser has opened more than USES roles (lib/seen.js, which sign-in also
// fills with the account's history), the site asks for a short note before it can be
// used again. It replaces the "$1 a year?" test, and asks for nothing but the note.
//
// Not asked, ever: anyone who has already written in from this browser, through the
// header's feedback form (vc-directory-feedback-sent) or the $1 test's "feedback
// instead" option (vc-pay-intent.feedback).
//
// The note goes to the API as ordinary site feedback, page "feedback-gate". If it
// can't be sent, "Continue without sending" lets them in, and they're asked again on
// a later visit: a network problem shouldn't lock anyone out.
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ENDPOINT } from "@/lib/api.js";
import { useSeen } from "@/lib/seen.js";
import { visitorId, visitorName } from "@/lib/visitor.js";
import { useMoved, welcomeShowing } from "@/lib/moved.js";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

const KEY = "vc-feedback-gate";
const USES = 10; // asked once more than this many roles have been opened
const MIN_FEEDBACK = 10;
const MAX_FEEDBACK = 4000;

function read(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function raw(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function write(key, value) {
  try { localStorage.setItem(key, value); } catch { /* private mode: asked again next visit */ }
}

// Anything this browser has already sent counts, whichever form it came through.
function alreadyWrote() {
  return Boolean(read(KEY)?.sent)
    || raw("vc-directory-feedback-sent") === "1"
    || Boolean(read("vc-pay-intent")?.feedback);
}

// Pages run locally would otherwise send to the live API.
const LOCAL = typeof location !== "undefined" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

// Not a beacon: the visitor waits for it, and a failure is shown, not swallowed.
async function sendFeedback(message) {
  if (LOCAL) { console.info("[feedback-gate] not sent from a local page:", message); return; }
  const r = await fetch(ENDPOINT + "/feedback", {
    method: "POST",
    body: JSON.stringify({
      topic: "other",
      message: message.slice(0, MAX_FEEDBACK),
      user_id: visitorId(),
      user_name: visitorName(),
      page: "feedback-gate",
    }),
  });
  if (!r.ok) throw new Error("HTTP " + r.status);
}

export default function FeedbackGate() {
  const opened = Object.keys(useSeen()).length;
  // "skipped" lasts for this visit only: after a failed send they're let in, not excused.
  const [state, setState] = useState(() => (alreadyWrote() ? "sent" : "idle"));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [failed, setFailed] = useState(false);
  const box = useRef(null);

  // Not over the one-time welcome after the move to find-dev-jobs.org (WelcomeBack).
  const welcoming = welcomeShowing(useMoved());
  const open = state === "idle" && opened > USES && !welcoming;
  useEffect(() => { if (open) box.current?.focus(); }, [open]);

  const submit = async (e) => {
    e.preventDefault();
    const message = text.trim();
    if (busy || message.length < MIN_FEEDBACK) return;
    setBusy(true);
    setError("");
    try {
      await sendFeedback(message);
      write(KEY, JSON.stringify({ sent: Date.now() }));
      write("vc-directory-feedback-sent", "1"); // the header stops nudging too
      setState("sent");
      toast.success("Thanks for the feedback", { description: "We read every note." });
    } catch {
      setFailed(true);
      setError("That didn't send. Please try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;
  const block = (e) => e.preventDefault(); // no Escape, no click outside
  const short = text.trim().length < MIN_FEEDBACK;

  return (
    <Dialog open>
      <DialogContent
        showCloseButton={false}
        className="feedback-gate gap-5 sm:max-w-[440px]"
        onEscapeKeyDown={block}
        onPointerDownOutside={block}
        onInteractOutside={block}
        onOpenAutoFocus={(e) => { e.preventDefault(); box.current?.focus(); }}
      >
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader className="gap-2">
            <DialogTitle className="text-lg font-semibold">Help make Find Dev Jobs better</DialogTitle>
            <DialogDescription>
              You've opened {opened} roles here, so you know the site better than most.
              What's missing, what gets in your way, what would you add? One short note
              and you're back to your search.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Textarea ref={box} rows={4} maxLength={MAX_FEEDBACK} value={text} readOnly={busy}
              onChange={(e) => { setText(e.target.value); setError(""); }}
              className="max-h-56 min-h-24 resize-y" aria-label="Your feedback"
              aria-invalid={error ? true : undefined}
              placeholder="A company you'd like added, a filter that confused you…" />
            <p className={"min-h-4 text-xs " + (error ? "text-destructive" : "text-muted-foreground")} aria-live="polite">
              {error || (short ? `At least ${MIN_FEEDBACK} characters.` : "")}
            </p>
          </div>
          <DialogFooter className={failed ? "sm:justify-between" : undefined}>
            {failed && (
              <Button type="button" variant="ghost" size="lg" className="px-3" disabled={busy}
                onClick={() => setState("skipped")}>Continue without sending</Button>
            )}
            <Button type="submit" size="lg" className="px-4" disabled={busy || short}>
              {busy ? "Sending…" : "Send feedback"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
