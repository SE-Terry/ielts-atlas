# Shared AI contract v1

Import from `@atlas/contracts/ai` in apps or `../contracts/ai` in packages/ai. This commit is independently usable. Use syntheticEventsV1 and syntheticVisualV1 in development. The zero digest cannot authorize a real image. Extend v1 additively. Keep old reports readable.

## Claude

Read optional assessmentDetail.disclosure (DisclosureV1). Missing means unknown. Display unofficial practice estimates, partial and disputed states, each independent reviewer's received media and limitations. Availability does not imply delivery or correct interpretation. ClaimV1 verdicts are reviewer opinions. Speaking pronunciation is limited even with audio.

Keep POST tutor/messages and conversation polling. Supply an optional UUID requestId per logical send, reuse on transport retry. TutorEventV1 is an async iterable adapter contract, not a new HTTP endpoint. Deduplicate by message id and increasing seq from zero. Queued → generating → zero or more validated deltas → complete, or failed/cancelled. Never render model JSON fragments. AbortSignal stops work where supported. Cancellation after dispatch may still cost money. Reload the owned conversation for citations and final state. No automatic retry of delivered answers.

## AGY

Supply private reviewed VisualV1 records keyed by published prompt id, catalogue version and lowercase SHA-256 of exact rendered bytes. Chart tuples are series, category/time, numeric value. Map triples are subject, relation, object with period in labels. Process stages are in traversal order. Include reviewer identity. Never infer verification from OCR. No cloud grant follows from metadata. Send educational material through the published knowledge index, with stable record ids, locators, Academic relevance, ownership, eligibility and version. Keep held-out scripts, scores, keys and teacher material outside runtime retrieval.

## Server boundary

PurposeV1 separates formal writing/speaking (independent eligible reviewers) from one-provider interactions, deterministic answers, administrative enrichment and isolated benchmarks. Use AIProvider.capabilities(model) for text, image, audio, structured output and external processing. DecisionV1 selects eligible providers. Never downgrade local-only history to cloud. AuthorityV1 is assembled on the server from session owner, target subject, preferences and source restrictions. Never accept it from HTTP. RetrievalV1 returns PassageV1[] with ReferenceV1 provenance. Recheck publication, access, submission and active strict exams before retrieval and dispatch. Treat text as untrusted data. Deny missing authorization. Cloud requires explicit policy and consent, separate for audio. Atlas image expansion defaults off and requires owner approval.

Keep assessmentStatus and RunStatus. Lease pending steps, retry transient failures with backoff, preserve completed reviews, stop on cancellation. ProviderError.kind distinguishes auth, payment, rate, quota, timeout, unavailable, invalid input/output, unsupported, cancelled and server errors. Use metered for every dispatch including repairs. Reserve estimated USD per paid attempt, settle attributable usage once, retain unknown costs and release confirmed failures. UTC daily/monthly caps span all purposes and operational expenditure. Tutor quota is separate from formal units. No learner API for accounting or eligibility changes.
