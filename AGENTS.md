<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Architecture rules
- Homepage scroll actions use IntersectionObserver and native horizontal scrolling; use role-specific sign-in links and avoid adding animation dependencies for these controls.
- Declaration display labels map to existing material IDs without changing stored rows or prices; compact AppShell is opt-in so other screens keep their layout.
- Login uses phone + password mapped to a synthetic email in `src/lib/auth.ts` (auth requires email; auto-confirm is on).
- Auth signup uses two in-memory steps with shared validation in `src/lib/auth-form.ts`; credentials never enter persistent storage or the offline outbox because account creation requires a live auth response.
- Roles live in `user_roles` (household/company), set by the signup trigger from metadata; never on profiles.
- Companies never read household identity/address directly: open declarations come from the `open_declarations()` security-definer RPC; addresses become readable only via RLS once a declaration is in the company's tour.
- State transitions (assign, release, complete, cancel) go through security-definer RPCs, not direct UPDATEs.
- Offline: query cache persisted to localStorage; writes made offline go to the outbox in `src/lib/offline.ts` and flush on reconnect. No service worker yet (app shell still needs network to open).
- Sale vs donation intent is encoded as a `[DON]` prefix in declarations.note via `src/lib/declaration-form.ts`; works offline and needs no schema change.
- Cancellation uses validated reason RPCs and a database trigger; date-only tour cutoffs use UTC midnight to protect the collection day.
- Cancelled stops detach from tours to revoke household personal-data access; restricted tour_incidents snapshots preserve alerts without identity or address.
- External schema SQL is delivered in db/ for manual activation; pending API types live in cancellation-api.ts without modifying generated types.
- Time-sensitive cancellations and stop incidents require live confirmation; never show an offline request as successfully cancelled.
- Account role changes use an online-only, admin-checked SQL RPC with audit and serialized last-admin protection; admin is additive, while business-role changes preserve history and reject active operations.
- Pending-gisement supervision uses a read-only admin RPC with no household identity or notes; local delay/filter calculations and allowlisted WhatsApp summaries never assign declarations, and stale/offline data disables coordination.
- Account access decisions use online-only audited SQL RPCs; a PostgREST pre-request guard blocks existing JWTs, auth bans block login, and anonymization retains business rows to preserve collection history. Activate the external SQL before enabling controls; Storage/Realtime need separate access checks if introduced.
- Audience uses consent-gated first-party RPC telemetry on the published site only, never Google Analytics; ephemeral visit IDs, allowlisted paths and cumulative foreground time prevent personal-URL capture and retry double counting. Account counts derive from auth.uid server-side and expose only aggregates; external SQL remains owner-activated.
- Admin audience uses bounded SQL aggregates for registrations and declaration cohorts; never label business activity as visits. Weighing corrections use an audited, idempotent RPC with old-value conflict checks and tour locking; retain failed offline writes to avoid losing corrections.
- Registration supervision reads bounded UTC aggregates from an admin-checked SQL RPC over auth accounts, counting each account once with its current business role; registrations must never be presented as visits or conversion rates.

- New declarations use private Storage photos and an idempotent RPC; binary offline photos live in IndexedDB, never localStorage, to avoid outbox quota exhaustion.
- Targeted declarations are isolated in both legacy and new read RPCs, restrictive RLS and an assignment trigger; never fall back to the legacy unfiltered feed.
- WhatsApp welcomes are role-specific editable drafts with explicit manual send; opening a link never means a message was sent.
- Internal admin messages use active-account RPC checks and recipient-only read receipts; exclude private queries from persisted offline cache. Hard deletion uses the server Auth Admin API only after an audited no-history quarantine, with an Auth lifecycle trigger checking dependencies atomically; keep historical accounts anonymized instead.
