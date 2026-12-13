# IRONCORE — Premium Luxury Fitness Club Website

A concept-demo website for a luxury gym: five public pages, a free-trial enquiry form,
WhatsApp integration and a secure admin dashboard.

**Stack:** HTML5 · CSS3 · Vanilla JavaScript (ES modules) · Supabase (database, auth, storage) · GitHub Pages.
No React, no Tailwind, no build step.

> ⚠️ All prices, trainers, statistics and testimonials are **fictional demo content** and are labelled as such on the site.
> The WhatsApp number in `js/config.js` is a **placeholder**.

---

## 1. Project structure

```
IRONCORE/
  index.html  about.html  membership.html  trainers.html  contact.html  404.html
  admin/login.html  admin/dashboard.html
  css/    style.css (design system) · responsive.css · admin.css
  js/     config.js        ← the ONE file to edit (WhatsApp, contact info, Supabase keys)
          main.js navigation.js dom.js supabase.js site-settings.js
          membership.js trainers.js gallery.js trial-form.js
          admin-login.js admin.js
  database/schema.sql      ← tables, RLS policies, storage policies
  assets/icons/favicon.svg
```

## 2. Run it locally

ES modules do not work from `file://`, so use any static server:

```bash
cd IRONCORE
python3 -m http.server 8000      # then open http://localhost:8000
```

Without Supabase the site works fully as a **static demo**. The form then tells the visitor
honestly that online enquiries aren't switched on (it never fakes success) and points to WhatsApp.

## 3. Configure the basics (`js/config.js`)

| Setting | What to do |
|---|---|
| `WHATSAPP_NUMBER` | Country code + number, digits only (e.g. `919876543210`). Currently a placeholder. |
| `BUSINESS` | Address, phone, email, opening hours. |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | From step 4. **Only the anon (public) key** — never the service-role key. |

After the backend is on, the admin **Settings** tab can override contact info, hours and the WhatsApp number without editing code.

## 4. Supabase setup (free tier is enough)

1. Create a project at <https://supabase.com>.
2. **SQL Editor → New query →** paste all of `database/schema.sql` → **Run**.
   This creates the tables (`admins, enquiries, memberships, trainers, gallery, settings`),
   indexes, Row Level Security policies, the public `media` storage bucket and 3 demo plans.
3. **Authentication → Users → Add user** — create your admin (email + strong password).
4. **Authentication → Sign In / Providers →** turn **OFF "Allow new users to sign up"**
   (there must be no public signup).
5. Make that user an admin (SQL Editor):
   ```sql
   insert into public.admins (user_id, email)
   select id, email from auth.users where email = 'you@example.com';
   ```
6. **Project Settings → API:** copy the *Project URL* and the *anon public* key into `js/config.js`.
7. **Authentication → URL Configuration:** add your GitHub Pages URL to *Site URL*.

### Security model (summary)
- The public (anon) role can: read active plans/trainers/gallery/settings, and **insert** one enquiry. Nothing else — it cannot read, edit or delete enquiries.
- Admin actions require a signed-in user that exists in `public.admins`; this is enforced **in the database** via RLS (`is_admin()`), not by hiding HTML.
- Nobody can add admins through the API (no insert policy on `admins`); you do it in the SQL editor.
- Images are validated (JPG/PNG/WebP, ≤ 5 MB) in the browser **and** by the storage bucket.
- No service-role key exists anywhere in this repository.
- Database values are rendered with `textContent`, never `innerHTML`.

## 5. Deploy on GitHub Pages

1. Push the `IRONCORE` folder contents to a GitHub repository (files at the repo root).
2. **Settings → Pages →** Source: *Deploy from a branch* → `main` / `(root)`.
3. Open `https://<username>.github.io/<repo>/`. Add that URL in Supabase (step 7 above).

All links are relative, so the site works under a sub-path. The custom 404 page is self-contained for the same reason.

## 6. Replacing the demo content

- Photos are hot-linked from Unsplash (free licence). For a real client, upload their own photos in **Admin → Gallery/Trainers** (stored in Supabase) and replace the Unsplash URLs in the HTML.
- Until trainers/gallery/plans exist in the database, the built-in demo content is shown; once rows exist, they replace it.
- Remove the yellow "Concept demo" banner and demo labels only after replacing the fictional content with the client's real, truthful information.

## 7. Testing checklist

Automated (run during development, all passing):
- [x] Every local link, asset, anchor and `id` reference resolves; every `<img>` has `alt`
- [x] JS syntax valid; module imports/exports resolve
- [x] No horizontal overflow on all pages at 360 / 390 / 768 / 1024 / 1440 px
- [x] No JavaScript errors on any page at any width
- [x] Mobile menu: open, close with Esc, navigate, `aria-current`
- [x] Gallery lightbox: open, next, close with Esc, focus returns
- [x] Form validation (empty, bad phone/email, past date), plan pre-selection from `?plan=`
- [x] Without a backend, the form shows an honest error and **never** a success message
- [x] All WhatsApp links use the configured number with pre-filled text
- [x] `prefers-reduced-motion` shows content immediately
- [x] Admin pages reveal no UI when Supabase is not configured

**You must test once after configuring Supabase** (these need your real project):
- [ ] Submit the form → row appears in Admin → Enquiries; submit the same phone+date again → friendly duplicate message
- [ ] Sign in at `/admin/login.html`; a normal (non-admin) Supabase user is rejected
- [ ] While signed out, in the browser console: `select` on `enquiries` returns nothing / an error
- [ ] Create/edit/disable a plan; add/remove a trainer with photo; upload/delete gallery images; save settings
- [ ] Check Lighthouse (Performance / Accessibility / SEO) on the deployed URL
