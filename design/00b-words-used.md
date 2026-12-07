# Part 0 (continued): the words used

Length: 52 lines. Last section: "6. Words used".

Part 0's other sections: 1-5 in `00-index.md`.

## 6. Words used

- **The owner:** the person the product is built for. He defines the product. The AI decides everything technical and tells him in plain words what it decided.
- **Harness:** the system that runs AI sessions. Two are covered: Claude Code and Codex.
- **Session:** one running AI conversation on a harness.
- **Role:** a standing responsibility that one session holds at a time: ROOT, the watcher, the coordinator, ARCH, a lane, PROCESS. A role lasts; its sessions are replaced.
- **ROOT, the watcher, the coordinator, ARCH, PROCESS:** the standing roles (part 4). A lane is a role a product has while its design needs one. A job, a walking session and a worker hold no role.
- **Long-lived role:** a role whose session runs long enough to need refreshing. Every standing role, and a lane that is kept running, is long-lived; a job and a walking session are not. **Handover:** what its successor needs, written before a refresh.
- **Worker:** a helper that a long-lived role or a job starts inside itself for one bounded piece of work.
- **The account:** the owner's account on a harness, under which every session runs. The development account, the hosting account and the GitHub account are always named in full. **The account after each round** is a report, not an account here.
- **Starting instructions:** the text a session is started with, naming every act it may take. A role's starting text is the same thing for a standing role, and a role's principles are the rules in that text.
- **Process fault:** a fault in the process itself and not in the product: a rule of this design that cannot be kept, a fault in the tool, or a stop that nothing called for.
- **Architecture bug and implementation error:** an architecture bug is a fault in the design itself; an implementation error is a fault in code or text that does not follow the design (part 1, section 6).
- **Held merge:** a merge the owner has told the coordinator to hold until he approves it.
- **Foundations:** the owner's own document of the reasons and evidence behind the process.
- **Trial repository:** the throwaway repository in which the process is rehearsed before any product uses it.
- **Module:** one part of the product, with its own code files, tests and requirements file. The product is one ordered list of modules, and a module may use only modules before it.
- **Provider and user:** a **provider** is a module that provides a service to other modules through an interface; a **user** is a module that uses the service of another module through the provider's interface.
- **Interface:** what a module accepts and what it hands back. An item's **domain** is its interface, its **range** the values valid there with their **meaning**; its **means**, the part of these the tool can check. **Uses file:** the tool's record of what a module uses; **declared uses**, the providers it names. **The coding standard:** the forms under which the tool finds every use. **Conversion:** a module's first job under it. All in part 2, section 7.
- **Job:** one session's work on one module, delivered as one pull request.
- **Slot:** room for one job to run. Eight by default, counted across the account.
- **Tranche:** one batch of product work, built on the tranche branch and reaching the main branch only as a whole.
- **Round:** one pass within a tranche; its jobs drain the build plan, then the tranche's walks (part 3).
- **Build plan, purpose, focus:** a round's **build plan** is its derived work-set; a **purpose**, its aim and end condition (owner-stated); a **focus**, the per-job work (part 2, sections 3–4).
- **Internal walk:** in the owner's words, it "uses the UX Screens document to confirm that the workflow matches the definition". It is made on the product as built, without deploying it.
- **External walk:** in the owner's words, it "follows the UX journeys to confirm that all journeys can be completed successfully to produce proper results". It is made on a development deployment.
- **The Screens document and the journeys:** the two documents the walks are measured against. A **walking session** makes a walk.
- **Area:** a named part of what a walk covers (part 3).
- **Flaw:** one of three things a walk can find (part 3). Anything else a walker notes is an **observation**.
- **Mechanical edit:** one change that touches many modules in the same trivial way and needs no judgment. The owner's example: "a word table change".
- **Development site and development deployment:** the product put on a site in its own development account, reaching no one else. It holds no secrets and keeps no permanent record.
- **Pull request:** a proposed change to a repository, which GitHub can test and then merge. A draft pull request is one not yet offered for merging.
- **Release:** a public version of the product offered for installing. A development release, made only for development, is not one. **Installed sites** are where releases run for real users.
- **The notice:** what tells a user module that a provider's interface changed. A **structured comment** is a comment in code that states the interface for the tool.
- **Governing text:** a text a session must read in full and follow. **The maximums:** the largest single text and the largest set (part 5).
- **The tool:** the process's own small program, each session's only door to GitHub (part 6).
- **Shared state:** what every role works from. Its form is a small fixed set of records (part 4).
- **Standing approvals:** the owner's text saying what sessions may do without asking him and what they may never do. Its wording may be drafted for him; only he changes it, by his own click.
- **Forbidden commands:** the list of commands taken away from every session outright.
- **Permission checker:** the harness's automatic judge of each risky act, which may refuse it.
- **Unattended mode:** running a session with nobody answering it. **Scheduled wake:** a timer that rouses a session. **Compaction:** a harness shrinking a full context, which loses what was read.
- **Standing page:** the one page that always shows everything waiting for the owner. **Full stop:** all halted, only the owner able to restart it.
- **Deploy token:** the secret value that lets a session deploy to the development account, made once per product with every permission its development will need (part 1, section 3). **Hosting provider:** where a product is hosted and released.
- **Fill level:** how full a session's context window is. **Refresh:** the planned replacement of a role's session by a fresh one.
- **Lane:** a standing design responsibility for one area of a product. **The UX lane** is the lane for the user's experience: the screens and the journeys. **Design pages:** the pages a lane keeps its designs on, where the owner works with it. **Onboarding lane:** the lane of PROCESS that plans one product's move onto Process4 (part 6, section 8).
- **Process config:** the product's short file of process settings; every field is in build text 2, section 7 (`02d-the-process-config.md`). **The language reader** is the program that reads the product's code for the tool.
