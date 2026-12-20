# Textbook editions and acquiring the right audio

Checked 20 December 2026. Use these identifiers to check a purchase or licence. The publisher links describe the products. An ISBN for a print bundle does not identify a downloadable PDF. Stock and access can vary by region.

## One request for the seven titles

If you already have permitted digital files, use the [owner intake](textbook-acquisition.md#phase-6a1-owner-intake). Otherwise, before buying any print books specifically for Atlas, send one enquiry via [Cambridge Rights](https://www.cambridge.org/us/rights-and-permissions/rights) or rights@cambridge.org. Suggested text follows.

> I study IELTS with my family in Vietnam. Can you supply or license digital student books, workbooks and their matching class and workbook recordings for the editions below? We want to store one copy on a private home server, validate the files, index permitted text locally for search and stream pages and audio over HTTPS to authenticated family members only. No public registration, commercial use or external AI processing. Please specify any separate limits on storage, indexing, household access, scripts and answer keys, and whether you can supply PDF files and downloadable recordings with track lists. If only individual platform access is available, which codes or products include the audio?
>
> Mindset for IELTS, Updated Digital Pack, Foundation through Level 3, ISBNs 9781009280280, 9781009280297, 9781009280303 and 9781009280310.
>
> Complete IELTS, Bands 4–5, 5–6.5 and 6.5–7.5, Student’s Books with Answers 9780521179560, 9780521179485 and 9781107625082. Matching Workbooks with Answers 9781107602458, 9781107401976 and 9781107634381. Class Audio CDs 9780521179584, 9780521179508 and 9781107642812 or matching digital equivalents.

## Mindset for IELTS

For existing Updated Digital Pack codes, use [Cambridge One](https://www.cambridgeone.org/) and select **Resources** on the dashboard. Check class audio, workbook, practice tests, scripts and answers individually. Use **Download** where offered and permitted. Leave **Open** resources on the platform. [Student resource instructions](https://cambridgeonehelp.cambridge.org/hc/en-gb/articles/31224501171986-Where-do-I-find-my-student-resources) explain how to check the ISBN and code. The original [Cambridge LMS course was retired](https://www.cambridge.org/ao/cambridgelms/student-parent). Its codes do not activate the refreshed course.

| Level | 2023 Student’s Book and online workbook | Teacher edition for identification only | External sample ISBN |
|---|---|---|---|
| Foundation | [9781009280280](https://shop.cambridge.org/english/product/2700233491) | [9781009280327](https://shop.cambridge.org/english/product/2700233495) | 9781009280280 |
| 1 | [9781009280297](https://shop.cambridge.org/english/product/2700233492) | [9781009280334](https://shop.cambridge.org/english/product/2700233496) | 9781316640050 |
| 2 | [9781009280303](https://shop.cambridge.org/english/product/2700233493) | [9781009280341](https://shop.cambridge.org/english/product/2700233501) | 9781316640159 |
| 3 | [9781009280310](https://shop.cambridge.org/english/product/2700233494) | [9781009280365](https://shop.cambridge.org/english/product/2700233503) | 9781316649268 |

Level 1–3 samples belong to earlier editions. No separate student workbook PDF or transferable key file was verified. Teacher access has its own code. Leave it outside learner intake.

## Complete IELTS

The last column links to Cambridge component lists. A Student’s Pack combines the with-answers Student’s Book, CD-ROM and two Class Audio CDs. If you own a pack, check its discs before buying separate audio. A Workbook has different recordings. Keep class and workbook files in separate subfolders.

| Bands | Student’s Book with Answers | Class Audio CDs | Student’s Pack | Workbook with Answers and audio CD | Teacher’s Book and component list |
|---|---|---|---|---|---|
| 4–5 | [9780521179560](https://shop.cambridge.org/english/product/2700016332) | 9780521179584 | [9780521179607](https://www.cambridge.org/gb/titles/complete-ielts-bands-4-5-students-pack-students-book-answers-cd-rom-and-class-audio-cds-2) | 9781107602458 | [9780521185158](https://assets.cambridge.org/97805211/85158/frontmatter/9780521185158_frontmatter.pdf) |
| 5–6.5 | [9780521179485](https://shop.cambridge.org/english/product/2700016589) | 9780521179508 | 9780521179539 | [9781107401976](https://shop.cambridge.org/english/product/2700105677) | [9780521185165](https://assets.cambridge.org/97805211/79485/frontmatter/9780521179485_frontmatter.pdf) |
| 6.5–7.5 | [9781107625082](https://shop.cambridge.org/english/product/2700110491) | 9781107642812 | 9781107688636 | 9781107634381 | [9781107609648](https://assets.cambridge.org/97811076/09648/copyright/9781107609648_copyright_info.pdf) |

Cambridge also lists [4–5 with answers](https://shop.cambridge.org/english/product/2700253321), [5–6.5 with answers](https://shop.cambridge.org/english/product/2700253323) and [6.5–7.5 without answers](https://shop.cambridge.org/english/product/2700253324) under different workbook ISBNs. Check the exact product's Resources tab or printed access instructions for online audio. Verify the edition and track list before associating any recordings. No independent, reusable class audio archive was verified.

## Local follow-up

Keep one copy under `/mnt/data/ielts-atlas/textbooks/import/<book-id>/`. Use the IDs from `config/textbooks.json`. Keep credentials, codes and rights evidence private. The [website terms](https://www.cambridge.org/legal/website-terms-of-use) distinguish personal access from server storage. Platform-only resources and public excerpts stay external.

For a read-only scan of the four agreed project locations, run the following in the Workbook checkout. Only run on collections approved for local inspection. The scan checks filenames, PDF title and first four pages, audio tags, archive member names and prior hashes. It leaves originals untouched. Unlabelled scans and recordings can remain unidentified. The report contains private paths.

```sh
umask 077
mkdir -p reports
uv run --offline python scripts/textbook-local-audit.py >reports/local-media.json
```
