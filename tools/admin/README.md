# Site editor

A local editor for the site's words and photos, so routine content changes do
not need a code edit.

```
npm run admin
```

That starts two things:

| | |
| --- | --- |
| `http://localhost:5174` | the editor |
| `http://localhost:5173` | the site itself, shown in the preview pane |

Edit on the left, watch the real site on the right. **Save** writes the changes
to disk; the preview reloads a moment later. Nothing reaches the live site (amysindicic.com) until you deploy:

```
bash scripts/deploy-bluehost.sh
```

Stop both with Ctrl+C.

## Signing in

The first time you open the editor it asks you to choose a username and
password. After that it asks you to sign in.

The password itself is never stored — only a scrypt hash of it, in
`tools/admin/credentials.local.json`, which git ignores. Sessions are held in
memory and last 12 hours, so restarting the editor signs you out. Six wrong
attempts locks sign-in for 15 minutes.

To reset a forgotten password, delete that file and reload — the editor treats
it as a first run again.

Be clear about what this login is and is not. The editor listens on
`127.0.0.1` only, so it is already unreachable from any other machine. The
login guards against someone sitting down at an unlocked laptop, and it is the
piece that would have to exist before the editor could ever be hosted. It is
not on its own what would make hosting it safe.

## What it edits

- **Blog** — posts, their cover photos, and the article text. Reorder or delete.
- **Testimonials** — name, role, date, photo, star rating, quote.
- **FAQs** — the questions and answers, and their order.
- **About** — portrait, biography, philosophy quote.
- **Home** — hero photo and headline, banner, services, audiences, approach
  steps, closing band.

Deliberately *not* editable: the logo, the butterfly artwork, navigation, and
the booking link. Those are design, not content, and a wrong value there breaks
a layout rather than reading badly.

## Writing an article

The article box is plain text with a few conventions:

```
A blank line between paragraphs.

## A heading

> A pull quote

- a list item
- another item

1. a numbered item
2. another one

![What the photo shows](/images/blog/photo.jpg)

Inside any text: **bold**, *italic* and [link text](https://example.com).
```

Everything else is a paragraph. Links to amysindicic.com open inside the site;
other links open in a new tab. The site renders all of this as React elements
(`src/lib/inline.jsx`), never as raw HTML.

### Importing a Word file

**⬆ Import Word file** at the top of the Blog tab turns a `.docx` into a new
post, open and ready to check:

- **Title**: Word's *Title* style, else a heading or short bold line at the
  top, else the file name.
- **Cover photo**: the first photo. If it sits above the text it is taken out
  of the article so it does not show twice.
- **Text**: headings, paragraphs, bold, italic, links, bulleted and numbered
  lists, and quotes (Word's *Quote* style). Fonts and colours are dropped.
- **Photos**: resized and saved to `images/blog/`, named after the file plus a
  random tag, so an import never replaces another post's photo.

Nothing is published until **Save**. Old `.doc` files must be re-saved as
`.docx`; Word drawings and charts (EMF/WMF) cannot be shown on the web and are
skipped with a message. The converter is mammoth.js (BSD-2), bundled in
`ui/vendor/` and loaded only when someone imports. This is converted to the blocks the site
renders and back again, without loss — verified against all 481 blocks in the
existing posts.

## Photos

Pick a file and it is resized in the browser before it is saved, so a phone
photo does not land in the repo at full size. Each slot has its own target:
testimonial portraits 300px, blog covers 1400px, the About portrait 900px, the
hero 1800px.

Files are saved into `public/images/`, named after the file you chose, lower
cased and hyphenated. **Uploading a photo with the same name replaces the
existing one.** Nothing is ever deleted — an image that stops being referenced
just stays on disk.

## Two editors, one source of truth

The client edits the **live** site at https://amysindicic.com/admin/, which
writes `content/*.json` on the server. Those files are the real ones.

So a deploy must never ship this repo's copies over them, and
`deploy-bluehost.sh` leaves `content/` alone for exactly that reason. Before
editing content locally, run:

```bash
bash scripts/pull-content.sh
```

to bring her changes into the repo first. `--with-content` on the deploy is
only for seeding a site that has none.

## Where the content lives

`src/data/content.json` and `src/data/posts.json` are the source of truth. The
site reads them through `src/data/content.js`, which only resolves image paths
against the base path the site is served from. Editing the JSON by hand is
fine; the editor writes the same shape.

Both files are in git, so `git diff` shows exactly what changed before a
deploy, and a bad edit is undone with `git checkout src/data`.

## Notes

- The editor binds to `127.0.0.1`. It is a local tool; do not expose it.
  Nothing about it ships in the built site.
- **Undo changes** reverts everything back to the last save. Once saved, use
  git.
- Closing the tab with unsaved changes prompts first.
