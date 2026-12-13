-- The proposed uses index (form 2). Every key is an integer; every hot table is clustered on the key it is asked by.
CREATE TABLE module (            -- one row a module of the product (the module list's order)
  id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE, ord INTEGER NOT NULL,
  has_set INTEGER NOT NULL DEFAULT 0,     -- it has a current uses set (0: read from its code, the tool's `near` rows alone)
  cleared INTEGER NOT NULL DEFAULT 0,     -- its set's header carries the conversion's mark
  converted INTEGER NOT NULL DEFAULT 0,   -- its conversion has merged (mayTell; decision B: counts as cleared)
  marks INTEGER NOT NULL DEFAULT 0,       -- some use of its set says what it does with a value (`value`)
  wild_up INTEGER NOT NULL DEFAULT 0,     -- its places naming no module that reach its providers (`^`), not S5/S6
  wild_up_c INTEGER NOT NULL DEFAULT 0,   --   and those that read files by path or start a program (S5/S6)
  wild_any INTEGER NOT NULL DEFAULT 0,    -- its places that may refer to every earlier module (`*`, or no mayRefer), not S5/S6
  wild_any_c INTEGER NOT NULL DEFAULT 0   --   and S5/S6
);
CREATE INDEX module_ord ON module (ord);
CREATE TABLE name (id INTEGER PRIMARY KEY, text TEXT NOT NULL UNIQUE);   -- an item's name, as a listing names it
CREATE TABLE name_anc (          -- `matches(changed, used)` made a join: a name, and each name it is under (itself: depth 0)
  anc INTEGER NOT NULL, name INTEGER NOT NULL, depth INTEGER NOT NULL,
  sep TEXT NOT NULL,             -- the character after `anc` in `name` ('.' or '#'; '' at depth 0)
  seg TEXT NOT NULL,             -- the first part of `name` after `anc` (reaches(): the member a use under it is of)
  PRIMARY KEY (anc, name)) WITHOUT ROWID;
CREATE TABLE edge (              -- the tip: one row for each use, mock and marked copy of each module's CURRENT set
  provider INTEGER NOT NULL, name INTEGER NOT NULL, user INTEGER NOT NULL,
  eid INTEGER NOT NULL,          -- the entry's place in the user's set (its `i`): the key of its places
  kind INTEGER NOT NULL,         -- the use's type, 1..22 as build text 2c lists them; 23 a `copies` entry
  val INTEGER NOT NULL,          -- 0 no `value` written, 1 whole, 2 member, 3 none, 4 handed back
  member TEXT NOT NULL DEFAULT '',
  via INTEGER NOT NULL DEFAULT 0,-- the route's middle module (0: direct)
  flags INTEGER NOT NULL,        -- 1 CALLED type, 2 UNCHECKED type, 4 a `*` import standing at an `export *`, 8 every place names a file
  np INTEGER NOT NULL,           -- how many places
  PRIMARY KEY (provider, name, user, eid)) WITHOUT ROWID;
CREATE INDEX edge_user ON edge (user);                               -- a module's own edges, to replace them
CREATE INDEX edge_via ON edge (via, name) WHERE via <> 0;            -- a name that resolves anew through a middle module
CREATE TABLE place (             -- cold: where each use stands
  user INTEGER NOT NULL, eid INTEGER NOT NULL, n INTEGER NOT NULL, file INTEGER NOT NULL, line INTEGER NOT NULL, side INTEGER NOT NULL, label TEXT NOT NULL,
  PRIMARY KEY (user, eid, n)) WITHOUT ROWID;
CREATE TABLE file (id INTEGER PRIMARY KEY, path TEXT NOT NULL);
CREATE TABLE near (              -- what a module's files reach directly (reachedModules, from the code at its set's commit)
  provider INTEGER NOT NULL, user INTEGER NOT NULL, PRIMARY KEY (provider, user)) WITHOUT ROWID;
CREATE TABLE place_named (       -- places outside the standard that NAME a module, counted (content: S5/S6)
  provider INTEGER NOT NULL, user INTEGER NOT NULL, content INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (provider, user, content)) WITHOUT ROWID;
CREATE TABLE fault (provider INTEGER NOT NULL, user INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (provider, user)) WITHOUT ROWID;
CREATE TABLE alias (             -- an S4 place: `owner`'s kind `own_name` relabels `orig_provider`'s `orig_name`
  orig_provider INTEGER NOT NULL, orig_name INTEGER NOT NULL, owner INTEGER NOT NULL, own_name INTEGER NOT NULL,
  PRIMARY KEY (orig_provider, orig_name, owner, own_name)) WITHOUT ROWID;
CREATE TABLE place_wild (        -- cold: the places naming no module, one row each (cls 0 `^`, 1 `*`)
  user INTEGER NOT NULL, cls INTEGER NOT NULL, n INTEGER NOT NULL, rule TEXT NOT NULL, file INTEGER NOT NULL, line INTEGER NOT NULL, tests TEXT NOT NULL,
  PRIMARY KEY (user, cls, n)) WITHOUT ROWID;
-- A merge's change set, as the tool posts it (one event), and its fan-out
CREATE TABLE chg (
  pr INTEGER NOT NULL, cid INTEGER NOT NULL, module INTEGER NOT NULL, mord INTEGER NOT NULL, name INTEGER NOT NULL,
  tells INTEGER NOT NULL, membered INTEGER NOT NULL, is_class INTEGER NOT NULL, through INTEGER NOT NULL,
  accepts_more INTEGER NOT NULL, type_only INTEGER NOT NULL, meaning_only INTEGER NOT NULL,
  handle_name INTEGER NOT NULL DEFAULT 0, handle_member TEXT NOT NULL DEFAULT '', resolves_via INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (pr, cid)) WITHOUT ROWID;
CREATE TABLE chg_hit (pr INTEGER NOT NULL, cid INTEGER NOT NULL, member TEXT NOT NULL, PRIMARY KEY (pr, cid, member)) WITHOUT ROWID;
CREATE TABLE chg_mod (           -- each module the change set names: the provider (files_changed) and any module an item resolves anew in
  pr INTEGER NOT NULL, module INTEGER NOT NULL, mord INTEGER NOT NULL, is_provider INTEGER NOT NULL,
  heard INTEGER NOT NULL,        -- some changed item is not `only accepts more` (heardOf)
  hears_any INTEGER NOT NULL,    -- filesChanged and not (a conversion with no changed item)
  PRIMARY KEY (pr, module)) WITHOUT ROWID;
CREATE TABLE told (              -- the fan-out, one row a reason class of a told module
  pr INTEGER NOT NULL, user INTEGER NOT NULL, cls INTEGER NOT NULL, provider INTEGER NOT NULL, cid INTEGER NOT NULL,
  hits INTEGER NOT NULL, np INTEGER NOT NULL, bits INTEGER NOT NULL,
  PRIMARY KEY (pr, user, cls, provider, cid)) WITHOUT ROWID;
