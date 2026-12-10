# The reader and class members set by `this.x =` (10 Dec 2026, PROCESS #82)

The question (#81's handover): a class's members set by `this.x = ...` in its constructor are recorded as `(unnamed)`.
Does that lose uses? Researched by a worker on fixtures built with `test/refs-helpers.mjs`; not measured on civicsmith.

## Findings

1. **`(unnamed)` loses no notice and over-tells no one.** It appears only for a class outside the provider's interface
   files (an unlisted item, named `file:member` by `entryOf`, `refs.mjs` ~357). With `this.count = 0` the declaration is a
   BinaryExpression with no `.name`, so `nameOf` gives `(unnamed)`, and two members of one file collapse into one row. An
   unlisted item never matches a changed item (the means hold only listed items, `notice.mjs` `matches`), and the use
   also raises an S5 place that may refer to the provider, so the user is told of any change to the provider's files
   (reproduced: number to string on `count`, unlisted class, both styles: told). A listed class is named `C#count`
   in both styles. Rule 6: no change for this part alone.
2. **A real over-tell, in listed (standard) classes.** A member assigned in two places (`constructor(){this.count=0}`
   and `reset(){this.count=0}`): a read of `count` records `C#count` and also `C#reset`. Uses are made for every
   declaration (`refs.mjs` ~1209, ~1313), but `listing.mjs` ~188 makes a range only for `declarations[0]`, so the second
   assignment falls inside `reset`'s range. A change to `reset` then tells every reader of `count`: a needless job.
   Nothing is under-told (`declarations[0]` always gives `C#count`). The coding standard neither forbids nor requires
   class fields; build text 2b expects `this.x = ...` fields, so the pattern is allowed and likely common.

## The fix (built as a tool change; corrects only, adds nothing)

`listing.mjs`: a range for every declaration of a member, not only the first. `refs.mjs`: `nameOf` and the place's
`at` read the name with `ts.getNameOfDeclaration`, so an unlisted member set by `this.x =` is named (`file:count`),
not `(unnamed)`. Checked on a copy: the notice proof 11/11; the listed case gives only `C#count`.
