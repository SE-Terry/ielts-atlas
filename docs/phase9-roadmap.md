# Educational resource follow-up

1. Review additional owner-held General Training sets and Listening recordings first. Check original numbering, all accepted variants, section boundaries, context, graphics and script fidelity against rendered originals. Keep an independent reviewer decision per version. Never split on guessed timestamps.
2. Add evidence for map, process and multi-panel Writing prompts and broaden explicitly reviewed speaking links. Compare wording clusters with image content before deduplication.
3. For 9.6 start with ambiguous dictionary senses and unmatched multiword entries. Use guidewords and examples, preserve BlackTim lineage, and review collocations, pronunciation and grammar against licensed sources before enabling study. Do not auto-create personal cards.
4. For 9.7 confirm rights for examiner evidence, capture verified scores and commentary by band, and measure retrieval precision using held-out questions. Audit withdrawal and local-only filtering before incremental indexing. Keep commercial text out of remote embeddings.

## Reproducing an isolated review

Keep reports and private input outside version control with restrictive permissions. Set M to the source checkout, D to private Atlas storage and K to the separate development directory. Review scripts/knowledge/inventory.py and audit.py for scan roots and read-only audit inputs. Run the inventory from the isolated checkout. Use cambridge.py for inspection, then manually review mappings into the private cam/review.json. Never infer a key from file naming. Use workplace.py for the attributed public-sector exercise. Preserve the base publication snapshot in reports/start.json.

Use a synthetic preview database and private development asset copy. Run `python scripts/knowledge/publish.py` for validation. Only the guarded preview accepts `--apply-dev`. Compare version hashes on repetition, run the candidate query and scripts/knowledge/acceptance.cjs against loopback and confirm withdrawn sections disappear. A future production importer requires separate review and authorization.
