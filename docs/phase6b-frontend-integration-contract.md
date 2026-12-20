# Integration with the immersive frontend

At review the redesign branch still pointed at ff7e22f. No final handoff was committed. Keep the existing shell until a completed commit and its validation report can be reviewed. Merge that snapshot on the integration branch only.

- Preserve the learning navigation, dashboard continuation and progress views. Read sessions, book positions and availability from authenticated queries. Empty states must work with zero files.
- Keep the existing textbook routes and course and Workbook routes. Wrap Study, Reader, PagePractice, NoteEditor, AudioPlayer and activity controls with the final shared surfaces. Retain keyboard controls, live feedback, draft flush, current document and private page scope.
- Populate unit and recording choices from the selected resource. PDF numbers are physical pages. The publisher reference ISBN may differ from the imported ISBN. Only link a recording automatically for a reviewed page. Preserve no-audio states.
- Retain practice and report destinations, pending estimates and mobile recording warnings. Preserve all themes, focus styles, reduced motion and the restrained reader. No private paths or textbook data in static bundles.
- Review the application shell, overview, navigation, practice links, package lock and test configuration at merge time. Repeat the mobile and desktop audit using actual pages, multiple documents, withheld content and scripted assessment outcomes. Physical iPhone recording still needs a device test.
