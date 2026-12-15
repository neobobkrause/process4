### Subject: The store and the notice: the design of 14 December (third iteration)

**The rule as it now stands.** The design of the store and of telling users of a change is the third iteration,
`process/research/to-the-rule-14dec/design-iteration-3.md`, with its ten stated departures from the reference
document and the nine points the owner ruled on. In short: what a merge changed is read from the merged code at the
merge; the store's rows describe one commit of the shared code and move forward one merge at a time, in order; the
store keeps a row for each unmet requirement in scope; a told module's tests run in a session (its job's, or a check
session's); special-purpose rounds send no notices and a full round follows; a product moves to the new store by a
fill, not a conversion. The design files and the reference document are brought to it. No code is built by this
decision; construction goes through the gate (`process-gate.md`). Who is told is as the reference document's
requirement 24 and his words of 14 December say: only a change to the interface of something already offered tells;
an addition tells no one; a type error inside an item's code tells no one; no told module is type-checked to be
spared. This replaces, in `who-is-told.md`, the type check of 7 December and "accepting more tells".
The new store has no second service (his answers of 15 December, below): PROCESS deploys it under the existing name
`p4-state`, inside a product's move, once the old store's data is read out and the product is stopped; the old store's
data is not deleted by the fill but dropped by a later deploy of `p4-state`, on his instruction, after the move is
confirmed, and until then the Worker keeps a stub of the old store's class so that data stays (`service/wrangler.toml`,
migrations `v1` and `v2`); his approvals are unchanged. Not proven: Cloudflare's documentation does not say whether the
old data stays reachable by deploying the old code again, or how long dropping about 9 GB takes. His reference document
says a deploy changes no stored data; this drop was put to him on the list of stated departures, which he accepted
(`process/research/store-build-15dec.md`). The old store's R2 bucket, `p4-state-store`, which the move's deploy of `p4-state`
stops binding, is deleted by PROCESS after civicsmith's move is confirmed; where the deletion fails, PROCESS tells him and
gives him the steps to delete it himself (his marked instruction of 15 December, below, a message that begins
"Instruction:"; his approvals name only the deploy of `p4-state`, and this instruction is his word for this one act).

**Why.** Two audits found the notification code built on 14 December not to his rules, and he directed: "The audit
conclusions need to be folded into a new iteration of the design. The updated design must credibly address the
audit's findings together with all other requirements before the implementation of the system is updated." The
second iteration failed its audit. The third was audited ten times by four independent workers and corrected after
each pass (`design-iteration-3-audits.md`); none found a conflict between two of his requirements that no design
could satisfy. It was told to him that no pass on paper can show it free of faults, and that the copy of the uses
rows in the fill, restored at his word, was read by no auditor.

**The owner's words.** 14 December 2026, in PROCESS #92's session. On the nine points put to him, unmarked: "1.
agreed 2. agreed 3. agreed 4. agreed 5. agreed 6. agreed 7. even a reworded requirement can remain met - as long is
really is still met 8. Explain 9. agreed", then "8. agreed" (the points are listed, in his order, in the design's
section 12). Then, marked: "Decision: the store and notice design, third iteration".

15 December 2026, typed in PROCESS #95's session, unmarked, answering the nine points on building this design (the points
and his whole message in `process/research/store-build-15dec.md`): on point 1, the new store's service, "1. p4-state"; on
point 2, deleting the old store after civicsmith's move, "2. as recommended". Put to him whether "p4-state" meant no second
service, the new store deployed under the existing name during civicsmith's move and the old data dropped by a later deploy,
he answered, unmarked: "yes, deploy the new store under p4-state".

15 December 2026, typed in PROCESS #95's session, on item 21 of his page's list of stated departures (the old store's R2
bucket `p4-state-store` stays, unused, and nothing in the build deletes it; his whole messages in
`process/research/store-build-15dec.md`), first, unmarked: "21. You will find that the Cloudflare token that you have
includes permission to delete a bucket. Do not silently leave the old bucket stick around. It you try to delete it yourself
and it fails then tell me, and include instructions on how I can delete it."; then, after PROCESS answered that the bucket
is deleted after civicsmith's move, on his marked instruction, a line inside a longer message that began "1. as
recommended": "21. Instruction: delete the p4-state-store bucket when the time is right". In the same message he accepted
the rest of the list: "build 1, 10, 17 and 25 as described, and I accept the remaining items on the list". As his rule counts
a message as an instruction only where it begins with the mark, PROCESS asked him (his page, A) to type it as a message of
its own; his message, typed in PROCESS #95's session, 15 December 2026, began: "Instruction: PROCESS deletes the Cloudflare
bucket p4-state-store after civicsmith's move is confirmed."
