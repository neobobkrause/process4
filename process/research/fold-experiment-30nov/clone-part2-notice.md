# Part 2 (folded clone) — Modules, jobs, module tests, and the notice: §6–§8

**What this file is.** A folded, single-home clone of `design/02-modules-jobs-tests-and-the-notice.md`
sections 6, 7 and 8 (the module-tests / notice / interface slice, original lines 47–143). Every rule of the
original slice (inventory clauses C1–C33) is carried here, meaning preserved exactly, but each is stated
**once**, in one natural home, with the slice's verbatim and near-verbatim repetitions removed. Nothing is
added, weakened, or dropped; the owner's quoted words are reproduced unchanged. Cross-references to other
design parts, to build texts, and to section 9 (which lives in `02b-slots-and-other-changes.md`) are kept as
the original carried them, so they still resolve. The clause each heading carries is tagged `[C#]` for the
trace; those tags are navigation aids, not part of the rule text.

This is a fold, not a rewrite. Where stage 1 found the decision record stale but the design current (the
merge wait, the package/host version bump, the failed-run count — contradictions #1, #2, #4), the design
slice already carried only the current rule, so this clone carries it unchanged and reintroduces no
superseded rule.

---

## 6. Module tests

### 6.1 The fixed test set  [C1]

The tests of Process4 are module tests, the internal walk and the external walk. Before a release, an install
and an update are each confirmed to have succeeded. Nothing more: no further test phases, gates or reviews,
and no full regression, on request or otherwise. No other check stops work.

### 6.2 When a test runs, and the scope the tool sets  [C2]

A test runs only when there is a fully informed reason to run it. The tool sets what runs: the whole module
for an ordinary job; the related tests for a told job (section 7); nothing where no running code changed; the
whole module where a told module's uses file is missing or unreadable. A mock's notice runs the tests that
mock the changed member, chosen by the places it names, not the whole module; a change the tool cannot follow
a call into reaches its related tests by the import graph (section 7) — neither runs the whole module (the
owner's Group 1-6 fold). Code whose comments or layout alone changed is not running code that changed.

### 6.3 A job's tests: run once, recorded, read by the required run  [C3]

Module tests run for the job's own module only, once, before the job marks its pull request ready: in the
job's own session, by the tool, as one command of that session, which it waits for within its turn. The tool
records the result on the pull request (its form is in build text 5, section 5). The pull request can be
marked ready and merged only on a pass recorded after every notice for which the job changed code, for its
head or for an earlier head that differs from it only in the uses file (section 7). GitHub's required run
only reads that record; it runs no product code (section 9). A failure goes back to the job. Held by text:
the job writes its own pass record, as it writes its own tests. **Unproven:** a job's tests run as one
command of its own session, and the required run reading the record; neither has run in a round.

### 6.4 Testing a pull request that is not a job's  [C4]

A pull request that is not a job's and changes module code or tests is tested the same way by ARCH's session,
each touched module whole, other than a dropped tranche's whose every file is the main branch's own (section
9; part 3, section 5). A test file the module list gives to another module, unchanged, is not run for the
move; it runs at the new owner's next job. A module whose tests take longer than one command of a session can
run is ARCH's to split.

### 6.5 What the tests must do (the quality duty)  [C5]

They give appropriate coverage of the code, demonstrate correct results, show that error conditions are
properly identified and communicated, and check bounds. A test does not fail because it got a different but
still valid response. They "must be complete yet fast and efficient". This is a duty of the job, held by its
instructions; nothing measures it.

### 6.6 What may inform the tests  [C6]

The structured comments and the tool can also inform module tests, so that boundaries are properly checked.

### 6.7 Every requirement tested at the interface  [C7]

Every requirement is tested at the module's interface.

### 6.8 The check of declared uses against the order  [C8]

Module tests include a check that the module's declared uses match its imports. The check reads the module's
test files as well as its source: "I think it has to check tests too". A module's declared uses are the
providers its uses file names, which the tool writes from the module's code and tests (section 7), so they
match its imports by construction. The check refuses a use of a module that is not before this one in the
order. A place outside the coding standard that may refer to a later module is "cannot tell", not refused. A
job cannot settle an order fault in its own module's files; where the use is needed it reports to ARCH and is
recorded blocked (section 3), and ARCH corrects the order, the module list or the boundary (section 8).

### 6.9 The two further refusals, and no other  [C9]

Beside the check of declared uses against the order (6.8), the owner approved two refusals, and no other is
taken. Inside a module's own tests the tool may refuse a structured comment that disagrees with the module's
code, and may refuse the module's code where it disagrees with a provider's stated interface; for a value
handed across, only the comment on the side that receives it counts. These are parts of module tests, not
further tests. A value a test passes on purpose inside an error assertion (`assert.throws` or
`assert.rejects` and their kin), to show that an error condition is "properly identified and communicated",
is neither refusal: the tool reads it as "cannot tell" and never refuses it. Nor is a complaint of the
tool's reader about plain code, where no structured comment states what the code contradicts, or one that
rests only on a gap in the tool's description of a host: that too is "cannot tell".

### 6.10 Tests and walk steps are product work  [C10]

A module's tests and a walk's steps are product work. Each exists only to prove a product requirement, which
it names. A test or step that serves the process is not allowed. This is a rule in text.

### 6.11 Built files are never committed  [C11]

Built files are never committed. They are built at each walk, deployment and release.

---

## 7. The notice to user modules

### 7.1 A notice, not a test: domain, range, meaning, means  [C12]

It is a notice, not a test. Its purpose is to save work. In the owner's words: "The interface to a provider
is it's domain. The bounds of valid values passed to and received from a provider are it's range. So what I'm
saying is that any change to either a provider's domain or range necessitates that its users be retested. But
if both domain and range stay the same, then no retesting of users is needed." An item's **domain** is its
interface, what it accepts and hands back; its **range**, the values valid there, with their **meaning**:
what they stand for, their order and units, and the timing, effects and state the item requires. Its
**means** is the part of its domain and range the tool can check (7.4); a **change of meaning** is a change
to its domain or range that its means cannot show. No test of users runs before a provider's change merges.

### 7.2 Who knows that an interface changes  [C13]

Every change to a provider's code has a cause, and someone who knows then whether it changes an item's domain
or range:

| The change comes from | Who knows |
|---|---|
| A requirement added or reworded; a walk flaw; a flaw another job reports | ARCH, which writes the requirement (from a lane's design where one stands behind it) or places the flaw, and decides each interface change it brings (section 8); then the job, from what it builds. A fix that keeps the interface changes none |
| A notice; the job's own failed tests | The job, from what it changes. A change to a used item that the placed work does not name goes to ARCH first (section 8) |
| A conversion | The job: it changes no behaviour, so it describes (7.6) |
| A mechanical edit; a module-list change; a dropped tranche | ARCH, which makes it (section 9; 7.15; part 3, section 5) |
| An urgent fix | ARCH, as for any work; the paused tranche's taking the main branch in is told as any merge (part 3, section 7) |

### 7.3 How that knowledge reaches the tool  [C14]

- **ARCH** names in the work it places each interface change it decided: the item, and what it was and is
  now. So the job can tell what is beyond its work. Held by text.
- **The job** recognizes, from what it changed and from each notice that reaches it, whether any of its
  items' domain or range changed: an item of its own changes with a provider's when it computes a value from
  the changed item or hands back its bound. Where a type can carry the change, it changes the stated type; a
  bound no type can express it rewords on the item's marked bound line; a change of meaning (for example, the
  order of two values of one type, or what a program it starts writes on its streams) it declares in its pull
  request, one line saying what was and is now, as ARCH does for its own. A changed expected answer in its
  own tests at the interface is such a change. Held by text, as its tests are.
- **The provider's own tests** test every requirement at its interface (6.7), which for a program it starts
  is the item that starts it. They catch a change of meaning made by accident; then the users' tests at their
  next job, and the walks.
- **The tool** works out the means, adds what is named and declared, takes off what the job records (7.12),
  and tells the users.

### 7.4 Items and their means  [C15]

An item is anything a module offers: an export (a function, a constant or other value, a kind, a message's
kind among them, a handle kind or a class), each member of a handle kind or class, each operation of its
table, and each shared table (build text 2b, section 6). Its means:

- **What it accepts:** its parameters in order, each required, optional or a rest; their stated types,
  expanded through every type they name, the providers' included, with names kept; the functions it accepts
  and what it hands them; the named types it gives meaningful values and the arguments it must not write;
  whether it needs its object as `this`; its marked bound lines; and the settings, start arguments and
  channels it reads.
- **What it hands back:** its stated type, expanded the same way, which says whether it answers at once or
  later; plain data or a class instance; the errors that can leave it; the arguments it writes into; the
  channels it writes (files, tables, streams, messages); its marked bound lines; and, for a constant, its
  value.
- A kind, handle kind or class: its members, each with its own means. An item that starts a program: the
  program's streams, start arguments, settings and files among its channels.
- Each part takes in the providers': an error of a provider that can pass through the item is among its
  errors, a provider's channel it reaches among its channels. Only the stated types taken in tell (7.5).
- The stated parts are read from its stated types. The rest the tool works out from its code over its
  **closure**: every piece of its module (a declaration, a local, a member, a top-level statement, a data
  file) that its behaviour can depend on. That is each piece reached from it by a call, a name, a member
  read, written or called (every function member, where the member is computed), an import or a file named by
  a literal; the top-level statements of each file reached; the members the language calls by itself; and the
  writers of every place a piece reads, repeated until nothing is added. Where the language does not decide
  which piece is meant, every candidate is in. It leaves out only what cannot reach the item's answer: an
  error caught where it is raised and never named, a stream written outside the call, a started program's
  code beyond its channels, the code that made what the caller handed in, and the insides of a module that
  keeps no state (build text 5, section 6).

### 7.5 What changes (what tells)  [C16]

In the owner's words: "only a change of an item's stated types or bounds tells; new errors, other values
within the range, side effects and test prerequisites do not." A changed item is one whose stated types
differ (what it accepts and hands back, expanded, with its members; for an item that starts a program, that
program's start arguments and the streams it writes, which are its interface), whose marked bound lines
differ, that is removed, whose code has a new type error, that ARCH named, or that a pull request declared.
The errors that can leave it, a value within its stated type (a constant's among them), its other channels,
settings and files, the arguments it writes into, and what its tests need, are worked out and listed but tell
no one. Any difference in what it accepts changes its domain or range, accepting more included. Where a later
module's item takes in a changed type of a provider, as its uses file records, that item is a changed item of
that module too, told as any is, and so on through the modules after it. Beside the tool, ARCH names in the
work it places, and a job declares, a change no stated type or bound shows; these are how a change of
meaning, or of an error a user relies on, reaches its users.

### 7.6 What is not a change  [C17]

Describing an item: stating a part that the type checker read as any value (no stated type, or one that
admits every value), where the item's code is unchanged or the change is its module's conversion. A new item,
which no one uses yet, unless it changes what a name already used resolves to (two items of one name reaching
a module through its re-exports); then that name's users are told. A change to the insides only, which leaves
every item's domain and range, meaning included, as they were.

### 7.7 Who uses what: the uses file (and places outside the standard)  [C18, C28 rule 2]

Each module's uses file, `process/modules/<module>.uses.json`, is written by the tool from the module's code
and tests, never by hand but for a data file's copy: each earlier item used, how, by what route and where,
and its places outside the standard. A use calls the item; reads or writes one named member of its value;
uses the whole value (hands it on, returns, stores, spreads, lists, copies, compares, iterates or writes it
as text, or any use the tool cannot prove reads one named member); builds its own value of the provider's
kind; names the kind, or holds the value under a local name whose every use is a use of its own; holds a
marked copy; reads a kind another module relabelled as its own; replaces or mocks a provider's member in a
test; or uses a facility of a package or the host, recorded by package. It also records, for each of the
module's own items, the providers' parts its means take in (an error that can pass through, a channel it
reaches), so that who is told is a lookup with no user's code read. The tool rewrites it only when the
module's own code or tests change (at every push of its job, and in every change ARCH makes to the module),
and in a module-list change for each module touched and each user naming a moved or renamed item; never
because the Process4 version or the facility list changed. The file names the tool version that wrote it, as
information only; every version of the tool reads files written by earlier versions as their version meant
them. The tool's notes on Node features it does not know are not kept in the file, nor a place that stands
only on such a gap. A place outside the standard that concerns only a facility of Node, workerd, the language
or a package refers to no product module, so it tells no one. A provider's change that alters what a uses
file records changes an item that file names, so the module is told (7.9 point 1), and its job's next push
rewrites it.

Resolving a place outside the standard (the tool's rule): a place outside the standard is told as 7.9 and
7.11 describe, until the module is converted. Where the tool cannot name the modules it may refer to, it may
refer to the module's own transitive providers — the modules it imports, directly or through them — because a
cross-module binding comes only from an import or an unresolved computed import; only an unresolved computed
import may refer to every earlier module. The residual case a narrowed place can miss, a dependency through a
global or singleton the module never imports, is caught at the module's next job and the walks.

### 7.8 The coding standard, and the mechanisms the tool relies on  [C19, C28 rules 3–6]

Every module's code and tests keep the coding standard (build text 2c), derived from the language's own
definitions. Under it, every way a change to an earlier module can change what a later module's code or tests
do is a listed use, direct or through a middle module, or a listed place outside the standard, never refused.
It rests on two premises: that the pinned type checker computes types as documented, and that each host's
descriptions of its facilities are true. The tool classifies the facilities of the hosts the product runs on;
ARCH names the boundary modules and classifies the product's packages, in its facility list.

Mechanisms the tool relies on under the standard:

- A bound that a kind of value cannot express is written on its own marked line in the comment. A change to
  those words is a change to the interface. In the owner's words: "If those words are changing, then there
  must be a reason why. It must be that that interface is changing, right?"
- Code that checks or builds what crosses a module's interface says, in a comment, which kind it checks or
  builds.
- A call by name uses a written-out name through the provider's one table of its operations, the tables
  gathered into one list.
- Both sides of a comparison are worked out at the same moment with the same version of the tool.

### 7.9 Who is told  [C20, C28 rule 1]

Users are found by reading their uses files. In the owner's words, "ideally only the users of the entry that
changed". A merge sends one notice for each module whose files it changed (a conversion's merge sends none;
7.14), and each notice tells each module once, naming each changed item it uses and the places. A module
whose conversion has not merged is told of nothing: its conversion works on the tranche's newest code. The
others told are:

1. each later module whose uses file names a changed item, or a member of a changed kind, by any route, where
   the change reaches the use (7.10);
2. each module that holds a marked copy of a changed item, or reads a kind relabelled from one;
3. on any change to the provider's code or test files, whether or not an item changed: each later module with
   a place outside the standard that may refer to the provider; and each earlier module with an order fault
   naming it, read from its uses file. A test that replaces or mocks a member of the provider is told only
   where that member's interface changed — it then names a changed item (point 1) — not on any other change
   to the provider's files (the owner's Group 1-6 fold).

### 7.10 When a change reaches a use, and the exceptions  [C21]

A change reaches every use of the item, except:

- A kind, handle kind or class whose means differ only in its members (a class's are its instances'). A
  member added reaches the uses of the whole value, building one's own among them; one removed, changed or
  made optional reaches those and the reads of that member, and a handle kind's method changed also reaches
  the whole handle's uses. A member whose kind differs only inside another kind that changed only in its
  members reaches only the whole value's uses. A use that only names the kind, or holds the value under a
  local name, is reached through that name's uses. Any other change (what kind it is, a class's constructor,
  an index or call signature, a bound line, any part of its means besides its members) reaches every use.
- An item whose means differ only inside such kinds (a function that hands one back or takes one) is told
  through them: a use that calls it or only names it is reached by those kinds' own uses; a use that reads,
  hands on or converts the item itself is reached as any.
- A change of meaning alone, its means unchanged, does not reach a module whose every use of the item only
  names it or hands it back from its own interface, at least one handing it back and none a marked copy, where
  a later module that gets the value through it is told: its code and tests neither read, compare, format,
  store nor assert the value. This is decided from the last module to the first, and a module whose later
  receivers are all left untold stays told.
- A merge does not tell a module whose code or tests it changed where its test record ran that module's whole
  tests on the merged result (a mechanical edit, or another pull request ARCH's session tests; section 9).

### 7.11 Why not telling the others is safe  [C22]

Not telling the others is safe. For a module kept to the standard, every way its code and tests can depend on
a provider is a use its uses file lists, so a module that none of the change's reached uses names cannot see
it; in each exception the module's code and tests touch nothing that changed, or already ran on it. A
converted module not kept to the standard (a place outside it, an order fault) is told of every change it
might see, save a conversion's: a conversion's merge tells no one (7.14).

### 7.12 The insides only, and the `--same` record  [C23]

The job knows, from what it changed, when the change stays inside its module, and declares nothing; ARCH,
placing work that changes no interface, names nothing; the tool, finding no item's means changed and nothing
named or declared, tells only the modules of 7.9 point 3. Where the tool finds an item changed whose domain
and range the job knows are the same (a computed fact that takes in more of the closure than the code's
effect reaches, an equivalent rewrite), the job records in its pull request that item and, in one line, why
its domain and range are the same; that item then tells no one. The record takes off only that item, and what
takes in a change only through it: every other changed item, every item ARCH named or a pull request
declared, and every module of 7.9 point 3 is told as above. A wrong record is caught as an accidental change
of meaning is (7.3). Held by text.

### 7.13 What a told module and a told job do  [C24]

- A module with an open job gets the notice at once, in the job's record of its work, and ARCH tells the job.
  Where the job changes code for it, it runs its tests again (section 6); where it finds nothing to change, it
  records that, and its recorded pass stands. A module with no open job gets a told job, its next job: told
  only when notices are its only work, otherwise ordinary, reading the notice's uses.
- A told job checks only the changed parts and runs only the tests that relate to them (section 6), chosen by
  the tool by whole test file: each that holds a place the notice names, or reaches a piece that holds one or
  a piece with a line the job changed, and each the job changed. A piece is a function, a method or one file's
  top-level code; a test file reaches a piece when a chain of calls the reader resolves leads to it from that
  file. Where a piece is named other than in such a call (handed on, kept in a table), every test file whose
  imports lead to its file reaches it; a test file with an import the reader cannot resolve is related. A
  walk's steps are never among them.
- A told job that finds nothing to change in its code records that and runs no test. Where it declares an item
  of its own that changes with the provider's (7.3), or its uses file was rewritten, it pushes and its pull
  request merges, and the declared item's users are told; otherwise it closes unmerged (section 4).

### 7.14 The conversion  [C25]

A module's first job under the coding standard is its conversion. It brings the module's references to earlier
modules into the standard, states its items' types, obtains or marks its copies, and lets the tool write its
uses file. It changes no behaviour, declares no change of meaning, and runs its tests only where running code
changed. Its merge tells no one: it changes no behaviour, so no user has anything to re-check. It clears the
notices waiting for its own module, which it made on the newest code. An accidental change of behaviour in a
conversion is caught by the provider's own tests at its interface and by the walks. What waits on a provider,
and each order fault, it reports to ARCH; the place stays listed until then. Conversions start earliest in
the order first (section 5), and merge as any job does (section 8).

### 7.15 When the module list changes  [C26]

When the module list changes, the change sends no notice of itself. An item moved, or a module split or
renamed, is removed from one module and new in the other, so its users are told; where only a provider's name
changes, their code is changed by a mechanical edit.

### 7.16 Unproven  [C27]

**Unproven:** all of this section on a real product, and following a use to the tests that reach it (part 10).

### 7.17 Which language reader the tool uses  [C29]

Which language reader the tool uses is a fact of the product, named in its process config.

---

## 8. Who decides an interface, and changes that must land together

### 8.1 ARCH decides the interface  [C30]

ARCH decides the interface between two modules. A change to the domain or range of an item a later module uses
is ARCH's to decide before it is built, with the users it reaches, read from their uses files. A provider's
job may propose one, and does not build it until ARCH decides. Held by text.

### 8.2 The merge wait  [C31]

A job's pull request merges once no job is open among the modules it uses: the direct providers its uses file
names, read at the tranche's newest commit and at the job's head, not theirs in turn. A blocked job holds no
one. A module with no uses file yet waits on the earlier modules it imports. A transitive ripple needs no
wait: the notice carries it to this module after the provider merges (section 7).

### 8.3 No multi-module merge but the mechanical edit  [C32]

There is no merge of several modules together other than the mechanical edit. Where modules must change
together, ARCH orders the work so that each merge passes on its own: the provider first accepts the new form
beside the old, the users move, and the provider then drops the old form.

### 8.4 An unachievable boundary is an architecture bug  [C33]

Where that cannot be done, the boundary between those modules is an architecture bug. ARCH corrects the module
list or the interface, and does not work round it.
