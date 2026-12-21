# Advancing African Research in AI and NLP: workshop website

A static site for the workshop at LAUTECH, Ogbomoso, 17–18 December 2026. It is built for GitHub Pages and needs no build step.

## Edit the content

Everything that changes lives in `data/workshop.json`:

| What | Where in the JSON |
| --- | --- |
| Title, dates, host, venue, contact email | `event` |
| Talk submission and registration links | `links.talkSubmission`, `links.registration` (both point to the form) |
| Where form responses are sent | `forms.endpoint` |
| Last day to submit talks (YYYY-MM-DD) | `forms.talkSubmissionCloses` |
| Last day to register (YYYY-MM-DD) | `forms.registrationCloses` |
| Deadlines (shown as written) | `deadlines.talkSubmission`, `deadlines.registration` |
| Speakers: name, affiliation, role, photo | `speakers` |
| Programme for each day | `programme` |
| About cards, statistics, call for talks, outputs | `about`, `stats`, `callForTalks`, `outputs` |

Empty values are handled for you:

- An empty link shows the button as "(opens soon)" and disables it.
- An empty deadline shows "To be announced".
- An empty affiliation or venue is simply left out.
- A speaker without a `photo` gets initials. To add a photo, put it in `assets/img/` and set `"photo": "assets/img/name.jpg"`.

In the programme, a slot with `"type": "break"` is shown as a break row.

## Registration form

The form lives at `register/`. Everyone registers to attend; people who want to present also fill in the talk details, which open when they choose "Yes, I would like to submit a talk". The site's "Submit a talk" buttons open the form with that option already selected.

Responses go to a Google Sheet through Google Apps Script:

1. Create a Google Sheet, then open **Extensions → Apps Script**.
2. Replace the editor's contents with `apps-script/registration.gs` and save.
3. Choose **Deploy → New deployment**, select **Web app**, set **Execute as: Me** and **Who has access: Anyone**, then deploy and approve the permissions.
4. Copy the web-app URL (it ends in `/exec`) into `forms.endpoint` in `data/workshop.json`.

Each registration is added to a **Registrations** tab, and each talk submission also to a **Talks** tab with a Status column for selection. Both tabs are created on the first submission.

Until `forms.endpoint` is set, the form shows "Registration is not open yet" and cannot be submitted. After `forms.talkSubmissionCloses`, the talk option closes but people can still register to attend. After `forms.registrationCloses`, the whole form closes.

To email each person a confirmation, set `SEND_CONFIRMATION = true` in the script and create a new deployment version.

## Publish on GitHub Pages

1. Create a repository and upload these files, keeping the folder structure.
2. In the repository, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then select `main` and `/ (root)`.
4. Save. The site appears at `https://<username>.github.io/<repository>/` after a minute or two.

After that, any edit to `data/workshop.json` committed to `main` updates the live site.

## Preview locally

The page loads its data with `fetch`, so it must be served rather than opened as a file:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

### Sending the slides (`apps-script/send-slides.gs`)

Paste the file at the end of the registration script in the Apps Script editor (no redeploy needed).
Import the unified attendance sheet into the registration spreadsheet as a tab named `Attendance`,
set `SLIDES_LINK` in the editor, then run `previewSlidesRecipients`, `sendSlidesTestToMe` and `sendSlides`.
Keep the attendance data in the Google Sheet only: this repository is public.
