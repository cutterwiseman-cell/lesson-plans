# Lesson Plans

Offline lesson planner for Immerse-style (BEC) language learning: levels, plans, lessons, photo/recording items, routines and culture questions.

- Plans are stored on each device first (IndexedDB) and work offline. Signing in (optional, invite-only) syncs them through Supabase; each person can only reach their own plans and media.
- Backend: `supabase/migrations` (tables and access rules) and `supabase/functions/join` (redeems one-time invite and reset codes).
- Import: Immerse export folder (or any Level/Plan folder), a zip of it, Culture Questions.md, or plan/lesson/backup .zip files from this app.
- Export: one plan, one lesson, a whole level, or a full backup, as .zip. Each plan is one flat folder with every photo and recording named in lesson order (`03 - pouring water.jpeg`, `03 - pouring water.m4a`), plus lessonplan.json (order, notes, routines, transcriptions, dates, status), which importing needs. Older nested exports still import.
- In Session, each Level 2 routine ends with a slide of every step photo in order, for recording the whole routine in one go.
- Level 2 routines have a setting photo, ordered steps and a Q&A section covering the twenty question types, with separate Prepare, Practice (shuffled prompts over the pictures, 20 minutes) and Record (one take of forty, 3-4 minutes) tabs.
- Drag photos in from Finder, Photos or another app: onto a step without a photo to fill it, beside a photo to insert there, or anywhere else in the lesson to add at the end. HEIC and TIFF are stored as JPEG.
- Keyboard shortcuts for editing, planning and Session; press `?` in the app for the list.

Host the folder on any static HTTPS host (GitHub Pages, Netlify, Cloudflare Pages). Then open it in Safari and Add to Home Screen (iPhone/iPad) or Add to Dock (Mac).
