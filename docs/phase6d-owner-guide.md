# Admin Portal: owner guide

The Admin Portal is where you run IELTS Atlas for the family. Open it from a device on your tailnet; it is not reachable from the internet. Sign in with your own account (the one promoted to owner). Sessions last 8 hours.

## Everyday tasks

**Someone asked for an account.** Anyone can choose Create an account on the sign-in page and give a name, an email and a password. They cannot get in until you approve them. The number beside Users in the menu, and Needs attention on the Overview, show how many are waiting; open Users and choose Approve or Decline.
- Atlas sends no email, to them or to you. Look here now and then, and tell people when you have approved them.
- Approve gives them everything a learner has, AI features included, with the password they chose. You can switch the account off again later.
- Decline removes the request. They are not told, and they can ask again. Decline people you do not know: an email address alone proves nothing.
- To correct a name or an email first, open the person by their name.

**Add a family member yourself.** Go to Users, then New learner. Enter a name and email. Leave "Set the first password myself" off to get a temporary password, and give it to them in person: it is shown only once. They see every published textbook, course and question straight away.

**Someone forgot their password.** Open their account and choose Reset password. Their old password and open sessions stop working.

**Someone left, or should pause.** Choose Disable or archive. Nothing they did is lost; Restore access brings it all back. Permanent deletion exists only for disabled accounts and asks you to type their email.

**Add a textbook or its audio.**
1. In the Import Centre, choose Start an import and add a label.
2. Drop the PDFs, recordings or archives onto the upload area. Big files upload in pieces; if the connection drops, choose the same file again and it continues.
3. Choose Check files. The intake checks every file, including files inside archives. It finds duplicates and files already in the library, and flags anything it is unsure about.
4. Review the table: confirm or choose the textbook, and exclude anything you do not want.
5. Choose Store. Files are copied into private storage. **Nothing becomes visible to learners until you publish it.**

**Publish or hide a file.** In Textbooks and audio, open the book's Files tab and choose Publish or Withdraw. Teacher material and answer keys cannot be published.

**Link audio to a page.** On the book's Audio mapping tab:
1. Choose the page and type the exercise as printed.
2. Play recordings until you find the right one, pick it, and write what you checked.
3. Save. Only Verified links appear to learners. Use Probable or Ambiguous as notes to yourself.
4. Recordings from a different textbook are refused, so editions cannot get mixed up.

**Fix a question.** In Question bank, open the item and edit it, or withdraw it with a reason. Edits wait until you choose Publish revision. Learners who already started a practice keep the version they began with.

**Edit a course.** In Courses and Workbook, open the course and edit it. Check validates it. Save makes a new draft version; Publish makes it the one new learners start.

**AI reviews.** In AI assessments:
- Failed or partly finished reviews can be retried. Finished parts are kept and not paid for twice.
- Budget shows today and this month. The limits themselves are changed in the server's AI settings file.
- Pause stops new reviews from starting.

**Is everything running?** System and backups shows each service, the disks, the queues and the latest backups. It only shows status; it cannot restart anything.

**What happened?** The Audit log lists every admin action, including refused sign-ins. It cannot be edited.

## If something goes wrong

- *"The admin portal is only available on the private network."* You are not on the tailnet. Connect Tailscale and try again.
- You are signed out unexpectedly: sessions end after 8 hours, or after Sign out other sessions in Settings.
- An import stays at Waiting or Validating for a long time. The intake handles one job at a time; large archives can take a while. You can cancel it, and staged copies stay until you remove them.
