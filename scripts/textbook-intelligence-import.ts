/** Local operator command: imports derived Phase 9.5 textbook intelligence into isolated DB.
 * Reads strictly from TEXTBOOK_INTEL_ROOT (private derived storage outside Git).
 * Never mutates original commercial files or staging manifests.
 * `--dry-run` does all the work and rolls it back, so its counts and errors are the real ones.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { activities as courseActivities, parsePackage } from "../apps/api/src/course-package";
import { db, pool, rows, sql } from "../packages/database";
import { hash } from "../packages/database/assets";

const dry = process.argv.includes("--dry-run");
const v = "atlas-learning-v1";
// No default: an older folder would load without complaint and bring back wrong transcripts.
const derivedRoot = process.env.TEXTBOOK_INTEL_ROOT;
if (!derivedRoot) throw new Error("Set TEXTBOOK_INTEL_ROOT to the reviewed textbook data");

type VolumeDoc = {
  bookId: string;
  category: string;
  asset: string;
  isbn: string;
  units: {
    unitKey: string;
    unitNumber: number;
    title: string;
    printedStartPage: number;
    printedEndPage: number;
    pdfStartPage: number;
    pdfEndPage: number;
    academicClassification: string;
    skills: string[];
    learningObjectives: string[];
    sectionBoundaries: unknown[];
    extractionConfidence: number;
    validationState: string;
    approvedPageCount: number;
    documentCategory: string;
  }[];
};

type AudioAlignment = {
  id: string;
  bookId: string;
  pdfAsset: string | null;
  audioAsset: string;
  unitKey: string | null;
  pageNumbers: number[];
  discNumber: number | null;
  trackNumber: string | null;
  classification: string;
  durationSeconds: number;
  transcriptText: string | null;
  transcriptProvenance: string;
  evidence: string[];
  confidence: number;
  validationState: string;
  examCandidate: boolean;
  published: boolean;
};

type VerifiedExercise = {
  id: string;
  bookId: string;
  asset: string;
  edition: string;
  unitKey: string;
  section: string;
  exerciseNumber: string;
  title: string;
  pageStart: number;
  pageEnd: number;
  printedPages: number[];
  skill: string;
  academicRelevance: string;
  questionType: string;
  instructions: string;
  content: Record<string, unknown>;
  answerSpec: Record<string, unknown>;
  audioRefs: unknown[];
  transcriptRefs: unknown[];
  learningObjective: string;
  topic: string;
  cefrLevel: string | null;
  estimatedMinutes: number;
  prerequisites: string[];
  eligibility: string;
  extractionConfidence: number;
  validationState: string;
  interactiveMode: string;
  published: boolean;
  metadata: Record<string, unknown>;
};

const volumes: VolumeDoc[] = JSON.parse(
  readFileSync(join(derivedRoot, "structure", "volumes.json"), "utf8"),
);
const alignments: AudioAlignment[] = JSON.parse(
  readFileSync(join(derivedRoot, "audio", "alignments.json"), "utf8"),
);
const exercises: VerifiedExercise[] = JSON.parse(
  readFileSync(join(derivedRoot, "extracted", "verified_exercises.json"), "utf8"),
);
const c6OcrPath = join(derivedRoot, "extracted", "complete-6-ocr-review.json");
const c6Ocr = existsSync(c6OcrPath)
  ? (JSON.parse(readFileSync(c6OcrPath, "utf8")) as {
      asset: string;
      pages: { page: number; text: string; recoverable: boolean }[];
    })
  : null;

const strArr = (arr: string[]) =>
  `{${arr.map((s) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")}}`;
const intArr = (arr: number[]) => `{${arr.join(",")}}`;

class DryRun extends Error {}
/** Everything in the data must be known here. Skipping a row would leave a hole nobody sees. */
const known = (set: Set<string>, id: string, what: string) => {
  if (!set.has(id)) throw new Error(`Unknown ${what}: ${id}`);
};

