-- Who is told for the change set of pull request :pr, with each reason class, in one statement (written into `told`).
-- cls: 1 a use of a changed item (bits 1: a mock among them; 2: a marked copy; 4: some hit direct; 8: every hit a type the
--   checker judges (typed candidate); 16: every hit `none`/`handed back`; 32: some hit `handed back`), 2 the handle kind of a
--   changed member, 3 through a relabelled kind, 4 a place naming the module, 5 a `^` place, 6 a `*` place, 7 an order
--   fault, 8 a name that resolves anew through a middle module.
-- Statement A: the uses (the object's SQL takes at most five terms to a compound SELECT, so the reasons are two statements).
INSERT OR REPLACE INTO told (pr, user, cls, provider, cid, hits, np, bits)
WITH
hit AS (
  SELECT user, 1 AS cls, provider, cid, SUM(ok) AS hits, SUM(ok * np) AS np,
         MAX(kind = 22) | 2 * MAX(ok AND kind = 23) | 4 * MAX(ok AND via = 0) | 8 * type_only * MIN(NOT ok OR (flags & 10) = 8)
           | 16 * MIN(NOT ok OR val IN (3, 4)) | 32 * MAX(ok AND val = 4) AS bits
  FROM (
    SELECT e.user AS user, c.module AS provider, c.cid AS cid, e.np AS np, e.kind AS kind, e.via AS via, e.flags AS flags, e.val AS val, c.type_only AS type_only,
      (e.kind = 23 OR (
        (c.membered = 0 OR CASE WHEN a.depth = 0
            THEN e.val <> 3 AND (e.val <> 2 OR e.member = '' OR EXISTS (SELECT 1 FROM chg_hit h WHERE h.pr = c.pr AND h.cid = c.cid AND h.member = e.member))
            ELSE NOT (c.is_class = 1 AND a.sep <> '#') AND EXISTS (SELECT 1 FROM chg_hit h WHERE h.pr = c.pr AND h.cid = c.cid AND h.member = a.seg) END)
        AND NOT (c.through = 1 AND u.marks = 1 AND (e.flags & 1) = 1))) AS ok
    FROM chg c
    CROSS JOIN name_anc a ON a.anc = c.name
    CROSS JOIN edge e ON e.provider = c.module AND e.name = a.name
    CROSS JOIN module u ON u.id = e.user
    WHERE c.pr = :pr AND c.tells = 1 AND c.resolves_via = 0 AND u.ord > c.mord)
  GROUP BY user, cid HAVING SUM(ok) > 0 OR MAX(kind = 22) = 1
  UNION ALL  -- a changed member of a handle kind: the uses of the handle's whole value, or of that member
  SELECT e.user, 2, c.module, c.cid, COUNT(*), SUM(e.np), 4 * MAX(e.via = 0)
  FROM chg c CROSS JOIN edge e ON e.provider = c.module AND e.name = c.handle_name CROSS JOIN module u ON u.id = e.user
  WHERE c.pr = :pr AND c.tells = 1 AND c.handle_name <> 0 AND u.ord > c.mord AND e.kind <> 23
    AND CASE WHEN e.val = 2 THEN e.member = c.handle_member ELSE e.val <> 3 END
  GROUP BY e.user, c.cid
  UNION ALL  -- a name that may now resolve otherwise through a middle module: each use of it through that module
  SELECT e.user, 8, c.module, c.cid, COUNT(*), SUM(e.np), 0
  FROM chg c CROSS JOIN name_anc a ON a.anc = c.name
  CROSS JOIN edge e ON (e.provider = c.module AND e.name = a.name) CROSS JOIN module u ON u.id = e.user
  WHERE c.pr = :pr AND c.tells = 1 AND c.resolves_via <> 0 AND u.ord > c.mord AND e.kind <> 23
  GROUP BY e.user, c.cid
  UNION ALL
  SELECT e.user, 8, c.module, c.cid, COUNT(*), SUM(e.np), 0
  FROM chg c CROSS JOIN name_anc a ON a.anc = c.name
  CROSS JOIN edge e INDEXED BY edge_via ON (e.via = c.module AND e.via <> 0 AND e.name = a.name) CROSS JOIN module u ON u.id = e.user
  WHERE c.pr = :pr AND c.tells = 1 AND c.resolves_via <> 0 AND u.ord > c.mord AND e.kind <> 23 AND e.provider <> c.module
  GROUP BY e.user, c.cid
),
relabel AS (  -- the copy's readers: any use of a kind that relabels the changed item (or an item it is under, or one under it)
  SELECT e.user AS user, 3 AS cls, c.module AS provider, c.cid AS cid, COUNT(*) AS hits, SUM(e.np) AS np, 0 AS bits
  FROM chg c
  CROSS JOIN alias al ON al.orig_provider = c.module
  CROSS JOIN name_anc own ON own.anc = al.own_name
  CROSS JOIN edge e ON e.provider = al.owner AND e.name = own.name
  CROSS JOIN module u ON u.id = e.user CROSS JOIN module o ON o.id = al.owner
  WHERE c.pr = :pr AND c.tells = 1 AND c.resolves_via = 0 AND u.ord > c.mord AND o.ord < u.ord AND al.owner <> c.module
    AND (EXISTS (SELECT 1 FROM name_anc x WHERE x.anc = c.name AND x.name = al.orig_name)
      OR EXISTS (SELECT 1 FROM name_anc x WHERE x.anc = al.orig_name AND x.name = c.name))
  GROUP BY e.user, c.cid
)
SELECT :pr, user, cls, provider, cid, hits, np, bits FROM hit
UNION ALL
SELECT :pr, r.user, r.cls, r.provider, r.cid, r.hits, r.np, r.bits FROM relabel r
  WHERE NOT EXISTS (SELECT 1 FROM hit h WHERE h.user = r.user AND h.cid = r.cid AND h.cls IN (1, 2));
-- ;;
-- Statement B: the places outside the standard and the order faults.
INSERT OR REPLACE INTO told (pr, user, cls, provider, cid, hits, np, bits)
WITH RECURSIVE
m AS (SELECT module, mord, is_provider, heard, hears_any FROM chg_mod WHERE pr = :pr),
-- the modules whose files reach a changed module, directly or through others (`^`: the user's own transitive providers)
up (root, x) AS (SELECT module, module FROM m UNION SELECT up.root, n.user FROM up CROSS JOIN near n ON n.provider = up.x)
SELECT :pr, p.user, 4, m.module, 0, SUM(p.n), SUM(p.n), 0
  FROM m CROSS JOIN place_named p ON p.provider = m.module CROSS JOIN module u ON u.id = p.user
  WHERE u.ord > m.mord AND (m.is_provider = 0 OR m.hears_any = 1) AND (m.heard = 1 OR p.content = 1)
  GROUP BY p.user, m.module
UNION ALL  -- a place naming no module, of a module not cleared, that reaches the changed module through its imports
SELECT :pr, u.id, 5, m.module, 0, u.wild_up_c + m.heard * u.wild_up, u.wild_up_c + m.heard * u.wild_up, 0
  FROM m CROSS JOIN up ON up.root = m.module CROSS JOIN module u ON u.id = up.x
  WHERE u.ord > m.mord AND u.cleared = 0 AND (:may = 0 OR u.converted = 0) AND (m.is_provider = 0 OR m.hears_any = 1)
    AND u.wild_up_c + m.heard * u.wild_up > 0
UNION ALL  -- a place that may refer to every earlier module
SELECT :pr, u.id, 6, m.module, 0, u.wild_any_c + m.heard * u.wild_any, u.wild_any_c + m.heard * u.wild_any, 0
  FROM m CROSS JOIN module u ON u.ord > m.mord
  WHERE u.cleared = 0 AND (:may = 0 OR u.converted = 0) AND (m.is_provider = 0 OR m.hears_any = 1) AND u.wild_any_c + m.heard * u.wild_any > 0
UNION ALL  -- an order fault that names the module (the holder may come before it)
SELECT :pr, f.user, 7, m.module, 0, f.n, f.n, 0
  FROM m CROSS JOIN fault f ON f.provider = m.module WHERE f.user <> m.module AND m.heard = 1;
