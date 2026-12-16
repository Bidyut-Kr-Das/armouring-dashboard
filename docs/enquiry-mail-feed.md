# Enquiry mails from the mail app

The mail app sends each mail of Puja's Sent folder to the dashboard. The dashboard keeps the enquiries, stores their files and logs new ones as dockets.

## Request

`POST https://armouring-dashboard-v1.vercel.app/api/enquiry/mail-feed`

Headers: `x-api-key: <ENQUIRY_FEED_API_KEY>` and `Content-Type: application/json`. One mail per call:

```json
{
  "mailbox": "puja.agarwal@laserpowerinfra.com",
  "folder": "[Gmail]/Sent Mail",
  "message_id": "CAKx...@mail.gmail.com",
  "thread_id": "19b2c3d4e5f60718",
  "in_reply_to": null,
  "from": "puja.agarwal@laserpowerinfra.com",
  "to": ["laserentry.one@gmail.com"],
  "cc": [],
  "bcc": [],
  "subject": "Fwd: Enquiry for cable",
  "date": "2026-12-16 15:20:00",
  "body_text": "...",
  "body_html": "...",
  "files": [
    { "name": "enquiry.pdf", "content_type": "application/pdf", "size": 104857, "inline": false, "content_base64": "JVBERi0xLjQK..." }
  ]
}
```

Needed: `message_id`, `from`, `date` (India time). The rest may be empty or null. `body_html` is used only when `body_text` is empty.

## Size limit: 4.5 MB per call

Vercel refuses a larger call with 413 before the dashboard sees it. Base64 adds a third, so a call holds about **3.2 MB of files**.

- Mail with several files: send the same mail again with the next files, one call after the other. They are added to the same enquiry. Send the file with the item list first: the AI may read the mail before the later files arrive, and those are then only attached.
- One file over 3.2 MB: send it without `content_base64`. The mail is still logged and the answer lists the file under `files_not_stored`.

## Answer

```json
{ "success": true, "status": "waiting", "thread_id": "19b2c3d4e5f60718", "client_mail_found": true,
  "files_stored": ["enquiry.pdf"], "files_not_stored": [], "files_without_text": [] }
```

| `status` | Meaning |
| --- | --- |
| `waiting` | New. The AI reads it after this answer and logs the enquiry |
| `linked` | Belongs to an enquiry we already have; its files are added there |
| `review` | Looks like an existing enquiry; a person decides |
| `updated` | We already had this thread; anything new was added |
| `skipped` | Not sent to `laserentryone` or `enquiry@laserpowerinfra.com`; nothing kept |

`files_without_text`: stored, but the AI could not read them (scans, pictures).

| HTTP | Do |
| --- | --- |
| 200 | Done |
| 400 | Fix the fields named in `issues`; do not send the same call again |
| 401 | Wrong key |
| 413 | Too large: send the files in parts |
| 500, 502, 504 | Send it again later. Sending a mail twice is safe |

## Settings (Vercel)

`ENQUIRY_FEED_API_KEY` (the same value in the mail app), `CLAUDE_API_KEY` (reads the mail) and `BLOB_READ_WRITE_TOKEN` (the files).