try {
  await db.transaction(async (tx) => {
    const existingRes = new Set(
      (await rows<{ asset: string }>(sql`select asset from wb_resources where v=${v}`, tx)).map(
        (r) => r.asset,
      ),
    );
    const existingBooks = new Set(
      (await rows<{ id: string }>(sql`select id from wb_books`, tx)).map((r) => r.id),
    );

    let unitCount = 0;
    let exerciseCount = 0;
    let alignmentCount = 0;
    let ocrPagesUpdated = 0;
    let linkedAudioDocsUpdated = 0;
    let academicCoursesImported = 0;

    // 1. Upsert verified units
    for (const vol of volumes) {
      known(existingBooks, vol.bookId, "book");
      known(existingRes, vol.asset, "document");
      for (const u of vol.units) {
        await tx.execute(sql`
          insert into wb_textbook_units(
            v, asset, book_id, unit_key, unit_number, title,
            printed_start_page, printed_end_page, pdf_start_page, pdf_end_page,
            academic_classification, skills, learning_objectives, sections,
            extraction_confidence, validation_state, metadata
          ) values (
            ${v}, ${vol.asset}, ${vol.bookId}, ${u.unitKey}, ${u.unitNumber}, ${u.title},
            ${u.printedStartPage}, ${u.printedEndPage}, ${u.pdfStartPage}, ${u.pdfEndPage},
            ${u.academicClassification}, ${strArr(u.skills)}::text[], ${strArr(u.learningObjectives)}::text[],
            ${JSON.stringify(u.sectionBoundaries)}::jsonb,
            ${u.extractionConfidence}, ${u.validationState},
            ${JSON.stringify({ approvedPageCount: u.approvedPageCount, documentCategory: u.documentCategory })}::jsonb
          )
          on conflict (v, asset, unit_key) do update set
            title = excluded.title,
            printed_start_page = excluded.printed_start_page,
            printed_end_page = excluded.printed_end_page,
            pdf_start_page = excluded.pdf_start_page,
            pdf_end_page = excluded.pdf_end_page,
            academic_classification = excluded.academic_classification,
            skills = excluded.skills,
            learning_objectives = excluded.learning_objectives,
            sections = excluded.sections,
            extraction_confidence = excluded.extraction_confidence,
            validation_state = excluded.validation_state,
            metadata = excluded.metadata
        `);
        unitCount++;
      }
    }

    // 2. Upsert verified interactive exercises (private answer_spec stored server-side only)
    for (const ex of exercises) {
      known(existingBooks, ex.bookId, "book");
      known(existingRes, ex.asset, "document");
      await tx.execute(sql`
        insert into wb_textbook_exercises(
          id, v, asset, book_id, unit_key, edition, section, exercise_number, title,
          page_start, page_end, printed_pages, skill, academic_relevance, question_type,
          instructions, content, answer_spec, audio_refs, transcript_refs,
          learning_objective, topic, cefr_level, estimated_minutes, prerequisites,
          eligibility, extraction_confidence, validation_state, interactive_mode,
          published, metadata
        ) values (
          ${ex.id}, ${v}, ${ex.asset}, ${ex.bookId}, ${ex.unitKey}, ${ex.edition},
          ${ex.section}, ${ex.exerciseNumber}, ${ex.title},
          ${ex.pageStart}, ${ex.pageEnd}, ${intArr(ex.printedPages)}::int[],
          ${ex.skill}, ${ex.academicRelevance}, ${ex.questionType},
          ${ex.instructions}, ${JSON.stringify(ex.content)}::jsonb,
          ${JSON.stringify(ex.answerSpec)}::jsonb,
          ${JSON.stringify(ex.audioRefs)}::jsonb,
          ${JSON.stringify(ex.transcriptRefs)}::jsonb,
          ${ex.learningObjective}, ${ex.topic}, ${ex.cefrLevel}, ${ex.estimatedMinutes},
          ${strArr(ex.prerequisites)}::text[], ${ex.eligibility},
          ${ex.extractionConfidence}, ${ex.validationState}, ${ex.interactiveMode},
          ${ex.published}, ${JSON.stringify(ex.metadata)}::jsonb
        )
        on conflict (id) do update set
          title = excluded.title,
          page_start = excluded.page_start,
          page_end = excluded.page_end,
          printed_pages = excluded.printed_pages,
          instructions = excluded.instructions,
          content = excluded.content,
          answer_spec = excluded.answer_spec,
          audio_refs = excluded.audio_refs,
          transcript_refs = excluded.transcript_refs,
          learning_objective = excluded.learning_objective,
          topic = excluded.topic,
          cefr_level = excluded.cefr_level,
          estimated_minutes = excluded.estimated_minutes,
          validation_state = excluded.validation_state,
          interactive_mode = excluded.interactive_mode,
          published = excluded.published,
          metadata = excluded.metadata
      `);
      exerciseCount++;
    }

    // 3. Upsert all 402 audio alignments & refresh verified linkedAudio on wb_resources
    const verifiedLinksByPdf = new Map<string, Map<string, Set<string>>>();
    for (const a of alignments) {
      known(existingBooks, a.bookId, "book");
      known(existingRes, a.audioAsset, "recording");
      await tx.execute(sql`
        insert into wb_audio_alignments(
          id, v, book_id, pdf_asset, audio_asset, unit_key, page_numbers,
          disc_number, track_number, classification, duration_seconds,
          transcript_text, transcript_provenance, evidence, confidence,
          validation_state, exam_candidate, published
        ) values (
          ${a.id}, ${v}, ${a.bookId}, ${a.pdfAsset}, ${a.audioAsset}, ${a.unitKey},
          ${intArr(a.pageNumbers)}::int[], ${a.discNumber}, ${a.trackNumber},
          ${a.classification}, ${a.durationSeconds}, ${a.transcriptText},
          ${a.transcriptProvenance}, ${JSON.stringify(a.evidence)}::jsonb,
          ${a.confidence}, ${a.validationState}, ${a.examCandidate}, ${a.published}
        )
        on conflict (id) do update set
          pdf_asset = excluded.pdf_asset,
          unit_key = excluded.unit_key,
          page_numbers = excluded.page_numbers,
          classification = excluded.classification,
          transcript_text = excluded.transcript_text,
          transcript_provenance = excluded.transcript_provenance,
          evidence = excluded.evidence,
          confidence = excluded.confidence,
          validation_state = excluded.validation_state,
          exam_candidate = excluded.exam_candidate,
          published = excluded.published
      `);
      alignmentCount++;

      // Only VERIFIED, PUBLISHED alignments enter contextual page linkedAudio!
      if (a.published && a.validationState === "verified" && a.pdfAsset && a.pageNumbers.length) {
        let byPage = verifiedLinksByPdf.get(a.pdfAsset);
        if (!byPage) {
          byPage = new Map();
          verifiedLinksByPdf.set(a.pdfAsset, byPage);
        }
        for (const pno of a.pageNumbers) {
          const k = String(pno);
          let set = byPage.get(k);
          if (!set) {
            set = new Set();
            byPage.set(k, set);
          }
          set.add(a.audioAsset);
        }
      }
    }

    for (const [pdfAsset, byPage] of verifiedLinksByPdf.entries()) {
      known(existingRes, pdfAsset, "document");
      const [row] = await rows<{ metadata: Record<string, unknown> }>(
        sql`select metadata from wb_resources where v=${v} and asset=${pdfAsset}`,
        tx,
      );
      if (!row) continue;
      const existingLinked = (row.metadata.linkedAudio as Record<string, string[]> | undefined) ?? {};
      const merged: Record<string, string[]> = {};
      for (const [p, ids] of Object.entries(existingLinked)) merged[p] = [...ids];
      for (const [p, set] of byPage.entries()) {
        const cur = new Set(merged[p] ?? []);
        for (const id of set) cur.add(id);
        merged[p] = [...cur].sort();
      }
      const nextMeta = { ...row.metadata, linkedAudio: merged };
      await tx.execute(
        sql`update wb_resources set metadata=${JSON.stringify(nextMeta)}::jsonb where v=${v} and asset=${pdfAsset}`,
      );
      linkedAudioDocsUpdated++;
    }

    // 4. Populate OCR-recovered text for Complete IELTS 6.5-7.5 pages 133-149 in wb_pages
    if (c6Ocr) {
      known(existingRes, c6Ocr.asset, "document");
      for (const p of c6Ocr.pages) {
        if (!p.recoverable || !p.text.trim()) continue;
        await tx.execute(sql`
          insert into wb_pages(v, asset, page, body)
          values (${v}, ${c6Ocr.asset}, ${p.page}, ${p.text})
          on conflict (v, asset, page) do update set body = excluded.body
        `);
        ocrPagesUpdated++;
      }
    }

    // 5. Validate & import Phase 9.6 Academic curriculum packages (courses/academic/*.json)
    // Preserves existing v1 wb_courses rows untouched for historical enrolments!
    const academicDir = join(process.cwd(), "courses", "academic");
    const textbookRoot = process.env.TEXTBOOK_ROOT ?? "/mnt/data/ielts-atlas/textbooks/integration";
    if (!existsSync(academicDir)) throw new Error("Run this from the release directory: courses/academic is missing");
    {
      for (const file of readdirSync(academicDir).filter((f) => f.endsWith(".json")).sort()) {
        const pkg = parsePackage(JSON.parse(readFileSync(join(academicDir, file), "utf8")));
        for (const a of courseActivities(pkg)) {
          if (a.audio && a.audio.endsWith(".mp3")) {
            const mp3Path = join(textbookRoot, "original", a.audio);
            if (!existsSync(mp3Path)) throw Error(`Missing original audio ${a.audio}`);
            const audioId = hash(readFileSync(mp3Path));
            if (!existingRes.has(audioId)) throw Error(`Unpublished audio asset ${a.audio} (${audioId})`);
            a.audio = audioId;
          }
        }
        await tx.execute(sql`
          insert into wb_courses(id, version, body, published)
          values (${pkg.id}, ${pkg.version}, ${JSON.stringify(pkg)}::jsonb, true)
          on conflict (id, version) do nothing
        `);
        academicCoursesImported++;
      }
    }

    console.log(
      JSON.stringify(
        {
          ok: true,
          dryRun: dry,
          unitsImported: unitCount,
          exercisesImported: exerciseCount,
          audioAlignmentsImported: alignmentCount,
          linkedAudioDocsUpdated,
          complete6OcrPagesUpdated: ocrPagesUpdated,
          academicCoursesImported,
        },
        null,
        2,
      ),
    );
    if (dry) throw new DryRun();
  });
} catch (e) {
  if (!(e instanceof DryRun)) throw e;
} finally {
  await pool.end();
}
