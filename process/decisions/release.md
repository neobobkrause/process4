### Subject: Publishing a release, and where secret values are kept

**The rule as it now stands.**

1. **Proving and publishing.** Process4 builds the product's installer and updater as product code (jobs, with their own
   tests) and proves them on a development account, for both a fresh install and an upgrade, before any release is offered.
   "Successful" means the installer or updater finishes without error and the site it produces starts; on a failure no
   release is offered and the fault becomes next-tranche work (part 3, section 6; part 2). On the owner's approval ARCH
   carries out the publish: the release ceremony places the new installer where the product's "check for updates" and
   outside users expect to find it, using a **release token** that grants the privileges to publish. Running an install or
   an update on a real site is always the user's or operator's act, never the developer's, never a session's.
2. **Production signing keys.** A product's production signing keys are needed to produce the installer as part of the
   release ceremony. They are kept among the secret values of the environment the product's sessions run under, and they
   stay there (part 1, section 2; part 3, section 6; part 7, section 1; part 9, section 2). A known limit, stated in part 9:
   nothing physical keeps a key's value from another session in the same environment.
3. **Secret values.** The secret values Process4 itself uses (the deploy token, a product's production signing keys, a
   release token) are kept in the sessions' cloud environment (parts 1, 3, 7 and 9). Process4 sets no rule on the secrets a
   product's repository keeps for its own workflows; that is the product's matter. The owner's act 3 (design part 7, section
   4) sets a repository's merges, branch deletion and a read-only token for GitHub's machines, and says nothing of
   repository secrets.

Why: on 22 November 2026 the owner decided the two production signing keys in the sessions' environment stay there,
replacing the first sentence of his words of 20 November ("No session directly holds a production key") and the route
through a secret-management facility that went with it. "No repository secrets" in act 3 had no reason, source or decision
behind it, and sessions kept building on it; removing it was option B of two (A no change; B remove the words), researched in
`process/research/no-repository-secrets-rule-23nov.md`.

**The owner's words.** On keys and the release token, replaced by his words of 22 November 2026 where they differ:
"Decision: No session directly holds a production key. But a product's production secret key may
be used their a secret management facility to produce the installer. Similarly, the release
process may require the use of a release token that grants it the necessary privileges in order
to publish a release." — 20 November 2026. On the install/update success definition, confirming
the reading restated to him on the review page: "Decision" — 20 November 2026.
On the production signing keys: "I have no recollection of saying that no session should hold production
keys. As the design clearly says, production keys are needed in order for an installer be created
as part of the release ceremony. Decision: BIO_RELEASE_SEED and BIO_RATIFY_SEED production signing
keys, and they stay." — 22 November 2026.
On repository secrets: "Process4 keeps getting caught up with this false rule that it holds that a product's repository
can hold no secrets. That is not the case." — 23 November 2026 (conversation). "Decision: B" — 23 November 2026 (a
comment on his page, on option B).
