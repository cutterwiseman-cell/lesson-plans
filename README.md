# Lesson Plans

Offline lesson planner for Immerse-style (BEC) language learning: levels, plans, lessons, photo/recording items, routines and culture questions.

- Plans are stored on each device first (IndexedDB) and work offline. Signing in (optional, invite-only) syncs them through Supabase; each person can only reach their own plans and media.
- Backend: `supabase/migrations` (tables and access rules) and `supabase/functions/join` (redeems one-time invite and reset codes).
- Import: Immerse export folder (or any Level/Plan folder), a zip of it, Culture Questions.md, or plan/lesson/backup .zip files from this app.
- Export: one plan, one lesson, a whole level, or a full backup, as .zip. Folder layout matches the Immerse export (Level N/Plan NN/NN - lesson/NN - item/image + 01.m4a), plus lessonplan.json for notes, routines, transcriptions, dates and status.
- In Session, each Level 2 routine ends with a slide of every step photo in order, for recording the whole routine in one go.
- Level 2 routines have a setting photo, ordered steps and a Q&A section covering the twenty question types, with separate Prepare, Practice (shuffled prompts over the pictures, 20 minutes) and Record (one take of forty, 3-4 minutes) tabs.

Host the folder on any static HTTPS host (GitHub Pages, Netlify, Cloudflare Pages). Then open it in Safari and Add to Home Screen (iPhone/iPad) or Add to Dock (Mac).
