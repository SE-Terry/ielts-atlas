# IELTS Atlas 1.0

What is new since the Phase 10 release `f22c944`. No database migration and no new setting.

**Learners.** Every screen was rendered and measured in sizes from 320 to 1920 pixels. Lists, menus and dialogs work with the keyboard. The test screen works on a phone held sideways. A word shows where it occurs in IELTS questions. The textbook reader has a page picker, a choice of page size, notes and saved pages, and keeps its position. Recordings and exercises have names that tell them apart.

**Tutor.** The same evidence with slightly shorter instructions. Search refuses hidden material in each of 7,548 trial searches.

**Running it.** `deploy/switch.sh` changes the release and puts the one before back when the new one does not answer. Backups have a manifest and can be copied, encrypted, to another machine. `deploy/monitor.mjs` reports what begins and what ends. See [operations](operations.md) and [recovery](disaster-recovery.md).

**Not part of it.** Mock papers wait for the owner's review. Chart data and descriptions of official pictures stay off. Marks are AI estimates, not calibrated against examiners. Nobody has yet tried recording on a real phone.
